import {acceptTransfer,launchProgram,programForFile,programs} from '../../programs.js';
import {CloudWorkspace} from '../../cloud.js';
import {OfficeFile,address,columnName,delimited} from './files.js';
import {sheetValues} from './calc.js';

const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
const styleUrl=new URL('./style.css',import.meta.url);
const scriptUrl=new URL('./jszip.min.js',import.meta.url);
function libraries(){
 const style=document.createElement('link');style.rel='stylesheet';style.href=styleUrl;document.head.append(style);
 if(window.JSZip)return Promise.resolve();
 return new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=scriptUrl;script.onload=resolve;script.onerror=()=>reject(Error('문서 구성 요소를 불러오지 못했습니다.'));document.head.append(script);});
}
const geometry=(element,box)=>Object.assign(element.style,{left:100*box.x+'%',top:100*box.y+'%',width:Math.max(4,100*box.w)+'%',height:Math.max(5,100*box.h)+'%'});
const download=(bytes,name,type='application/octet-stream')=>{
 const url=URL.createObjectURL(new Blob([bytes],{type})),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
};

export async function startCompatibilityEditor(kind){
 const calc=kind==='calc',suite=programs[kind].name,ext=calc?'xlsx':'pptx';
 const header=document.querySelector('.office-header'),footer=document.querySelector('footer'),dialog=$('modal');
 const input=$('file-input');document.body.classList.add('recovery-office');
 const bar=el('div',undefined,'compat-bar'),tabs=el('nav',undefined,'compat-tabs'),area=el('main',undefined,'compat-area'),surface=el('section',undefined,'compat-surface'),notes=el('aside',undefined,'compat-notes');
 area.append(surface,notes);document.body.replaceChildren(header,bar,tabs,area,footer,input,dialog);
 notes.hidden=true;tabs.setAttribute('aria-label',calc?'시트':'슬라이드');
 let book=null,index=0,dirty=false,revision=0,name='',generatedName=false,ref='A1',rowStart=1,colStart=1,ready=false,renderTicket=0,cellDraft=null;
 let operation=Promise.resolve();const urls=new Set();
 const status=text=>{$('save-status').textContent=text;};
 const error=e=>status(e.message||String(e));
 const guard=fn=>(...args)=>{operation=operation.then(()=>fn(...args)).catch(error);return operation;};
 const show=(title,html)=>{$('modal-title').textContent=title;$('modal-content').innerHTML=html;if(!dialog.open)dialog.showModal();};
 const close=()=>dialog.close();
 const button=(parent,label,fn)=>{const b=el('button',label);b.type='button';b.onclick=guard(fn);parent.append(b);return b;};
 function title(){const label=generatedName?(window.LucidLocale?.t(name)??name):name;document.title=(dirty?'● ':'')+label+' · Lucid '+suite;$('document-name').textContent=label+(dirty?' *':'');}
 document.addEventListener('lucid-language-change',title);
 const changed=()=>{dirty=true;revision++;title();status('변경 내용 있음');};
 const okayToReplace=()=>!dirty&&!cellDraft||confirm('저장하지 않은 변경 내용을 닫을까요?');
 async function commitCell(){
  const draft=cellDraft;if(!draft||draft.book!==book)return;
  const cells=await book.cells(draft.part);
  if((cells.get(draft.ref)?.raw||'')!==draft.value){
   await book.setCell(draft.part,draft.ref,draft.value);changed();
   if(draft.part===book.parts[index].path){const value=sheetValues(cells);for(const b of surface.querySelectorAll('button[data-ref]')){const key=b.dataset.ref,shown=value(key);b.textContent=shown===null?cells.get(key)?.raw||'':String(shown);b.setAttribute('aria-label',key+(b.textContent?' '+b.textContent:''));}}
  }
  if(cellDraft===draft)cellDraft=null;
 }
 const exportCurrent=async()=>{await commitCell();return {name:name.replace(/\.[^.]+$/,'')+'.'+ext,bytes:await book.save()};};
 const save=async()=>{
  if(!book)return;
  await commitCell();const stamp=revision,out=await exportCurrent();
  download(out.bytes,out.name,calc?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'application/vnd.openxmlformats-officedocument.presentationml.presentation');
  if(stamp===revision){dirty=false;title();}status('문서 사본을 다운로드했습니다.');
 };
 const setBook=async(b,filename,generated=false)=>{
  const previous={book,index,rowStart,colStart,ref,name,dirty,generatedName};
  book=b;index=0;rowStart=colStart=1;ref='A1';name=filename;generatedName=generated;dirty=false;revision++;
  try{await render();}catch(error){({book,index,rowStart,colStart,ref,name,dirty,generatedName}=previous);if(book)await render();throw error;}
  title();cellDraft=null;ready=true;status('편집 준비됨');
 };
 const blank=()=>OfficeFile.blank(kind);
 const newFile=async()=>{if(okayToReplace())await setBook(await blank(),(calc?'새 통합 문서':'새 프레젠테이션')+'.'+ext,true);};
 const openBytes=async(bytes,filename)=>{
  if(!okayToReplace())return;
  const suffix=filename.split('.').pop().toLowerCase();let next;
  if(calc&&(suffix==='csv'||suffix==='tsv')){
   const text=new TextDecoder().decode(bytes).replace(/^\uFEFF/,'');
   const rows=delimited(text,suffix==='tsv'?'\t':',');next=await blank();
   await next.importTable(rows);
  }else if(suffix===ext)next=await OfficeFile.load(bytes,kind);
  else throw Error('기본 편집기에서 열 수 있는 형식은 '+(calc?'XLSX, CSV, TSV':'PPTX')+'입니다. 다른 형식은 전체 엔진으로 여세요.');
  await setBook(next,filename);
 };
 const host={show,toast:status,error,download,openBytes,workspace:{program:kind,mode:'office',exportCurrent}};
 window.lucid={program:kind,workspace:host.workspace,openBytes,saveDialog:save,get ready(){return ready;},engineMode:'browser'};
 new CloudWorkspace(host);
 const setRef=pos=>{ref=pos.name;rowStart=Math.floor((pos.row-1)/24)*24+1;colStart=Math.floor((pos.col-1)/12)*12+1;};
 const tip=el('span',suite+' · 브라우저 기본 편집','compat-mode');bar.append(tip);
 button(bar,'새 문서',newFile);
 const add=button(bar,calc?'시트 추가':'슬라이드 추가',async()=>{const label=calc?prompt('시트 이름','Sheet'+(book.parts.length+1)):'';if(calc&&!label)return;index=await book.addPart(label);setRef(address('A1'));changed();await render();});
 add.setAttribute('aria-label',add.textContent);
 let field,cellAddress;
 if(calc){
  cellAddress=el('input');cellAddress.className='compat-address';cellAddress.setAttribute('aria-label','셀 주소');cellAddress.value='A1';
  field=el('input');field.className='compat-formula';field.setAttribute('aria-label','선택한 셀의 내용 또는 수식');field.placeholder='값 또는 수식 입력';bar.append(cellAddress,field);
  const remember=()=>{cellDraft={book,part:book.parts[index].path,ref,value:field.value};};
  const apply=async()=>{remember();await commitCell();await render();};
  field.oninput=remember;field.onblur=guard(commitCell);
  button(bar,'셀에 적용',apply);
  field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();guard(apply)();}if(e.key==='Escape'){cellDraft=null;guard(render)();}};
  cellAddress.onkeydown=e=>{if(e.key==='Enter')guard(async()=>{const pos=address(cellAddress.value);if(!pos)throw Error('올바른 셀 주소를 입력하세요.');setRef(pos);await render();})();};
 }else button(bar,'텍스트 상자 추가',async()=>{await book.addTextBox(book.parts[index].path);changed();await render();});
 const retry=button(bar,'전체 엔진 열기',()=>{if(okayToReplace()){dirty=false;const target=new URL(location.href);target.searchParams.delete('engine');location.assign(target.href);}});
 retry.className='compat-full';
 $('suite-home').onclick=()=>launchProgram('suite');
 $('close-modal').onclick=close;
 $('open-file').onclick=()=>input.click();
 input.accept=calc?'.xlsx,.csv,.tsv':'.pptx';
 input.onchange=guard(async()=>{const f=input.files[0];input.value='';if(f)await openBytes(await f.arrayBuffer(),f.name);});
 $('save-file').onclick=guard(save);
 $('help-button').onclick=()=>show('브라우저 기본 편집',calc?
  '<p>XLSX의 시트를 선택하고 셀 주소와 수식 입력줄로 편집합니다. CSV·TSV도 열 수 있습니다. 기본 사칙연산과 SUM·AVERAGE·MIN·MAX·COUNT를 표시합니다. 그 밖의 수식은 저장된 값이나 수식 자체를 표시하며 Excel과 전체 엔진에서 다시 계산합니다.</p><p>기존 메모는 오른쪽에 표시하며 원본 서식과 포함 파일은 사본에 보존합니다. 매크로·암호 문서·새 메모 및 고급 기능은 전체 엔진에서 지원합니다.</p>':
  '<p>PPTX 슬라이드의 텍스트를 수정하고 새 슬라이드와 텍스트 상자를 추가할 수 있습니다. 원본에 포함된 이미지·애니메이션·메모와 개체를 저장 사본에 보존합니다. 복잡한 레이아웃과 테마, 발표 모드는 전체 엔진에서 확인하세요.</p>');
 $('licenses-button').onclick=()=>window.open('./THIRD-PARTY-NOTICES.txt','_blank','noopener');
 $('engine-status').textContent='기본 편집 · '+(calc?'XLSX':'PPTX');
 function renderNotes(items){
  notes.replaceChildren();notes.hidden=!items.length;if(!items.length)return;
  notes.append(el('h2','메모 '+items.length));
  for(const item of items){const line=el('p');if(item.ref)line.append(el('strong',item.ref+' '));const body=el('span',item.text);body.dataset.userContent='';line.append(body);notes.append(line);}
 }
 async function renderSheet(part,comments,ticket){
  const cells=await book.cells(part);if(ticket!==renderTicket)return;
  const value=sheetValues(cells),annotated=new Set(comments.map(c=>c.ref)),table=el('table');table.setAttribute('aria-label','통합 문서 표');
  const heads=el('tr');heads.append(el('th',''));for(let x=colStart;x<colStart+12&&x<=16384;x++)heads.append(el('th',columnName(x)));table.append(heads);
  for(let y=rowStart;y<rowStart+24&&y<=1048576;y++){
   const tr=el('tr');tr.append(el('th',String(y)));
   for(let x=colStart;x<colStart+12&&x<=16384;x++){
    const key=columnName(x)+y,cell=cells.get(key),v=value(key),td=el('td');
    const b=el('button',v===null?cell?.raw||'':String(v));
    b.dataset.userContent='';b.dataset.ref=key;b.classList.toggle('active',key===ref);b.classList.toggle('annotated',annotated.has(key));b.tabIndex=key===ref?0:-1;b.setAttribute('aria-label',key+(b.textContent?' '+b.textContent:''));
    b.onclick=()=>{surface.querySelector('.active')?.classList.remove('active');const previous=surface.querySelector('[tabindex="0"]');if(previous)previous.tabIndex=-1;ref=key;b.tabIndex=0;cellAddress.value=key;field.value=cell?.raw||'';b.classList.add('active');};
    b.ondblclick=()=>{b.click();field.focus();field.select();};
    b.onkeydown=e=>{
     const delta={ArrowDown:[0,1],ArrowUp:[0,-1],ArrowLeft:[-1,0],ArrowRight:[1,0],Tab:[e.shiftKey?-1:1,0]}[e.key];
     if(delta){e.preventDefault();const pos=address(columnName(Math.max(1,Math.min(16384,x+delta[0])))+Math.max(1,Math.min(1048576,y+delta[1])));setRef(pos);guard(async()=>{await render();surface.querySelector('.active')?.focus();})();}
     else if(e.key==='Enter'||e.key==='F2'){e.preventDefault();b.ondblclick();}
     else if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();b.click();field.value=e.key;field.dispatchEvent(new Event('input'));field.focus();}
    };
    td.append(b);tr.append(td);
   }table.append(tr);
  }
  const pages=el('div',undefined,'compat-paging');
  for(const [label,dx,dy]of [['이전 열',-12,0],['다음 열',12,0],['이전 행',0,-24],['다음 행',0,24]])button(pages,label,async()=>{const p=address(ref);setRef(address(columnName(Math.max(1,Math.min(16384,p.col+dx)))+Math.max(1,Math.min(1048576,p.row+dy))));await render();});
  surface.replaceChildren(table,pages);cellAddress.value=ref;field.value=cells.get(ref)?.raw||'';
 }
 async function renderSlide(part,ticket){
  const [items,pictures]=await Promise.all([book.shapes(part),book.pictures(part)]);
  if(ticket!==renderTicket)return;
  const stage=el('div',undefined,'compat-slide');stage.setAttribute('aria-label',book.parts[index].name+' 편집 화면');
  for(const pic of pictures){const img=el('img');img.alt='';img.src=URL.createObjectURL(pic.blob);urls.add(img.src);geometry(img,pic);stage.append(img);}
  for(const [i,box] of items.entries()){
   const input=el('textarea');input.value=box.text;input.placeholder=box.label;input.setAttribute('aria-label',box.label);geometry(input,box);
   input.oninput=()=>{const value=input.value;changed();guard(()=>book.setText(part,i,value))();};
   stage.append(input);
  }
  surface.replaceChildren(stage);
 }
 async function render(){
  const ticket=++renderTicket;for(const url of urls)URL.revokeObjectURL(url);urls.clear();
  tabs.replaceChildren();
  for(const [i,part] of book.parts.entries()){
   const b=button(tabs,part.name,async()=>{index=i;setRef(address('A1'));await render();});if(calc)b.dataset.userContent='';b.setAttribute('aria-current',i===index?'true':'false');
  }
  const part=book.parts[index].path,comments=await book.comments(part);if(ticket!==renderTicket)return;
  renderNotes(comments);
  if(calc)await renderSheet(part,comments,ticket);else await renderSlide(part,ticket);
 }
 document.addEventListener('dragover',e=>{if([...e.dataTransfer.types].includes('Files'))e.preventDefault();});
 document.addEventListener('drop',e=>{const f=e.dataTransfer?.files[0];if(f){e.preventDefault();guard(async()=>openBytes(await f.arrayBuffer(),f.name))();}});
 document.addEventListener('keydown',e=>{if(dialog.open||!(e.ctrlKey||e.metaKey))return;if(e.key.toLowerCase()==='s'){e.preventDefault();guard(save)();}if(e.key.toLowerCase()==='o'){e.preventDefault();input.click();}});
 addEventListener('beforeunload',e=>{if(dirty||cellDraft){e.preventDefault();e.returnValue='';}});
 try{
  await libraries();await setBook(await blank(),(calc?'새 통합 문서':'새 프레젠테이션')+'.'+ext,true);
  acceptTransfer(async(bytes,filename)=>{if(programForFile(filename)!==kind)throw Error('문서에 맞는 편집기로 여세요.');await openBytes(bytes,filename);},error);
 }catch(e){error(e);ready=false;}
}
