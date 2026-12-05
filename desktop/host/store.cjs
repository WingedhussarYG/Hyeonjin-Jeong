const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const QUOTA=null,CHUNK=8388608;
class WorkspaceStore {
 constructor(root){this.root=root;this.queues=new Map()}
 request(app,input){if(!['pixel','vector','press'].includes(app))return Promise.reject(Error('Unknown program.'));const prior=this.queues.get(app)||Promise.resolve();const next=prior.catch(()=>{}).then(()=>this.execute(app,input));this.queues.set(app,next);return next;}
 async execute(app,{path:route='',method='GET',body,sha256}={}){
  const root=path.join(this.root,app);await fs.mkdir(root,{recursive:true});const manifest=path.join(root,'workspace.json');let files;try{files=JSON.parse(await fs.readFile(manifest,'utf8'))}catch(e){if(e.code==='ENOENT')files=[];else throw Error('Workspace index cannot be read. Preserve the workspace folder before attempting recovery.');}
  const save=async()=>{await fs.writeFile(manifest+'.tmp',JSON.stringify(files));await fs.rename(manifest+'.tmp',manifest)};
  const now=Date.now();let cleaned=false;for(const f of files){if(f.state==='ready'&&f.expires!==null){f.expires=null;cleaned=true}}for(const f of files.filter(f=>f.state!=='ready'&&f.expires!==null&&f.expires<=now)){await fs.rm(path.join(root,f.id),{recursive:true,force:true});files=files.filter(x=>x.id!==f.id);cleaned=true}if(cleaned)await save();
  if(!route&&method==='GET')return{quota:QUOTA,used:files.reduce((n,f)=>n+f.size,0),retentionDays:null,files:files.filter(f=>f.state==='ready')};
  if(!route&&method==='POST'){
   if(typeof body?.name!=='string'||!body.name.trim()||body.name.length>240||/[\x00-\x1f/\\]/.test(body.name)||!Number.isSafeInteger(body.size)||body.size<1)throw Error('Invalid file metadata.');
   const disk=await fs.statfs(root);if(body.size>disk.bavail*disk.bsize)throw Error('There is not enough free disk space for this file.');
   const f={id:crypto.randomUUID(),name:body.name,size:body.size,created:now,expires:now+3600000,state:'uploading'};await fs.mkdir(path.join(root,f.id));files.push(f);await save();return{id:f.id,chunkSize:CHUNK};
  }
  const match=route.match(/^\/([a-f0-9-]{36})(?:\/(complete|chunks\/(\d+)))?$/);if(!match)throw Error('Invalid workspace request.');const f=files.find(f=>f.id===match[1]);if(!f)throw Error('Stored file is missing or expired.');const dir=path.join(root,f.id);
  if(method==='DELETE'&&!match[2]){await fs.rm(dir,{recursive:true,force:true});files=files.filter(x=>x.id!==f.id);await save();return{deleted:true}}
  if(method==='PUT'&&match[3]!==undefined){if(f.state!=='uploading')throw Error('Upload is already complete.');const i=Number(match[3]),expected=Math.min(CHUNK,f.size-i*CHUNK),data=Buffer.from(body);if(!Number.isSafeInteger(i)||i<0||i>=Math.ceil(f.size/CHUNK)||data.length!==expected)throw Error('Invalid chunk length.');if(crypto.createHash('sha256').update(data).digest('hex')!==sha256)throw Error('Checksum mismatch.');const dest=path.join(dir,String(i));try{await fs.writeFile(dest,data,{flag:'wx'})}catch(e){if(e.code!=='EEXIST')throw e;const old=await fs.readFile(dest);if(!old.equals(data))throw Error('Conflicting chunk.');}return{received:data.length}}
  if(method==='POST'&&match[2]==='complete'){for(let i=0;i<Math.ceil(f.size/CHUNK);i++){if((await fs.stat(path.join(dir,String(i)))).size!==Math.min(CHUNK,f.size-i*CHUNK))throw Error('Incomplete upload.');}f.state='ready';f.expires=null;await save();return{id:f.id}}
  if(method==='GET'&&!match[2]){if(f.state!=='ready')throw Error('Incomplete upload.');const data=Buffer.alloc(f.size);for(let i=0;i<Math.ceil(f.size/CHUNK);i++){const chunk=await fs.readFile(path.join(dir,String(i)));if(chunk.length!==Math.min(CHUNK,f.size-i*CHUNK))throw Error('Stored file has an invalid chunk.');chunk.copy(data,i*CHUNK)}return data}
  throw Error('Unsupported workspace operation.');
 }
 async stream(app,id){
  const listing=await this.request(app,{}),file=listing.files.find(f=>f.id===id);
  if(!file)throw Error('Stored file missing.');
  const root=path.join(this.root,app,id),{Readable}=require('node:stream'),{createReadStream}=require('node:fs');
  async function* chunks(){for(let i=0;i<Math.ceil(file.size/CHUNK);i++){
   const part=path.join(root,String(i));if((await fs.stat(part)).size!==Math.min(CHUNK,file.size-i*CHUNK))throw Error('Stored file has an invalid chunk.');
   for await(const bytes of createReadStream(part))yield bytes;
  }}
  return {body:Readable.toWeb(Readable.from(chunks())),size:file.size};
 }
 async export(app,id,destination){if(!/^[a-f0-9-]{36}$/.test(id))throw Error('Invalid file.');const listing=await this.request(app,{}),f=listing.files.find(f=>f.id===id);if(!f)throw Error('File missing.');const temp=destination+'.lucid-'+crypto.randomUUID()+'.tmp';const out=await fs.open(temp,'wx');try{for(let i=0;i<Math.ceil(f.size/CHUNK);i++)await out.writeFile(await fs.readFile(path.join(this.root,app,id,String(i))));await out.close();await fs.rename(temp,destination)}catch(e){await out.close().catch(()=>{});await fs.rm(temp,{force:true});throw e}}
}
module.exports={WorkspaceStore,QUOTA,CHUNK};
