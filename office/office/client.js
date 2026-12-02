'use strict';
const scriptBase=new URL('./',document.currentScript.src);
const canvas=document.getElementById('qtcanvas');
const loading=document.getElementById('loading');
const diagnostics={version:'0.5.1',program:new URLSearchParams(location.search).get('app'),userAgent:navigator.userAgent,crossOriginIsolated:globalThis.crossOriginIsolated,errors:[]};
const pending=new Map();let serial=0,port,resolveReady,rejectReady,fatal=null,queue=Promise.resolve();
const ready=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('문서 엔진 준비 시간이 초과됐습니다. 연결을 확인하고 다시 여세요.')),180000);resolveReady=()=>{clearTimeout(timer);resolve()};rejectReady=e=>{clearTimeout(timer);reject(e)}});ready.catch(()=>{});
const base=new URL('./runtime/',scriptBase).href;
const calcArchive=()=>import('./calc-memo-archive.js');
let viewportKey='';
const viewport=async()=>{const rect=canvas.getBoundingClientRect(),key=[rect.width,rect.height,devicePixelRatio].join(':');if(key!==viewportKey){viewportKey=key;window.dispatchEvent(new Event('resize'))}const result=await request('viewport',{width:rect.width*(devicePixelRatio||1),height:rect.height*(devicePixelRatio||1)});emit('view');return result};
let resizeTimer;const scheduleViewport=()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>viewport().catch(()=>{}),80)};
addEventListener('resize',scheduleViewport);new ResizeObserver(scheduleViewport).observe(canvas);

