import {Workspace} from './workspace.js';
import {OfficeTools} from './tools.js';
import {CloudWorkspace} from './cloud.js';
import {programs,programForFile,launchProgram,offerTransfer,acceptTransfer} from './programs.js';
export async function startOffice(program){
 if(!window.lucidDesktop && new URL(location.href).searchParams.get('engine')==='browser'){
  const {startCompatibilityEditor}=await import('./office/recovery/start.js');
  return startCompatibilityEditor(program);
 }

 const $=id=>document.getElementById(id),modal=$('modal');let dirty=false,working=false,initialized=false,timer;
 const toast=message=>{$('toast').textContent=message;$('toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,6500)};
 const error=e=>{if(e?.name!=='AbortError'){console.error(e);toast(e.message||String(e));$('save-status').textContent='작업을 완료하지 못했습니다'}};
 const guarded=fn=>async(...args)=>{try{return await fn(...args)}catch(e){error(e)}};
 const show=(title,html)=>{$('modal-title').textContent=title;$('modal-content').innerHTML=html;if(!modal.open)modal.showModal()};
 const download=(bytes,name,mime='application/octet-stream')=>{const url=URL.createObjectURL(new Blob([bytes],{type:mime}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)};
 const title=name=>{$('document-name').textContent=name;document.title=(dirty?'● ':'')+name+' · Lucid '+programs[program].name};
 const busy=(value,message)=>{working=value;for(const id of ['open-file','save-file','new-file','check-file'])$(id).disabled=value;if(message)$('save-status').textContent=message};
 const w=new Workspace({program,directEngine:true,show,toast,error,download,title,busy,setDirty:value=>{dirty=value},mayReplace:async()=>!dirty||confirm('저장하지 않은 변경 내용이 있습니다. 현재 문서를 닫고 계속할까요?')});
 $('office-panel').querySelector('.office-tools').replaceChildren();
 const basicUrl=()=>{const url=new URL(location.href);url.searchParams.set('engine','browser');return url;};
 let switching=false;
 function openBasicAfterFailure() {
  if(window.lucidDesktop || switching)return;
  if(!dirty && !w.original) {
   switching=true;
   location.replace(basicUrl().href);
   return;
  }
  show('전체 편집 엔진이 중단됐습니다.','<p>기본 편집기를 새 창에서 열어 작업을 이어갈 수 있습니다.</p><a id="open-basic" class="action" target="_blank" rel="noopener">기본 편집기 열기</a>');
  $('open-basic').href=basicUrl().href;
  if(w.original){
   const original=document.createElement('button');original.textContent='열었던 원본 파일 받기';
   original.onclick=()=>w.originalDownload();$('modal-content').append(original);
  }
 }
 if(!window.lucidDesktop)window.addEventListener('lucid-office-failed',openBasicAfterFailure,{once:true});
 const openBytes=async(bytes,name)=>{const kind=programForFile(name);if(kind!==program)return offerTransfer(kind,bytes,name,{show,toast,error});return w.openBytes(bytes,name)};
 const host={workspace:w,show,toast,error,download,openBytes,save:()=>w.save()};
 window.lucid={program,workspace:w,openBytes,saveDialog:()=>w.save(),checkDocument:()=>w.check(),get ready(){return initialized}};
 if(program==='calc'){
 const bar=document.createElement('div');bar.className='calc-formula-bar';bar.innerHTML='<label class="cell-address"><span class="sr-only">셀 주소</span><input id="cell-reference" value="A1" aria-label="셀 주소"></label><button id="insert-function" title="함수 마법사">ƒx</button><input id="formula-input" aria-label="선택한 셀의 내용 또는 수식" placeholder="값 또는 =로 시작하는 수식 입력"><button id="formula-apply" title="셀에 적용">✓</button>';$('ribbon-host').after(bar);
 let selection={sheet:0,range:'A1'};
 const sync=s=>{if(!s)return;selection=s;if(document.activeElement!==$('formula-input'))$('formula-input').value=s.formula||'';if(document.activeElement!==$('cell-reference'))$('cell-reference').value=s.range};
 window.addEventListener('lucid-office-selection',e=>sync(e.detail.selection));window.addEventListener('lucid-office-changed',()=>{if(w.office&&!working)w.office.action('calc-selection').then(sync).catch(()=>{})});
 const apply=guarded(async()=>{await w.office.action('calc-range',{sheet:selection.sheet,range:selection.range,values:[[$('formula-input').value]]});$('qtcanvas').focus()});
 const tabs=document.createElement('nav');tabs.id='calc-sheet-tabs';tabs.setAttribute('aria-label','통합 문서 시트');$('office-panel').append(tabs);let sheetTimer;
 const refreshSheets=async()=>{if(!w.office)return;try{const info=await w.office.info(),current=await w.office.action('calc-selection');tabs.replaceChildren();for(const [index,sheet]of info.sheets.entries()){if(sheet.visible===false)continue;const b=document.createElement('button');b.textContent=sheet.name;b.dataset.sheet=index;b.classList.toggle('selected',index===current.sheet);b.onclick=guarded(async()=>{await w.office.action('calc-sheet',{action:'activate',name:sheet.name});await refreshSheets();$('qtcanvas').focus()});b.ondblclick=guarded(()=>w.sheetDialog());tabs.append(b)}const plus=document.createElement('button');plus.textContent='＋';plus.setAttribute('aria-label','시트 추가');plus.onclick=guarded(async()=>{const name=await w.form('시트 추가','<label class="field">시트 이름<input id="new-sheet-name" value="새 시트"></label>',()=>$('new-sheet-name').value.trim());await w.office.action('calc-sheet',{action:'add',name});await refreshSheets()});tabs.append(plus)}catch(e){console.warn(e)}};
 w.refreshSheets=refreshSheets;window.addEventListener('lucid-office-changed',()=>{clearTimeout(sheetTimer);sheetTimer=setTimeout(refreshSheets,600)});window.addEventListener('lucid-document-mode',()=>{clearTimeout(sheetTimer);sheetTimer=setTimeout(refreshSheets,300)});window.addEventListener('lucid-office-selection',e=>tabs.querySelectorAll('[data-sheet]').forEach(b=>b.classList.toggle('selected',+b.dataset.sheet===e.detail.selection?.sheet)));
 $('formula-input').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();apply()}else if(e.key==='Escape'){sync(selection);$('qtcanvas').focus()}};$('formula-apply').onclick=apply;
 $('cell-reference').onkeydown=guarded(async e=>{if(e.key==='Enter'){e.preventDefault();await w.office.action('calc-select',{range:$('cell-reference').value});$('qtcanvas').focus()}});$('insert-function').onclick=guarded(()=>w.office.command('.uno:FunctionDialog'));
 }
 if(program==='impress'){
 const surface=document.createElement('div');surface.className='slide-editor-surface';const nav=document.createElement('aside');nav.className='slide-navigator';nav.setAttribute('aria-label','슬라이드 탐색');nav.innerHTML='<div class="slide-nav-heading"><strong>슬라이드</strong><button id="nav-add-slide" title="새 슬라이드">＋</button></div><div id="slide-thumbnails"></div>';$('office-panel').append(surface);surface.append(nav,$('office-frame-holder'));$('nav-add-slide').onclick=guarded(()=>w.office.action('slide',{action:'add'}));
 let refreshing=false,refreshAgain=false,thumbTimer,urls=[];
 const refresh=async()=>{if(!w.office||working)return;if(refreshing){refreshAgain=true;return}refreshing=true;try{const info=await w.office.info(),list=$('slide-thumbnails'),next=document.createDocumentFragment(),newUrls=[];for(const [index,slide]of info.slides.entries()){const button=document.createElement('button');button.className='slide-thumbnail';button.dataset.slide=index;button.setAttribute('aria-label',(index+1)+'번 슬라이드 '+slide.text.slice(0,80));const label=document.createElement('span');label.textContent=String(index+1);button.append(label);try{if(index>=100)throw Error('텍스트 미리보기');const bytes=await w.office.thumbnail(index),url=URL.createObjectURL(new Blob([bytes],{type:'image/png'})),img=document.createElement('img');newUrls.push(url);img.src=url;img.alt=slide.text.slice(0,80)||'빈 슬라이드';button.append(img)}catch{const text=document.createElement('p');text.textContent=slide.text.slice(0,100)||'빈 슬라이드';button.append(text)}button.onclick=guarded(async()=>{await w.office.action('slide',{action:'goto',index});list.querySelectorAll('button').forEach(b=>b.classList.toggle('active',b===button));$('qtcanvas').focus()});next.append(button)}list.replaceChildren(next);urls.forEach(URL.revokeObjectURL);urls=newUrls}catch(e){console.warn(e)}finally{refreshing=false;if(refreshAgain){refreshAgain=false;setTimeout(refresh,300)}}};
 const schedule=()=>{clearTimeout(thumbTimer);thumbTimer=setTimeout(refresh,800)};window.addEventListener('lucid-office-changed',schedule);window.addEventListener('lucid-document-mode',schedule);window.addEventListener('lucid-office-selection',e=>{if(e.detail.selection?.kind==='impress')$('slide-thumbnails').querySelectorAll('button').forEach(b=>b.classList.toggle('active',+b.dataset.slide===e.detail.selection.slide))});w.refreshThumbnails=refresh;
 }
 lucid.tools=new OfficeTools(host,{toolbar:false});lucid.cloud=new CloudWorkspace(host);
 $('file-input').accept=programs[program].accept;$('open-file').onclick=()=>$('file-input').click();$('file-input').onchange=guarded(async e=>{const file=e.target.files[0];if(file)await openBytes(await file.arrayBuffer(),file.name);e.target.value=''});
 $('save-file').onclick=guarded(()=>w.save());$('new-file').onclick=guarded(()=>w.create(program));$('check-file').onclick=guarded(()=>w.check());$('original-file').onclick=()=>w.originalDownload();
 $('suite-home').onclick=()=>launchProgram('suite');$('close-modal').onclick=()=>{if(!working)modal.close()};modal.addEventListener('cancel',e=>{if(working)e.preventDefault()});
 $('help-button').onclick=()=>window.open('./office-features.html','_blank','noopener');
 $('licenses-button').onclick=()=>window.open('./THIRD-PARTY-NOTICES.txt','_blank','noopener');
 document.addEventListener('dragover',e=>{if([...e.dataTransfer.types].includes('Files'))e.preventDefault()},true);
 document.addEventListener('drop',guarded(async e=>{const file=e.dataTransfer?.files[0];if(file){e.preventDefault();e.stopImmediatePropagation();await openBytes(await file.arrayBuffer(),file.name)}}),true);
 document.addEventListener('keydown',e=>{if(!modal.open&&(e.ctrlKey||e.metaKey)){const key=e.key.toLowerCase();if(key==='o'){e.preventDefault();$('file-input').click()}else if(key==='s'){e.preventDefault();if(!working)guarded(()=>w.save())()}else if(e.shiftKey&&key==='p'){e.preventDefault();w.ribbon?.search()}}},true);
 window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
 try{await w.create(program);initialized=true;w.refreshThumbnails?.();w.refreshSheets?.();$('engine-status').textContent=programs[program].name+' · '+(window.lucidDesktop?'기기에서 편집':'웹 편집');if(window.lucidDesktop)window.lucidDesktop.onOpenFile(file=>guarded(()=>openBytes(new Uint8Array(file.bytes),file.name))());acceptTransfer(openBytes,error)}catch(e){
 if(!window.lucidDesktop){openBasicAfterFailure();return;}
 error(e);show('프로그램 시작 실패','<p id="startup-error"></p><button id="retry-start" class="action">다시 시작</button>');$('startup-error').textContent=e.message;$('retry-start').onclick=()=>location.reload()}finally{busy(false)}
}
