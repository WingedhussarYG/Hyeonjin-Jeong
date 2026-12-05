import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs/promises';
import {workspace,QUOTA,CHUNK} from '../cloud/server/workspace.js';
const sql=new DatabaseSync(':memory:');for(const f of(await fs.readdir('cloud/drizzle')).filter(n=>n.endsWith('.sql')))sql.exec(await fs.readFile('cloud/drizzle/'+f,'utf8'));
const DB={prepare(query){return{bind(...args){return{async run(){return{meta:sql.prepare(query).run(...args)}},async first(){return sql.prepare(query).get(...args)||null},async all(){return{results:sql.prepare(query).all(...args)}}}}}}};
const objects=new Map(),BUCKET={async put(key,data,opts){if(objects.has(key)&&opts.onlyIf)return null;const item={size:data.byteLength,data:data.slice(),customMetadata:opts.customMetadata};objects.set(key,item);return item},async head(key){return objects.get(key)||null},async get(key){const item=objects.get(key);return item?{...item,body:new Blob([item.data]).stream()}:null},async delete(keys){for(const key of Array.isArray(keys)?keys:[keys])objects.delete(key)}};
async function call(path='',method='GET',body=null,user='owner',extra={}){const binary=body instanceof Uint8Array;return workspace(new Request('https://studio.test/api/workspace'+path,{method,headers:{...(user?{'oai-authenticated-user-id':user}:{}),...(method==='GET'?{}:{origin:'https://studio.test'}),...extra},...(body===null?{}:{body:binary?body:JSON.stringify(body)})}),{DB,BUCKET})}
const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),n=>n.toString(16).padStart(2,'0')).join('');
assert.equal((await call('','GET',null,null)).status,401);
assert.equal((await call('','POST',{name:'x',size:1},'owner',{origin:'https://other.test'})).status,403);
assert.equal((await call('','POST',{name:'../x',size:1})).status,400);
const files=[];for(let i=0;i<7;i++){const r=await call('','POST',{name:'file-'+i+'.bin',size:5});assert.equal(r.status,201);files.push(await r.json());}
assert.equal((await(await call()).json()).used,35);console.log('PASS authenticated, origin-checked byte quota with more than five files');
const first=files[0],data=new Uint8Array([0,1,2,253,255]),hash=await digest(data);
assert.equal((await call('/'+first.id+'/complete','POST')).status,409);
assert.equal((await call('/'+first.id+'/chunks/0','PUT',data,'other',{'x-content-sha256':hash})).status,404);
assert.equal((await call('/'+first.id+'/chunks/0','PUT',data,'owner',{'x-content-sha256':'bad'})).status,400);
assert.equal((await call('/'+first.id+'/chunks/0','PUT',data,'owner',{'x-content-sha256':hash})).status,200);
assert.equal((await call('/'+first.id+'/chunks/0','PUT',data,'owner',{'x-content-sha256':hash})).status,200);
assert.equal((await call('/'+first.id+'/complete','POST')).status,200);
assert.deepEqual(new Uint8Array(await(await call('/'+first.id)).arrayBuffer()),data);
assert.equal((await call('/'+first.id,'GET',null,'other')).status,404);console.log('PASS checksums, retries, incomplete-upload isolation and owner isolation');
// Reserve nearly all available space concurrently; exactly one reservation succeeds.
const amount=QUOTA-35;const results=await Promise.all([call('','POST',{name:'large-a',size:amount}),call('','POST',{name:'large-b',size:amount})]);assert.deepEqual(results.map(r=>r.status).sort(),[201,507]);const large=await results.find(r=>r.status===201).json();
assert.equal((await call('/'+large.id+'/chunks/0','PUT',new Uint8Array([1]),'owner',{'x-content-sha256':await digest(new Uint8Array([1]))})).status,400);
await call('/'+large.id,'DELETE');assert.equal((await(await call()).json()).used,35);console.log('PASS atomic quota reservations and rejected undersized chunks');
await call('/'+first.id,'DELETE');assert.equal(objects.size,0);assert.equal((await(await call()).json()).used,30);
sql.prepare('UPDATE workspace_files SET expires = 0').run();assert.equal((await(await call()).json()).used,0);console.log('PASS delete, expiry and quota reclamation');
const payload=new Uint8Array(CHUNK+3);payload.fill(42);const multi=await(await call('','POST',{name:'multi.bin',size:payload.length})).json();for(let i=0;i<2;i++){const b=payload.subarray(i*CHUNK,Math.min((i+1)*CHUNK,payload.length));assert.equal((await call('/'+multi.id+'/chunks/'+i,'PUT',b,'owner',{'x-content-sha256':await digest(b)})).status,200)}assert.equal((await call('/'+multi.id+'/complete','POST')).status,200);const downloaded=new Uint8Array(await(await call('/'+multi.id)).arrayBuffer());assert.equal(downloaded.length,payload.length);assert.deepEqual(downloaded,payload);console.log('PASS exact multipart bytes across chunk boundary');

const forApp=(app,path='',method='GET',body=null)=>call(path+'?app='+app,method,body);
for(const app of ['calc','impress']){const r=await forApp(app,'','POST',{name:app+'.bin',size:QUOTA});assert.equal(r.status,201);assert.equal((await(await forApp(app)).json()).used,QUOTA);assert.equal((await forApp(app,'','POST',{name:'overflow',size:1})).status,507)}
assert.equal((await(await call()).json()).used,payload.length);assert.equal((await forApp('calc','/'+multi.id)).status,404);assert.equal((await forApp('bad')).status,400);console.log('PASS independent Writer/Calc/Impress quotas and cross-program file isolation');
sql.prepare('UPDATE workspace_files SET expires = 0 WHERE id = ?').run(multi.id);assert.equal((await call('/'+multi.id)).status,410);assert.equal((await call('/'+multi.id,'HEAD')).status,410);console.log('PASS expired downloads are inaccessible before cleanup');
