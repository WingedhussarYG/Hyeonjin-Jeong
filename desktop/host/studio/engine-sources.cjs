// Finds the Lucid Office LibreOffice engine (soffice.wasm / soffice.data, Brotli payloads) in what the
// user already has: a Lucid Office release ZIP, its extracted folder, an installed "Lucid Office.app",
// the Lucid Office source handoff (engine-payloads/soffice.wasm.partNN) or the loose files.
// Only reads; every candidate is checked against the pinned SHA-256 by OfficeHost before installing.
const fs=require('node:fs/promises'),path=require('node:path'),zlib=require('node:zlib');

const RUNTIME=/(^|[/\\])office[/\\]runtime[/\\](soffice\.(?:wasm|data))$/;
const PART=/(^|[/\\])soffice\.wasm\.part(\d+)$/;
const LOOSE=/(^|[/\\])(soffice\.(?:wasm|data))$/;
const SKIP_DIRS=new Set(['node_modules','.git','$RECYCLE.BIN','System Volume Information','Library','AppData']);

// Engine pieces found in one source: {name:'soffice.wasm'|'soffice.data'|'part', index?, read:()=>Buffer, size}
function classify(name){const r=RUNTIME.exec(name);if(r)return {name:r[2]};const p=PART.exec(name);if(p)return {name:'part',index:Number(p[2])};const l=LOOSE.exec(name);if(l)return {name:l[2]};return null}

// ---- ZIP (central directory only; stored or deflated members; ZIP64 sizes/offsets) -------------
async function zipEntries(file){
 const fh=await fs.open(file,'r');
 try{
  const {size}=await fh.stat();const tail=Math.min(size,65557);const buf=Buffer.alloc(tail);await fh.read(buf,0,tail,size-tail);
  let eocd=-1;for(let i=tail-22;i>=0;i--)if(buf.readUInt32LE(i)===0x06054b50){eocd=i;break}
  if(eocd<0)throw Error('Not a ZIP file.');
  let count=buf.readUInt16LE(eocd+10),cdSize=buf.readUInt32LE(eocd+12),cdOffset=buf.readUInt32LE(eocd+16);
  if(cdOffset===0xffffffff||count===0xffff){const loc=eocd-20;if(loc>=0&&buf.readUInt32LE(loc)===0x07064b50){const z=Buffer.alloc(56);await fh.read(z,0,56,Number(buf.readBigUInt64LE(loc+8)));if(z.readUInt32LE(0)===0x06064b50){count=Number(z.readBigUInt64LE(32));cdSize=Number(z.readBigUInt64LE(40));cdOffset=Number(z.readBigUInt64LE(48))}}}
  if(cdSize>64*1024*1024)throw Error('ZIP directory too large.');
  const cd=Buffer.alloc(cdSize);await fh.read(cd,0,cdSize,cdOffset);
  const out=[];let p=0;
  for(let n=0;n<count&&p+46<=cd.length&&cd.readUInt32LE(p)===0x02014b50;n++){
   const flags=cd.readUInt16LE(p+8),method=cd.readUInt16LE(p+10),nameLen=cd.readUInt16LE(p+28),extraLen=cd.readUInt16LE(p+30),commentLen=cd.readUInt16LE(p+32);
   let comp=cd.readUInt32LE(p+20),plain=cd.readUInt32LE(p+24),offset=cd.readUInt32LE(p+42);
   const name=cd.toString('utf8',p+46,p+46+nameLen);
   let e=p+46+nameLen;const end=e+extraLen;
   while(e+4<=end){const id=cd.readUInt16LE(e),len=cd.readUInt16LE(e+2);if(id===1){let q=e+4;if(plain===0xffffffff){plain=Number(cd.readBigUInt64LE(q));q+=8}if(comp===0xffffffff){comp=Number(cd.readBigUInt64LE(q));q+=8}if(offset===0xffffffff)offset=Number(cd.readBigUInt64LE(q))}e+=4+len}
   out.push({name,flags,method,comp,plain,offset});p=end+commentLen;
  }
  return out;
 }finally{await fh.close()}
}
async function zipRead(file,entry){
 if(entry.flags&1)throw Error('Encrypted ZIP members are not supported.');
 const fh=await fs.open(file,'r');
 try{
  const head=Buffer.alloc(30);await fh.read(head,0,30,entry.offset);if(head.readUInt32LE(0)!==0x04034b50)throw Error('Damaged ZIP member '+entry.name);
  const start=entry.offset+30+head.readUInt16LE(26)+head.readUInt16LE(28);const data=Buffer.alloc(entry.comp);await fh.read(data,0,entry.comp,start);
  if(entry.method===0)return data;if(entry.method===8)return zlib.inflateRawSync(data);throw Error('Unsupported ZIP compression in '+entry.name);
 }finally{await fh.close()}
}
async function fromZip(file){
 const pieces=[];
 for(const e of await zipEntries(file)){const c=classify(e.name);if(!c||e.name.endsWith('/'))continue;if(c.name!=='part'&&!RUNTIME.test(e.name)&&!/^[^/]*soffice\.(wasm|data)$/.test(e.name))continue;pieces.push({...c,size:e.plain,from:file+' → '+e.name,read:()=>zipRead(file,e)})}
 return pieces;
}

// ---- Folders (an extracted release, an app bundle, a source handoff) ---------------------------
async function fromDir(dir,depth=8,found=[]){
 let list;try{list=await fs.readdir(dir,{withFileTypes:true})}catch{return found}
 for(const d of list){
  const full=path.join(dir,d.name);
  if(d.isDirectory()){if(depth>0&&!SKIP_DIRS.has(d.name)&&!d.name.startsWith('.'))await fromDir(full,depth-1,found)}
  else if(d.isFile()){const c=classify(full);if(c&&(c.name==='part'||RUNTIME.test(full)||depth===8)){const st=await fs.stat(full);found.push({...c,size:st.size,from:full,read:()=>fs.readFile(full)})}}
  if(complete(found))break;
 }
 return found;
}
async function fromPath(p){const st=await fs.stat(p);if(st.isDirectory())return fromDir(p);if(/\.zip$/i.test(p))return fromZip(p);const c=classify(p);return c?[{...c,size:st.size,from:p,read:()=>fs.readFile(p)}]:[]}
function complete(pieces){const has=n=>pieces.some(x=>x.name===n);return has('soffice.data')&&(has('soffice.wasm')||pieces.some(x=>x.name==='part'))}

// Places a user might keep Lucid Office: next to the launcher, Downloads, Desktop, Documents, /Applications.
// Only names that look like Lucid Office are opened; nothing else on the disk is read.
const LOOKS_LIKE=/^(lucid[-_ ]?(office|writer)|루시드[ _-]?오피스)/i;
async function candidates(dirs){
 const out=[];
 for(const dir of dirs){
  let list;try{list=await fs.readdir(dir,{withFileTypes:true})}catch{continue}
  for(const d of list){if(!LOOKS_LIKE.test(d.name))continue;const full=path.join(dir,d.name);if(d.isDirectory()||(d.isFile()&&/\.zip$/i.test(d.name)))out.push(full)}
  if(/[/\\]office-engine$/.test(dir))out.push(dir);
 }
 return out;
}
module.exports={fromPath,candidates,complete,zipEntries};
