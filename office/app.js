import {OfficeTools} from './tools.js';
import {CloudWorkspace} from './cloud.js';
import {Workspace} from './workspace.js';
import {programs,programForFile,currentProgram,launchProgram,acceptTransfer,offerTransfer} from './programs.js';
const program=currentProgram();
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let workspace;
let studio,engine,original=null,dirty=false,busy=false,recoveryTimer=null,sessionSerial=0,toastTimer;
let title='빈 문서.hwpx';
const desktop=window.lucidDesktop;
const modal=$('modal');
function toast(msg){$('toast').textContent=msg;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,6000)}
function show(title,html){$('modal-title').textContent=title;$('modal-content').innerHTML=html;if(!modal.open)modal.showModal()}
function failure(err){if(err?.name==='AbortError')return;console.error(err);toast(err?.message||String(err));$('save-status').textContent='작업을 완료하지 못했습니다'}
function guarded(fn){return async(...args)=>{try{return await fn(...args)}catch(e){failure(e)}}}
document.addEventListener('lucid-language-change',()=>{if(!original && ['빈 문서.hwpx','새 문서.hwp'].includes(title))updateTitle(title)});
function updateTitle(name){title=name||'빈 문서.hwpx';const display=!original && ['빈 문서.hwpx','새 문서.hwp'].includes(title)?(window.LucidLocale?.t(title)??title):title;$('document-name').textContent=display;document.title=`${dirty?'● ':''}${display} · Lucid ${programs[program].name}`}
function setBusy(value,msg){busy=value;['open-file','save-file','new-file','check-file'].forEach(id=>$(id).disabled=value);if(msg)$('save-status').textContent=msg}
function download(bytes,name,mime='application/octet-stream'){const url=URL.createObjectURL(new Blob([bytes],{type:mime}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)}
function copyName(name,format){return name.replace(/\.(hwp|hwpx|hml)$/i,'').replace(/-편집본$/,'')+'-편집본.'+format}
function ready(){if(workspace?.busy)throw Error('진행 중인 작업을 마친 뒤 다시 시도하세요.');if(!workspace)throw Error('편집기가 아직 준비되지 않았습니다.');if(busy)throw Error('현재 작업이 끝난 뒤 다시 시도하세요.')}
async function mayReplace(){if(!dirty)return true;return confirm('다운로드하지 않은 변경 내용이 있습니다. 현재 문서를 닫고 계속할까요?')}

// Device-local recovery. Encrypted documents never enter this store.
const dbPromise=new Promise((resolve,reject)=>{const req=indexedDB.open('lucid-writer',1);req.onupgradeneeded=()=>req.result.createObjectStore('recovery');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
async function localRecord(value){if(desktop)return value===undefined?desktop.readRecovery():desktop.writeRecovery(value);const db=await dbPromise;return new Promise((resolve,reject)=>{const tx=db.transaction('recovery',value===undefined?'readonly':'readwrite');const store=tx.objectStore('recovery');const req=value===undefined?store.get('current'):value===null?store.delete('current'):store.put(value,'current');let result;req.onsuccess=()=>result=req.result;tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error)})}
async function backup(){if(workspace?.active)return;if(!engine||busy||!dirty||engine.info().encrypted)return;const serial=sessionSerial;try{const info=engine.info();const format=info.format==='hwpx'?'hwpx':'hwp';const out=await engine.exportChecked(format);if(serial!==sessionSerial)return;await localRecord({name:title,format,bytes:out.bytes,time:Date.now(),original});$('save-status').textContent='이 기기에 복구본 저장됨'}catch(e){$('save-status').textContent='복구본 저장 실패 · 사본을 다운로드하세요';console.warn('Recovery failed',e)}}
function changed(){if(workspace?.active)return;if(!engine)return;try{const info=engine.info();dirty=info.dirty;updateTitle(info.name||title);$('save-status').textContent=dirty?(info.encrypted?'암호 문서 · 자동 복구 제외':'편집 중 · 사본을 저장하세요'):'편집 준비됨';if(dirty){clearTimeout(recoveryTimer);recoveryTimer=setTimeout(backup,10000)}}catch{}}

async function openBytes(bytes,name,{restoring=false}={}){
  if(programForFile(name)!==program){offerTransfer(programForFile(name),bytes,name,{show,toast,error:failure});return false;}
  if(!/\.(hwp|hwpx|hml)$/i.test(name))return workspace.openBytes(bytes,name);
  await ensureWriter();
  ready();if(!await mayReplace())return false;workspace.activate('hwp');
  if(bytes.byteLength>64*1024*1024)throw Error('이 버전에서는 64MB 이하 문서를 열 수 있습니다.');
  if(!/\.(hwp|hwpx|hml)$/i.test(name))throw Error('HWP, HWPX 또는 HML 문서를 선택하세요.');
  setBusy(true,'문서 여는 중');clearTimeout(recoveryTimer);sessionSerial++;
  try{const stable=new Uint8Array(bytes);const result=await studio.loadFile(stable.slice(),name,{skipUnsavedGuard:true,suppressDialogs:false});original={name,bytes:stable};$('original-file').disabled=false;dirty=false;updateTitle(name);$('save-status').textContent=`${result.pageCount}쪽 · 원본 보관 중`;if(!restoring&&!engine.info().encrypted){await localRecord({name,format:engine.info().format,bytes:stable,time:Date.now(),original}).catch(()=>toast('문서는 열렸지만 복구본을 저장하지 못했습니다.'));}window.dispatchEvent(new Event('lucid-document-ready'));return true}finally{setBusy(false)}
}
async function openFile(file){if(file)await openBytes(await file.arrayBuffer(),file.name)}
async function newDocument(){await ensureWriter();ready();if(!await mayReplace())return;workspace.activate('hwp');setBusy(true,'새 문서 준비 중');clearTimeout(recoveryTimer);sessionSerial++;try{await engine.newDocument();original=null;dirty=false;$('original-file').disabled=true;updateTitle('빈 문서.hwpx');$('save-status').textContent='새 문서 · HWP/HWPX로 저장 가능';window.dispatchEvent(new Event('lucid-document-ready'))}finally{setBusy(false)}}

function saveDialog(format){if(workspace?.active)return workspace.save();ready();const info=engine.info();format=format|| (info.format==='hwp'?'hwp':'hwpx');show('사본 저장',`<p>원본과 별도로 편집본을 저장합니다. 저장 전에 파일을 다시 읽어 본문과 알려진 개체 손실을 검사합니다.</p><label class="field">파일 이름<input id="save-name" type="text" value="${esc(copyName(title,format))}"></label><label class="field">파일 형식<select id="save-format"><option value="hwpx" ${format==='hwpx'?'selected':''}>HWPX · 개방형 한글 문서</option><option value="hwp" ${format==='hwp'?'selected':''}>HWP · 한글 5.0 문서</option></select></label><label class="field">저장 암호 ${info.encrypted?'(필수)':'(선택)'}<input id="save-password" type="password" autocomplete="new-password" placeholder="${info.encrypted?'암호 문서의 저장 암호를 입력하세요':'비워 두면 암호 없이 저장'}"></label><p class="muted">자체 재열기 검사는 한컴오피스에서의 레이아웃 검증을 대신하지 않습니다. 최종 전달 전에 한컴에서 확인하세요.</p><p id="save-detail" role="status"></p><div class="modal-actions"><button id="cancel-save">취소</button><button class="action" id="confirm-save">검사 후 저장</button></div>`);
  $('save-format').onchange=()=>$('save-name').value=$('save-name').value.replace(/\.(hwp|hwpx)$/i,'')+'.'+$('save-format').value;
  $('cancel-save').onclick=()=>modal.close();$('confirm-save').onclick=guarded(async()=>{
    if(busy)return;const fmt=$('save-format').value;const password=$('save-password').value;
    let name=$('save-name').value.trim().replace(/[\\/:*?"<>|\x00-\x1f]/g,'_');if(!name)throw Error('파일 이름을 입력하세요.');name=name.replace(/\.(hwp|hwpx)$/i,'')+'.'+fmt;
    setBusy(true,'저장 검사 중');$('confirm-save').disabled=true;
    try{
      const out=await engine.exportChecked(fmt,password);$('save-detail').textContent=`재열기 성공 · 본문 일치 · ${out.check.pagesAfter}쪽`;
      if(out.check.pagesBefore!==out.check.pagesAfter&&!confirm(`저장 전 ${out.check.pagesBefore}쪽, 재열기 후 ${out.check.pagesAfter}쪽으로 쪽 수가 달라졌습니다. 사본을 내려받아 한컴에서 확인할까요?`))return;
      const savedState=await studio.getDocumentState();
      let confirmed=false;
      if(desktop){const result=await desktop.saveFile({name,bytes:out.bytes});if(result.cancelled)return;confirmed=true;}
      else if(window.showSaveFilePicker){try{const handle=await showSaveFilePicker({suggestedName:name,types:[{description:fmt.toUpperCase()+' 문서',accept:{'application/octet-stream':['.'+fmt]}}]});const writable=await handle.createWritable();try{await writable.write(out.bytes);await writable.close();confirmed=true}catch(e){await writable.abort().catch(()=>{});throw e}}catch(e){if(e.name==='AbortError')return;if(e.name!=='SecurityError')throw e;download(out.bytes,name)}}
      else download(out.bytes,name);
      const current=await studio.getDocumentState();
      if(confirmed&&current.documentEpoch===savedState.documentEpoch&&current.changeSeq===savedState.changeSeq){await studio.notifySaved(name);dirty=false;await localRecord(null).catch(()=>{});updateTitle(name);$('save-status').textContent='사본 저장 완료';}else $('save-status').textContent=confirmed?'사본 저장됨 · 이후 편집 내용 있음':'다운로드 요청됨 · 완료 여부를 확인하세요';
      toast(confirmed?'검사를 통과한 사본을 저장했습니다.':'검사를 통과한 사본의 다운로드를 요청했습니다.');modal.close();
    }finally{setBusy(false);if($('confirm-save'))$('confirm-save').disabled=false;}
  });
}

async function checkDocument(){if(workspace?.active)return workspace.check();ready();show('문서 호환성 확인','<p>문서 구조와 글꼴을 확인하고 있습니다.</p>');const data=await engine.inspect();const info=data.info;let checks=[];for(const fmt of ['hwpx','hwp']){try{if(info.encrypted){checks.push({fmt,error:'암호 문서는 저장 화면에서 암호와 함께 검사합니다.'});continue}const out=await engine.exportChecked(fmt);checks.push({fmt,check:out.check})}catch(e){checks.push({fmt,error:e.message})}}
  let fonts;try{fonts=await studio.getFontDecisionTrace(0,{maxCharacters:128})}catch{fonts=null}
  const report={version:'0.5.1',engine:'rhwp 0.8.7',date:new Date().toISOString(),file:title,info,checks,firstPageFontTrace:fonts,fontState:data.fontState,hancomVerified:false};
  show('문서 호환성 확인',`<p><strong>${esc(title)}</strong> · ${info.pageCount}쪽 · ${esc(String(info.format).toUpperCase())}</p><table><thead><tr><th>저장 형식</th><th>자체 검사</th></tr></thead><tbody>${checks.map(r=>`<tr><td>${r.fmt.toUpperCase()}</td><td>${r.error?`<span class="error">${esc(r.error)}</span>`:`<span class="success">재열기·본문 일치, 알려진 손실 없음</span><br>${r.check.pagesBefore} → ${r.check.pagesAfter}쪽`}</td></tr>`).join('')}</tbody></table><div class="note">한컴오피스·한컴뷰어와의 화면 대조는 수행하지 않았습니다. 자체 검사를 통과해도 글꼴 대체, 개체 배치, 줄바꿈, 수식 모양에 차이가 있을 수 있습니다.</div><h3>글꼴 확인</h3><p>원문에 쓰인 글꼴이 이 기기에 없으면 제공 글꼴로 대체됩니다. 원문 글꼴을 이 기기에 설치한 뒤 문서를 다시 여세요. 로컬 글꼴 사용 안내가 표시되면 허용할 수 있습니다. 상세 보고서에는 첫 쪽의 글꼴 진단을 포함합니다.</p><div class="modal-actions"><button class="action" id="export-report">진단 보고서 받기</button></div>`);
  $('export-report').onclick=()=>download(JSON.stringify(report,null,2),title.replace(/\.[^.]+$/,'')+'-호환성.json','application/json');
}

async function recoveryDialog(){const r=await localRecord();if(!r){show('이 기기의 복구본','<p>저장된 복구본이 없습니다.</p><p class="muted">HWP/HWPX를 편집한 뒤 약 10초 동안 입력이 없으면 복구본을 저장합니다. 암호 문서·일반 문서·PDF는 자동 복구에서 제외됩니다.</p>');return;}show('이 기기의 복구본',`<p><strong>${esc(r.name)}</strong><br>${new Date(r.time).toLocaleString('ko-KR')}</p><p class="muted">이 기기에 보관된 가장 최근 문서입니다. 다른 기기나 웹·데스크톱 간에는 자동 동기화되지 않습니다.</p><div class="modal-actions"><button id="remove-recovery">삭제</button><button id="download-recovery">파일 받기</button><button id="restore-recovery" class="action">이어 편집</button></div>`);
  $('download-recovery').onclick=()=>download(new Uint8Array(r.bytes),r.name.replace(/\.(hwp|hwpx|hml)$/i,'')+'-복구본.'+r.format);
  $('restore-recovery').onclick=guarded(async()=>{if(await openBytes(new Uint8Array(r.bytes),r.name,{restoring:true})){original=r.original||{name:r.name,bytes:new Uint8Array(r.bytes)};modal.close();toast('복구본을 열었습니다.')}});
  $('remove-recovery').onclick=guarded(async()=>{if(confirm('이 기기에 저장한 복구본을 삭제할까요?')){await localRecord(null);modal.close();toast('복구본을 삭제했습니다.')}});
}


function help(){show('사용 방법과 지원 범위',`<p><strong>루시드 오피스 0.5</strong> · Writer 문서·PDF, Calc 스프레드시트, Impress 프레젠테이션을 편집합니다. 상단 프로그램 버튼을 누르면 별도 창으로 열립니다.</p><table><tr><th>형식</th><th>지원 범위</th></tr><tr><td>HWP/HWPX</td><td>기존 한글 문서 편집·저장, HML 일부 읽기</td></tr><tr><td>DOCX·DOC·ODT·RTF</td><td>열기·서식·표·그림·각주·미주 편집 및 원래 형식 저장</td></tr><tr><td>XLSX·XLS·ODS·CSV</td><td>셀·시트·수식·함수·서식·정렬·필터·차트·피벗 테이블. Excel의 일부 최신 함수와 고유 기능은 차이가 있습니다.</td></tr><tr><td>PPTX·PPT·ODP</td><td>슬라이드·텍스트·그림·도형·표·차트·전환·애니메이션·마스터·PDF 발표 보기</td></tr><tr><td>TXT·HTML</td><td>열기·편집·저장. TXT는 서식 없이 저장</td></tr><tr><td>문서형 PDF</td><td>텍스트 선택·복사, 내장 링크 이동, 본문 줄 교체, 텍스트·도형·메모·그림, 각주·미주·쪽 번호, 페이지 관리, 양식 입력</td></tr><tr><td>스캔 PDF</td><td>한국어·영어 OCR, 인식 교정, 검색 텍스트 추가, 선택한 줄의 이미지 영역을 지우고 새 글자로 교체</td></tr></table><p>문서 열기 → 편집 → 상단 <strong>사본 저장</strong> 순서로 사용합니다. 각 프로그램에서 새 문서를 만들 수 있습니다. PDF에서는 도구를 고른 뒤 페이지를 클릭하거나 드래그하세요.</p><div class="note">모든 파일 형식이나 한컴·MS Word·ezPDF 전체 기능과 완전 호환을 보장하는 버전은 아닙니다. 대체 글꼴, 복잡한 개체, 매크로·전자서명·보호 문서는 제한됩니다. PDF 본문 수정은 줄 단위이며 문단 전체를 자동 재배치하지 않습니다. OCR 결과는 직접 확인·교정하세요.</div><p class="muted">일반 문서와 PDF는 수시로 사본을 저장하세요. 자동 복구는 HWP/HWPX 문서만 지원합니다. 원본 받기는 편집 전 원본을 그대로 돌려줍니다.</p><a href="./guide.html" target="_blank" rel="noopener">전체 사용 안내</a>`)}
function licenses(){show('오픈소스와 소스 코드',`<p>루시드 오피스의 추가 기능과 PDF 통합은 AGPL-3.0-or-later로 제공됩니다. 각 엔진과 글꼴에는 해당 원저작자의 라이선스가 적용됩니다.</p><p>HWP/HWPX: rhwp 0.8.7 · MIT<br>일반 문서: LibreOffice/ZetaOffice · MPL/LGPL, ZetaJS · MIT<br>PDF: MuPDF 1.28.1 · AGPL<br>문자 인식: Tesseract.js 7.0.0 · Apache-2.0</p><p><a href="https://github.com/WingedhussarYG/Hyeonjin-Jeong/releases/latest" target="_blank" rel="noopener">앱 소스 코드(Lucid Studio 통합 소스) 받기</a><br><a href="https://github.com/WingedhussarYG/Hyeonjin-Jeong/releases/latest/download/Third-Party-Source-MuPDF-1.28.1.tar.gz">MuPDF 전체 소스</a><br><a href="./sources/README.txt" target="_blank">빌드 방법 및 엔진 소스 위치</a><br><a href="./AGPL-3.0.txt" target="_blank">AGPL 라이선스</a> · <a href="./THIRD-PARTY-NOTICES.txt" target="_blank">전체 고지</a> · <a href="./rhwp/fonts/FONTS.md" target="_blank">글꼴 출처</a></p><p class="muted">한컴·Microsoft·ezPDF와 제휴·승인 관계가 없는 독립 프로그램입니다.</p>`)}

function attachUI(){
  $('open-file').onclick=()=>$('file-input').click();$('file-input').onchange=guarded(async e=>{await openFile(e.target.files[0]);e.target.value=''});
  document.querySelectorAll('[data-launch]').forEach(b=>b.onclick=()=>launchProgram(b.dataset.launch));$('new-file').onclick=()=>workspace.newDialog();$('save-file').onclick=guarded(()=>saveDialog());$('check-file').onclick=guarded(checkDocument);
  $('original-file').onclick=()=>workspace.active?workspace.originalDownload():original&&download(original.bytes,original.name);$('recovery-button').onclick=guarded(recoveryDialog);$('help-button').onclick=help;$('licenses-button').onclick=licenses;$('close-modal').onclick=()=>{if(!busy)modal.close()};modal.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
  document.querySelector('.brand').onclick=e=>{e.preventDefault();launchProgram('suite')};
  const handleKey=e=>{if((e.ctrlKey||e.metaKey)&&['s','ㅅ','ㄴ','o','ㅐ','n'].includes(e.key.toLowerCase())){const key=e.key.toLowerCase();if(['s','ㄴ','ㅅ'].includes(key)){e.preventDefault();e.stopImmediatePropagation();if(!busy&&!modal.open)guarded(()=>saveDialog())()}else if(['o','ㅐ'].includes(key)){e.preventDefault();e.stopImmediatePropagation();$('file-input').click()}}};
  document.addEventListener('keydown',handleKey,true);
  attachDocumentEvents(document);
  window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
}

function registerTools(){const c=document.modelContext;if(!c?.registerTool)return;const lifecycle=new AbortController();window.addEventListener('pagehide',()=>lifecycle.abort(),{once:true});const reg=(tool)=>Promise.resolve(c.registerTool(tool,{signal:lifecycle.signal})).catch(console.warn);
  reg({name:'lucid_read_document',description:'Read the currently open document text and page count. Contains user document content.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,untrustedContentHint:true},execute:async input=>{if(!input||typeof input!=='object'||Object.keys(input).length)throw Error('Expected an empty object.');ready();return workspace?.active?{name:title,text:await workspace.text()}:{name:title,pageCount:engine.info().pageCount,text:engine.text()}}});
  reg({name:'lucid_start_save_copy',description:'Open the save-copy dialog. Does not save or download a file.',inputSchema:{type:'object',properties:{format:{type:'string',enum:['hwp','hwpx']}},required:['format'],additionalProperties:false},annotations:{readOnlyHint:false},execute:async input=>{if(!input||!['hwp','hwpx'].includes(input.format)||Object.keys(input).some(k=>k!=='format'))throw Error('Expected hwp or hwpx.');saveDialog(input.format);return {dialogOpen:modal.open,format:input.format,saved:false}}});
}

function attachDocumentEvents(doc){
 doc.addEventListener('dragover',e=>{if([...e.dataTransfer.types].includes('Files'))e.preventDefault()},true);
 doc.addEventListener('drop',e=>{const f=e.dataTransfer?.files[0];if(f){e.preventDefault();e.stopImmediatePropagation();guarded(()=>openFile(f))()}},true);
}
let writerLoading;
async function ensureWriter(){
 if(program!=='writer')throw Error('한글 문서는 Writer 창에서 여세요.');if(engine)return engine;
 if(writerLoading)return writerLoading;
 writerLoading=(async()=>{const {createStudio}=await import('./sdk/index.js');studio=await createStudio('#editor',{studioUrl:new URL('./rhwp/?renderer=canvas2d',location.href).href,plugins:['hwpctrl'],chrome:{menu:true,toolbar:true,statusbar:true},requestTimeoutMs:120000});engine=studio.element.contentWindow.lucidEngine;const loaded=await engine.ready();if(!loaded)await engine.newDocument();studio.element.title='HWP/HWPX 문서 편집기';engine.subscribe(changed);window.lucid.tools.memos?.attachEngine();$('loading')?.remove();
 const doc=studio.element.contentDocument;attachDocumentEvents(doc);
 doc.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&['s','o'].includes(e.key.toLowerCase())){e.preventDefault();e.stopImmediatePropagation();if(e.key.toLowerCase()==='o')$('file-input').click();else if(!busy&&!modal.open)guarded(()=>saveDialog())()}},true);
 doc.addEventListener('click',e=>{const id=e.target.closest('[data-cmd]')?.dataset.cmd;if(!id)return;let fn;if(id==='file:open')fn=()=>$('file-input').click();else if(id==='file:new-doc')fn=newDocument;else if(id.startsWith('file:save'))fn=()=>saveDialog();if(fn){e.preventDefault();e.stopImmediatePropagation();doc.querySelectorAll('.menu-item.open').forEach(x=>x.classList.remove('open'));guarded(fn)()}},true);
 doc.querySelectorAll('[data-cmd="file:export-doc"],[data-cmd="file:open-recent"],[data-cmd="file:clear-recent"]').forEach(e=>e.remove());return engine;
 })();try{return await writerLoading}finally{writerLoading=null}
}
async function init(){setBusy(true);try{
 document.body.dataset.program=program;$('program-name').textContent=programs[program].name;$('program-description').textContent=programs[program].description;$('file-input').accept=programs[program].accept;$('recovery-button').hidden=program!=='writer';
 workspace=new Workspace({program,show,toast,title:updateTitle,busy:setBusy,error:failure,download,mayReplace,newHWP:newDocument,setDirty:value=>{dirty=value}});attachUI();registerTools();
 const host={workspace,get engine(){return engine},show,toast,error:failure,download,openBytes,save:saveDialog};let initialized=false;
 window.lucid={get studio(){return studio},get engine(){return engine},workspace,openBytes,newDocument,checkDocument,saveDialog,program,get ready(){return initialized}};
 window.lucid.tools=new OfficeTools(host);window.lucid.cloud=new CloudWorkspace(host);
 if(program==='writer'){await ensureWriter();updateTitle(engine.info().name)}else{await workspace.create(program);$('loading')?.remove()}
 initialized=true;$('engine-status').textContent=programs[program].name+' · '+(desktop?'오프라인 편집':'웹 편집');
 if(desktop)desktop.onOpenFile(file=>guarded(()=>openBytes(new Uint8Array(file.bytes),file.name))());
 acceptTransfer(openBytes,failure);
 if(program==='writer'){const r=await localRecord().catch(()=>null);if(r)toast('이전에 저장한 HWP 복구본이 있습니다. ‘HWP 복구본’에서 이어 편집할 수 있습니다.')}
}catch(e){console.error(e);failure(e);$('engine-status').textContent='시작 실패';if($('load-message'))$('load-message').textContent=e.message;show('프로그램 시작 실패',`<p>${esc(e.message)}</p><p>다른 프로그램 창은 그대로 유지됩니다.</p><button id="retry-start" class="action">이 창 다시 시작</button>`);$('retry-start').onclick=()=>location.reload()}finally{setBusy(false)}}
init();
