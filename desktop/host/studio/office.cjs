// Lucid Office host: the isolated local origin (COOP/COEP for the WASM engines),
// office IPC and the optional LibreOffice engine payload.
const http=require('node:http'),fs=require('node:fs/promises'),fss=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const sources=require('./engine-sources.cjs');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.wasm':'application/wasm','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.txt':'text/plain; charset=utf-8','.md':'text/plain; charset=utf-8','.data':'application/octet-stream','.metadata':'application/octet-stream','.traineddata':'application/octet-stream','.br':'application/octet-stream','.bcmap':'application/octet-stream'};
const csp="default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data: blob:; img-src 'self' data: blob:; connect-src 'self' blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'self'";
const ENGINE_FILES=['soffice.wasm','soffice.data'];
const saveTypes=/\.(hwp|hwpx|txt|rtf|odt|doc|docx|html|pdf|epub|xlsx|xls|ods|csv|fods|pptx|ppt|odp|fodp)$/;

class OfficeHost {
 constructor({root,engineDirs,userData}){this.root=root;this.engineDirs=engineDirs;this.recoveryPath=path.join(userData,'lucid-recovery.json');this.manifest=null}
 async start(){this.manifest=JSON.parse(await fs.readFile(path.join(this.root,'office/runtime-manifest.json'),'utf8'));this.server=http.createServer((req,res)=>this.serve(req,res));await new Promise((ok,err)=>{this.server.once('error',err);this.server.listen(0,'127.0.0.1',ok)});this.origin=`http://127.0.0.1:${this.server.address().port}`;return this.origin}
 close(){this.server?.close()}
 async enginePath(name){const bundled=path.join(this.root,'office/runtime',name);if(await exists(bundled))return bundled;for(const dir of this.engineDirs){const f=path.join(dir,name);if(await exists(f))return f}return null}
 async engineStatus(){const out={};for(const n of ENGINE_FILES)out[n]=!!(await this.enginePath(n));return {installed:ENGINE_FILES.every(n=>out[n]),files:out,expected:Object.fromEntries(ENGINE_FILES.map(n=>[n,this.manifest[n]]))}}
 // Accepts Lucid Office release ZIPs, extracted folders or app bundles, the source handoff's
 // engine-payloads/soffice.wasm.partNN segments, or the loose Brotli payloads (soffice.wasm / soffice.data).
 // Every candidate is checked against the pinned SHA-256; the first one that matches is installed.
 async installEngine(paths){
  const pieces=[];for(const p of paths)pieces.push(...await sources.fromPath(p).catch(()=>[]));
  const target=this.engineDirs[0];await fs.mkdir(target,{recursive:true});const done=[],notes=[];
  const fits=(name,data)=>{const exp=this.manifest[name];return data.length===exp.size&&crypto.createHash('sha256').update(data).digest('hex')===exp.sha256};
  const place=async(name,data,from)=>{await fs.writeFile(path.join(target,name+'.tmp'),data);await fs.rename(path.join(target,name+'.tmp'),path.join(target,name));done.push(name);notes.push(from)};
  for(const name of ENGINE_FILES){
   if(await this.enginePath(name)&&!pieces.some(x=>x.name===name)&&!(name==='soffice.wasm'&&pieces.some(x=>x.name==='part')))continue;
   let ok=false;
   for(const x of pieces.filter(x=>x.name===name&&x.size===this.manifest[name].size)){const data=await x.read();if(fits(name,data)){await place(name,data,x.from);ok=true;break}}
   if(!ok&&name==='soffice.wasm'){const parts=pieces.filter(x=>x.name==='part').sort((a,b)=>a.index-b.index);const seen=new Set(),uniq=parts.filter(x=>!seen.has(x.index)&&seen.add(x.index));if(uniq.length){const data=Buffer.concat(await Promise.all(uniq.map(x=>x.read())));if(fits(name,data)){await place(name,data,uniq[0].from.replace(/part\d+$/,'part*'));ok=true}}}
   if(!ok&&pieces.some(x=>x.name===name||(name==='soffice.wasm'&&x.name==='part')))throw Error(`${name} found, but it is not the pinned Lucid Office 0.5.1 engine (expected ${this.manifest[name].size} bytes, SHA-256 ${this.manifest[name].sha256.slice(0,12)}…).`);
  }
  if(!done.length){if((await this.engineStatus()).installed)return {installed:[],sources:[],status:await this.engineStatus()};throw Error('No Lucid Office engine found there. Choose the Lucid Office 0.5.1 ZIP, its extracted folder, or soffice.wasm and soffice.data.')}
  return {installed:done,sources:notes,status:await this.engineStatus()}}
 // Looks in the given folders for things named like Lucid Office and installs the first matching engine.
 async autoInstall(dirs){for(const c of await sources.candidates(dirs)){try{const pieces=await sources.fromPath(c);if(!sources.complete(pieces))continue;const r=await this.installEngine([c]);if(r.status.installed)return {...r,source:c}}catch{}}return null}
 async serve(req,res){try{if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return}const url=new URL(req.url,'http://localhost');const rel=decodeURIComponent(url.pathname);let file=path.resolve(this.root,'.'+rel);if(!file.startsWith(path.resolve(this.root)+path.sep)&&file!==path.resolve(this.root)){res.writeHead(403);res.end();return}
  const engine=/[/\\]office[/\\]runtime[/\\](soffice\.(?:wasm|data))$/.exec(file);
  if(engine){const f=await this.enginePath(engine[1]);if(!f){res.writeHead(404,{'Content-Type':'text/plain'});res.end('Lucid Office engine not installed');return}file=f}
  else if((await fs.stat(file)).isDirectory())file=path.join(file,'index.html');
  const st=await fs.stat(file);res.writeHead(200,{...(engine?{'Content-Encoding':'br'}:{}),'Content-Type':mime[path.extname(file)]||'application/octet-stream','Content-Length':String(st.size),'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp','Cache-Control':'no-cache','Content-Security-Policy':csp});if(req.method==='HEAD'){res.end();return}fss.createReadStream(file).pipe(res)}catch{if(!res.headersSent)res.writeHead(404);res.end('Not found')}}
 async save(win,dialog,data){const name=path.basename(String(data?.name||''));if(!saveTypes.test(name))throw Error('Unsupported file type');const bytes=Buffer.from(data.bytes);if(bytes.length>512*1024*1024)throw Error('File too large');const r=await dialog.showSaveDialog(win,{defaultPath:name,filters:[{name:'문서',extensions:[name.split('.').pop()]}]});if(r.canceled)return {cancelled:true};await atomicWrite(r.filePath,bytes);return {cancelled:false,name:path.basename(r.filePath),path:r.filePath}}
 async recoveryRead(){try{return unpackRecord(JSON.parse(await fs.readFile(this.recoveryPath,'utf8')))}catch(e){if(e.code==='ENOENT')return null;throw e}}
 async recoveryWrite(data){if(data===null){await fs.unlink(this.recoveryPath).catch(e=>{if(e.code!=='ENOENT')throw e});return}const json=JSON.stringify(packRecord(data));if(json.length>190*1024*1024)throw Error('Recovery too large');await atomicWrite(this.recoveryPath,json)}
}
async function exists(f){try{return (await fs.stat(f)).isFile()}catch{return false}}
async function atomicWrite(dest,data){const temp=dest+'.lucid-'+crypto.randomUUID()+'.tmp';try{await fs.writeFile(temp,data,{mode:0o600});await fs.rename(temp,dest)}catch(e){await fs.unlink(temp).catch(()=>{});throw e}}
function packRecord(r){if(!r)return null;return {...r,bytes:Buffer.from(r.bytes).toString('base64'),original:r.original?{...r.original,bytes:Buffer.from(r.original.bytes).toString('base64')}:null}}
function unpackRecord(r){if(!r)return null;return {...r,bytes:new Uint8Array(Buffer.from(r.bytes,'base64')),original:r.original?{...r.original,bytes:new Uint8Array(Buffer.from(r.original.bytes,'base64'))}:null}}
module.exports={OfficeHost,ENGINE_FILES};
