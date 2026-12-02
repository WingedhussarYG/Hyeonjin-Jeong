export const QUOTA=1073741824, CHUNK=8388608, RETENTION=30*86400000;
const reply=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const chunks=f=>Array.from({length:Math.ceil(f.size/CHUNK)},(_,i)=>`${f.id}/${i}`);
async function purge(env,file){await env.DB.prepare("UPDATE workspace_files SET state = 'deleting' WHERE id = ? AND owner = ?").bind(file.id,file.owner).run();await env.BUCKET.delete(chunks(file));await env.DB.prepare('DELETE FROM workspace_files WHERE id = ? AND owner = ?').bind(file.id,file.owner).run()}
async function clean(env,owner,now){const expired=await env.DB.prepare('SELECT * FROM workspace_files WHERE owner = ? AND expires <= ? LIMIT 40').bind(owner,now).all();for(const f of expired.results)await purge(env,f)}
async function smallJSON(request){const reader=request.body?.getReader();if(!reader)fail(400,'Missing metadata.');const buffer=new Uint8Array(4096);let size=0;while(true){const {done,value}=await reader.read();if(done)break;if(size+value.length>4096){await reader.cancel();fail(413,'Metadata is too large.')}buffer.set(value,size);size+=value.length}const b=buffer.subarray(0,size);try{return JSON.parse(new TextDecoder().decode(b))}catch{fail(400,'Invalid metadata.')}}
export async function workspace(request,env){
 try {
 const url=new URL(request.url),identity=request.headers.get('oai-authenticated-user-id'),app=url.searchParams.get('app')||'writer';
 if(!['writer','calc','impress'].includes(app))fail(400,'잘못된 프로그램입니다.');
 // JSON tuple prevents cross-program quota and identity collisions.
 const owner=JSON.stringify([identity,app]);
 if(!identity)fail(401,'개인 클라우드 작업 공간을 사용하려면 로그인하세요.');
 if(!env.DB||!env.BUCKET)fail(503,'Cloud storage is not configured. Your local files have not been uploaded.');
 if(!['GET','HEAD'].includes(request.method)&&(request.headers.get('origin')!==url.origin||request.headers.get('sec-fetch-site')==='cross-site'))fail(403,'Same-origin request required.');
 const now=Date.now(),suffix=url.pathname.slice('/api/workspace'.length).replace(/^\/$/,'');
 if(!suffix&&request.method==='GET'){
  await clean(env,owner,now);
  const summary=await env.DB.prepare('SELECT COALESCE(SUM(size),0) AS used FROM workspace_files WHERE owner = ?').bind(owner).first();
  const list=await env.DB.prepare("SELECT id,name,size,created,expires FROM workspace_files WHERE owner = ? AND state = 'ready' AND expires > ? ORDER BY created DESC").bind(owner,now).all();
  return reply({quota:QUOTA,used:summary.used,retentionDays:30,app,files:list.results});
 }
 if(!suffix&&request.method==='POST'){
  await clean(env,owner,now);const input=await smallJSON(request);
  if(typeof input.name!=='string'||!input.name.trim()||input.name.length>240||/[\x00-\x1f/\\]/.test(input.name)||!Number.isSafeInteger(input.size)||input.size<1||input.size>QUOTA)fail(400,'Use a named, non-empty file no larger than 1 GiB.');
  const id=crypto.randomUUID();
  const inserted=await env.DB.prepare("INSERT INTO workspace_files (id,owner,name,size,state,created,expires) SELECT ?,?,?,?,'uploading',?,? WHERE (SELECT COALESCE(SUM(size),0) FROM workspace_files WHERE owner = ?) + ? <= ?").bind(id,owner,input.name,input.size,now,now+3600000,owner,input.size,QUOTA).run();
  if(inserted.meta.changes!==1)fail(507,'이 프로그램의 1GiB 공간이 가득 찼습니다. 파일을 삭제한 뒤 다시 저장하세요.');
  return reply({id,chunkSize:CHUNK},201);
 }
 const match=suffix.match(/^\/([a-f0-9-]{36})(?:\/(complete|chunks\/(\d+)))?$/);
 if(!match)fail(404,'File not found.');
 const file=await env.DB.prepare('SELECT * FROM workspace_files WHERE id = ? AND owner = ?').bind(match[1],owner).first();
 if(!file)fail(404,'File not found.');
 if(request.method==='DELETE'&&!match[2]){await purge(env,file);return reply({deleted:true})}
 if(file.expires<=now)fail(410,'보관 기간 30일이 지나 만료된 파일입니다.');
 if(request.method==='PUT'&&match[3]!==undefined){
  if(file.state!=='uploading')fail(409,'This upload is already complete.');
  const index=Number(match[3]),expected=Math.min(CHUNK,file.size-index*CHUNK);
  if(!Number.isInteger(index)||index<0||index>=Math.ceil(file.size/CHUNK))fail(400,'Invalid chunk.');
  const declared=request.headers.get('content-length');if(declared&&+declared!==expected)fail(400,'Chunk length mismatch.');
  // Read with a hard bound even when Content-Length is absent or forged.
  const reader=request.body?.getReader();if(!reader)fail(400,'Missing chunk body.');
  const data=new Uint8Array(expected);let n=0;
  while(true){const {done,value}=await reader.read();if(done)break;if(n+value.length>expected){await reader.cancel();fail(413,'Chunk is too large.')}data.set(value,n);n+=value.length}
  if(n!==expected)fail(400,'Incomplete chunk.');
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),v=>v.toString(16).padStart(2,'0')).join('');
  if(request.headers.get('x-content-sha256')!==digest)fail(400,'Chunk checksum mismatch.');
  const object=await env.BUCKET.put(`${file.id}/${index}`,data,{onlyIf:{etagDoesNotMatch:'*'},customMetadata:{sha256:digest}});
  if(!object){const existing=await env.BUCKET.head(`${file.id}/${index}`);if(existing?.size!==expected||existing?.customMetadata?.sha256!==digest)fail(409,'Conflicting chunk. Start a new upload.');}
  const live=await env.DB.prepare('SELECT state FROM workspace_files WHERE id = ? AND owner = ?').bind(file.id,owner).first();if(live?.state!=='uploading'){await env.BUCKET.delete(`${file.id}/${index}`);fail(409,'Upload was cancelled.')}return reply({received:n});
 }
 if(request.method==='POST'&&match[2]==='complete'){
  if(file.state==='ready')return reply({id:file.id});
  for(let i=0;i<Math.ceil(file.size/CHUNK);i++){const p=await env.BUCKET.head(`${file.id}/${i}`);if(!p||p.size!==Math.min(CHUNK,file.size-i*CHUNK))fail(409,'Upload is incomplete. Retry missing chunks.');}
  const updated=await env.DB.prepare("UPDATE workspace_files SET state = 'ready', expires = ? WHERE id = ? AND owner = ? AND state = 'uploading' AND expires > ?").bind(now+RETENTION,file.id,owner,now).run();
  if(updated.meta.changes!==1)fail(409,'Upload changed. Refresh the workspace.');return reply({id:file.id});
 }
 if(['GET','HEAD'].includes(request.method)&&!match[2]){
  if(file.state!=='ready')fail(409,'Upload has not completed.');
  let index=0,reader=null;
  const body=new ReadableStream({async pull(controller){try{while(true){if(!reader){if(index>=Math.ceil(file.size/CHUNK)){controller.close();return}const part=await env.BUCKET.get(`${file.id}/${index++}`);if(!part)throw Error('Stored chunk is missing.');reader=part.body.getReader()}const next=await reader.read();if(next.done){reader=null;continue}controller.enqueue(next.value);return}}catch(e){controller.error(e)}},async cancel(){await reader?.cancel()}});
  return new Response(request.method==='HEAD'?null:body,{headers:{'Content-Type':'application/octet-stream','Content-Length':String(file.size),'Content-Disposition':`attachment; filename="download"; filename*=UTF-8''${encodeURIComponent(file.name)}`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 fail(405,'Method not allowed.');
 }catch(error){return reply({error:error.status?error.message:'Storage request failed. Please retry.'},error.status||500)}
}