var Module={canvas,uno_scripts:[new URL('./zeta.js',scriptBase).href,new URL('./logic.js',scriptBase).href,new URL('./memos.js',scriptBase).href,new URL('./extended.js',scriptBase).href,new URL('./memo-overlay.js',scriptBase).href,new URL('./thread.js',scriptBase).href],
 locateFile(path){return base+path},
 mainScriptUrlOrBlob:new Blob([`importScripts(${JSON.stringify(base+'soffice.js')});`],{type:'text/javascript'}),
 printErr(message){console.warn(message)},
 onAbort(reason){failEngine(Error('문서 엔진 중단: '+reason));document.getElementById('progress').textContent='문서 엔진을 시작하지 못했습니다. '+reason},
 monitorRunDependencies(left){document.getElementById('progress').textContent=left?'문서 엔진을 준비하고 있습니다.':'편집 화면을 연결하고 있습니다.'}
};
function failEngine(error){if(fatal)return;fatal=error;diagnostics.errors.push({time:new Date().toISOString(),message:error.message});rejectReady(error);for(const call of pending.values()){clearTimeout(call.timeout);call.reject(error)}pending.clear();emit('failed',{message:error.message});}
function request(cmd,args={}){const run=async()=>{diagnostics.lastCommand=cmd;await ready;if(fatal)throw fatal;const id=++serial;return new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{failEngine(Error('문서 작업 시간이 초과됐습니다. 새 문서 버튼으로 편집기를 다시 시작하거나 원본 파일을 다시 여세요.'))},180000);pending.set(id,{resolve,reject,timeout});port.postMessage({id,cmd,...args})})};const next=queue.then(run);queue=next.catch(()=>{});return next}
function emit(name,detail){parent.dispatchEvent(new CustomEvent('lucid-office-'+name,{detail}))}
window.lucidOffice={ready,diagnostics:()=>({...diagnostics,memoryBytes:Module.HEAPU8?.buffer.byteLength||null}),get failed(){return !!fatal},
 async open(bytes,name,password){await ready;loading.style.display='grid';try{FS.mkdirTree('/tmp/lucid');const ext=name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g,'');FS.writeFile('/tmp/lucid/input.'+ext,new Uint8Array(bytes));canvas.style.visibility='visible';loading.style.display='none';window.dispatchEvent(new Event('resize'));let calcMemos;if(/^(xlsx|xlsm|xltx|xltm)$/.test(ext)&&new Uint8Array(bytes)[0]===80)calcMemos=await (await calcArchive()).readCalcMemos(bytes);const result=await request('open',{path:'/tmp/lucid/input.'+ext,name,password,calcMemos});canvas.style.visibility='visible';window.dispatchEvent(new Event('resize'));await viewport();emit('document-ready');return result}finally{loading.style.display='none'}},
 async create(kind='writer'){
  await ready;
  canvas.style.visibility='visible';
  window.dispatchEvent(new Event('resize'));
  let seed=null;
  if(!window.lucidDesktop && (kind==='calc'||kind==='impress')){
   const suffix=kind==='calc'?'xlsx':'pptx';
   const file=await fetch(new URL('./recovery/blank.'+suffix,scriptBase));
   if(!file.ok)throw Error('새 문서 양식을 읽지 못했습니다.');
   const bytes=new Uint8Array(await file.arrayBuffer());
   if(bytes[0]!==80||bytes[1]!==75)throw Error('새 문서 양식이 손상되었습니다.');
   FS.mkdirTree('/tmp/lucid');
   seed='/tmp/lucid/blank-'+crypto.randomUUID()+'.'+suffix;
   FS.writeFile(seed,bytes);
  }
  try{
   const result=await request('new',{kind,seed});
   loading.style.display='none';
   window.dispatchEvent(new Event('resize'));
   await viewport();
   emit('document-ready');
   return result;
  } finally {if(seed)try{FS.unlink(seed)}catch{}}
 },
 async export(format,password){await ready;if(format==='txt'){const i=await request('info');const sections=[i.text];for(const [title,notes] of [['각주',i.footnoteTexts],['미주',i.endnoteTexts]])if(notes?.length)sections.push(title+'\n'+notes.map((n,j)=>(j+1)+'. '+n).join('\n'));if(i.comments?.length)sections.push('메모\n'+i.comments.map((n,j)=>(j+1)+'. '+n.author+'\n'+n.text).join('\n\n'));return {bytes:new TextEncoder().encode(sections.join('\n\n')),checks:{textIncluded:true,footnotes:i.footnotes,endnotes:i.endnotes}}}const result=await request('export',{format,password}),bytes=FS.readFile(result.path).slice();if(format==='xlsx'){const archive=await calcArchive();result.checks.commentsPreserved=archive.verifyCalcMemos(result.commentSnapshot,await archive.readCalcMemos(bytes));delete result.checks.commentsNeedArchiveVerification;result.checks.commentArchiveVerified=true;delete result.commentSnapshot}return {...result,bytes}},
 async thumbnail(index){await ready;FS.mkdirTree('/tmp/lucid');const result=await request('slide-thumbnail',{index});const bytes=FS.readFile(result.path).slice();try{FS.unlink(result.path)}catch{}return bytes},
 async info(detail=false){await ready;return request('info',{detail})},
 async text(){return (await request('info',{detail:true})).text},
 async command(command,args={}){await ready;const result=await request('command',{command,args});emit('view');return result},
 async action(cmd,args={}){await ready;const result=await request(cmd,args);if(!/^(memo-(list|capture|overlay|targets)|view-info|slide-(thumbnail|selection|objects)|calc-selection|calc-block|command-status)$/.test(cmd))emit('view');return result},
 async insertText(text){return request('insert-text',{text})},
 async insertNote(text,endnote=false){return request('insert-note',{text,endnote})}
};
for(const event of ['wheel','pointerup','keyup'])canvas.addEventListener(event,()=>emit('view'),{passive:true});
canvas.addEventListener('contextmenu',e=>e.preventDefault());canvas.addEventListener('wheel',e=>e.preventDefault(),{passive:false});canvas.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.altKey&&e.code==='KeyM'){e.preventDefault();e.stopImmediatePropagation();emit('memo-new');return}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();e.stopImmediatePropagation();emit('save')}},true);
// Emscripten's package reader accepts an incomplete body and indexes it using
// the decoded offsets from the metadata. Verify the bytes before it mounts them.
async function preloadOfficeData(){
 const response=await fetch(base+'soffice.data');
 if(!response.ok)throw Error('문서 엔진 데이터를 내려받지 못했습니다.');
 let bytes=await response.arrayBuffer();
 if(bytes.byteLength===15891013){
  try{
   const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('brotli'));
   bytes=await new Response(stream).arrayBuffer();
  }catch{throw Error('브라우저가 압축된 문서 엔진 데이터를 해제하지 못했습니다.')}
 }
 if(bytes.byteLength!==99520604||new DataView(bytes).getUint32(0)!==0x504b0304)
  throw Error('문서 엔진 데이터가 완전히 전달되지 않았습니다.');
 Module.getPreloadedPackage=()=>{const data=bytes;bytes=null;return data};
}
async function start(){
 // Calc and Impress load this file straight into their page, where the language-pack loader is not included yet.
 if(!window.loadLucidEngineLocale)await new Promise(done=>{const s=document.createElement('script');s.src=new URL('../__studio/engine.js',scriptBase).href;s.onload=s.onerror=done;document.head.append(s)});
 // A missing language pack must not stop the engine: it then starts with its built-in English interface.
 const loadLocale=window.loadLucidEngineLocale?await window.loadLucidEngineLocale(Module,new URL("../__studio/engine/",scriptBase)).catch(e=>{console.warn('Office language pack:',e.message);return()=>{}}):()=>{};
 if(!crossOriginIsolated||!window.SharedArrayBuffer)throw Error('이 브라우저에서 문서 엔진의 메모리 격리를 사용할 수 없습니다. 최신 데스크톱 브라우저 또는 무설치 프로그램을 이용하세요.');
 if(!window.lucidDesktop && /\/(?:calc|impress)\.html$/.test(location.pathname))await preloadOfficeData();
 const fonts=await Promise.all(['NanumGothic.ttf','NanumMyeongjo.ttf'].map(async name=>({name,bytes:new Uint8Array(await fetch(new URL('../fonts/'+name,scriptBase)).then(r=>r.arrayBuffer()))})));
 Module.preRun=[()=>{loadLocale();FS.mkdirTree('/instdir/share/fonts/truetype');for(const f of fonts)FS.writeFile('/instdir/share/fonts/truetype/'+f.name,f.bytes)}];
 const script=document.createElement('script');script.src=base+'soffice.js';script.onerror=()=>rejectReady(Error('문서 엔진 파일을 불러오지 못했습니다.'));
 script.onload=()=>Module.uno_main.then(p=>{port=p;port.onmessage=e=>{const m=e.data;if(m.cmd==='ready'){resolveReady();return}if(m.fatal){failEngine(Error('편집 엔진이 중단됐습니다 ('+(m.phase||'문서 작업')+'). '+m.error+' · 새 문서 버튼으로 다시 시작하거나 원본을 다시 여세요.'));return}if(['changed','save','open','new','selection'].includes(m.cmd)){emit(m.cmd,m);return}const call=pending.get(m.id);if(call){clearTimeout(call.timeout);pending.delete(m.id);m.error?call.reject(Error(m.error)):call.resolve(m.result)}}}).catch(rejectReady);
 document.body.append(script);
}
start().catch(e=>{document.getElementById('progress').textContent=e.message;rejectReady(e)});
