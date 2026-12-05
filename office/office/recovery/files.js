import {OfficeArchive} from '../../compatibility.js';

const relNs='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const ctNs='http://schemas.openxmlformats.org/package/2006/content-types';
const relPackage='http://schemas.openxmlformats.org/package/2006/relationships';
const spreadsheet='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const presentation='http://schemas.openxmlformats.org/presentationml/2006/main';
const drawing='http://schemas.openxmlformats.org/drawingml/2006/main';
export const nodes=(root,tag)=>Array.from(root.getElementsByTagNameNS('*',tag));
const direct=(root,tag)=>Array.from(root.children).filter(child=>child.localName===tag);
const parse=text=>{
 if(/<!ENTITY|<!DOCTYPE/i.test(text))throw Error('외부 선언이 있는 문서는 지원하지 않습니다.');
 const doc=new DOMParser().parseFromString(text,'application/xml');
 if(nodes(doc,'parsererror').length)throw Error('문서의 XML이 손상되었습니다.');
 return doc;
};
const serialize=doc=>new XMLSerializer().serializeToString(doc);
const relPath=part=>part.replace(/([^/]+)$/,'_rels/$1.rels');
const resolvePart=(part,target)=>{
 if(!target||/^[a-z][\w+.-]*:|^\/\//i.test(target))return null;
 const full=new URL(target,'https://office.invalid/'+part);
 return full.origin==='https://office.invalid'?decodeURIComponent(full.pathname.slice(1)):null;
};
const child=(parent,ns,tag,attrs={})=>{
 const node=parent.ownerDocument.createElementNS(ns,tag);
 for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
 parent.append(node);
 return node;
};
export function columnName(index){
 let code='';
 while(index>0){index--;code=String.fromCharCode(65+index%26)+code;index=Math.floor(index/26);}
 return code;
}
export function address(value){
 const match=/^\$?([A-Z]{1,3})\$?([1-9]\d{0,6})$/i.exec(value);
 if(!match)return null;
 let col=0;
 for(const c of match[1].toUpperCase())col=col*26+c.charCodeAt(0)-64;
 const row=Number(match[2]);
 return col<=16384&&row<=1048576?{col,row,name:columnName(col)+row}:null;
}
export function delimited(text,delimiter){
 const rows=[],line=[];let field='',quoted=false,fields=0;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted&&c==='"'&&text[i+1]==='"'){field+='"';i++;continue;}
  if(c==='"'&&(quoted||!field)){quoted=!quoted;continue;}
  if(!quoted&&(c===delimiter||c==='\r'||c==='\n')){
   line.push(field);field='';if(++fields>200000)throw Error('표가 기본 편집기 한도인 20만 셀을 넘습니다.');
   if(c!==delimiter){rows.push(line.splice(0));if(c==='\r'&&text[i+1]==='\n')i++;}
  }else field+=c;
 }
 if(quoted)throw Error('따옴표가 닫히지 않은 표입니다.');
 if(field||line.length)rows.push([...line,field]);
 return rows;
}

export class OfficeFile{
 constructor(zip,kind){
  this.zip=zip;this.kind=kind;this.docs=new Map();this.dirtyParts=new Set();
  this.parts=[];this.shared=[];this.textCache=new Map();this.notes=new Map();
  this.root=kind==='calc'?'xl/workbook.xml':'ppt/presentation.xml';
 }
 static async load(bytes,kind){
  if(bytes.byteLength>96*1048576)throw Error('기본 편집기는 96MB 이하 파일을 열 수 있습니다.');
  const header=new OfficeArchive(bytes);
  let total=0;
  for(const e of header.entries.values()){
   total+=e.size;
   if(e.flags&1||total>256*1048576)throw Error('암호화되었거나 내부 크기가 256MB를 넘는 문서입니다.');
  }
  if([...header.entries.keys()].some(p=>p.startsWith('_xmlsignatures/')))throw Error('전자서명 문서는 전체 엔진으로 여세요.');
  const zip=await window.JSZip.loadAsync(bytes);
  const file=new OfficeFile(zip,kind);
  await file.refreshParts();
  if(kind==='calc'&&zip.file('xl/sharedStrings.xml')){
   const shared=await file.xml('xl/sharedStrings.xml');
   file.shared=nodes(shared,'si').map(item=>nodes(item,'t').map(x=>x.textContent).join(''));
  }
  if(!file.parts.length)throw Error('문서에 편집할 시트 또는 슬라이드가 없습니다.');
  return file;
 }
 static async blank(kind){
  const ext=kind==='calc'?'xlsx':'pptx';
  const response=await fetch(new URL('blank.'+ext,import.meta.url));
  if(!response.ok)throw Error('기본 문서 양식을 읽지 못했습니다.');
  return this.load(await response.arrayBuffer(),kind);
 }
 async xml(path){
  if(!this.docs.has(path)){
   const entry=this.zip.file(path);
   if(!entry||entry._data?.uncompressedSize>16*1048576)throw Error('문서 구성 요소를 읽을 수 없습니다.');
   this.docs.set(path,parse(await entry.async('string')));
  }
  return this.docs.get(path);
 }
 async relations(part){
  const path=relPath(part);
  if(!this.zip.file(path)&&!this.docs.has(path))return [];
  return nodes(await this.xml(path),'Relationship').filter(el=>el.getAttribute('TargetMode')!=='External').map(el=>({
   id:el.getAttribute('Id'),type:el.getAttribute('Type').split('/').pop(),path:resolvePart(part,el.getAttribute('Target'))
  }));
 }
 async refreshParts(){
  const doc=await this.xml(this.root),rels=await this.relations(this.root);
  const tag=this.kind==='calc'?'sheet':'sldId';
  this.parts=nodes(doc,tag).map((item,index)=>{
   const relation=rels.find(r=>r.id===item.getAttributeNS(relNs,'id'));
   if(!relation?.path)throw Error('문서 내부의 연결을 찾지 못했습니다.');
   return {path:relation.path,name:this.kind==='calc'?item.getAttribute('name'):(index+1)+'번 슬라이드'};
  });
 }
 async cells(part){
  if(this.textCache.has(part))return this.textCache.get(part);
  const doc=await this.xml(part),map=new Map();
  for(const c of nodes(doc,'c')){
   const addr=address(c.getAttribute('r'));
   if(!addr)continue;
   const type=c.getAttribute('t'),v=direct(c,'v')[0]?.textContent??'';
   let shown=v;
   if(type==='s')shown=this.shared[Number(v)]??'';
   if(type==='inlineStr')shown=nodes(c,'t').map(t=>t.textContent).join('');
   if(type==='b')shown=v==='1'?'TRUE':'FALSE';
   const formula=direct(c,'f')[0];
   map.set(addr.name,{node:c,formula:!!formula,raw:formula?'='+formula.textContent:shown,shown});
  }
  this.textCache.set(part,map);
  return map;
 }
 async importTable(rows){
  const part=this.parts[0].path,doc=await this.xml(part),data=nodes(doc,'sheetData')[0];
  const fragment=doc.createDocumentFragment();let columns=1;
  for(const [r,source] of rows.entries()){
   if(r>=1048576||source.length>16384)throw Error('표의 행이나 열 수가 XLSX 형식의 한도를 넘습니다.');
   columns=Math.max(columns,source.length);
   const row=child(fragment,spreadsheet,'row',{r:r+1});
   for(const [c,value] of source.entries()){
    if(!value)continue;
    if(value.length>32767)throw Error('한 셀의 최대 길이는 32,767자입니다.');
    const entry=child(row,spreadsheet,'c',{r:columnName(c+1)+(r+1)});
    if(/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value))child(entry,spreadsheet,'v').textContent=value;
    else{entry.setAttribute('t','inlineStr');const t=child(child(entry,spreadsheet,'is'),spreadsheet,'t');t.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');t.textContent=value;}
   }
  }
  data.replaceChildren(fragment);nodes(doc,'dimension')[0]?.setAttribute('ref','A1:'+columnName(columns)+Math.max(1,rows.length));
  this.textCache.delete(part);this.dirtyParts.add(part);
 }
 async setCell(part,ref,value,literal=false){
  const pos=address(ref);
  if(!pos||value.length>32767)throw Error('유효한 셀 주소와 32,767자 이내의 값을 입력하세요.');
  const map=await this.cells(part),doc=await this.xml(part),sheetData=nodes(doc,'sheetData')[0];
  let cell=map.get(pos.name)?.node;
  if(!cell){
   let row=direct(sheetData,'row').find(el=>+el.getAttribute('r')===pos.row);
   if(!row){const next=direct(sheetData,'row').find(el=>+el.getAttribute('r')>pos.row);row=child(sheetData,spreadsheet,'row',{r:pos.row});if(next)sheetData.insertBefore(row,next);}
   const next=direct(row,'c').find(el=>address(el.getAttribute('r'))?.col>pos.col);
   cell=child(row,spreadsheet,'c',{r:pos.name});if(next)row.insertBefore(cell,next);
  }
  const f=direct(cell,'f')[0];
  if(f&&['shared','array','dataTable'].includes(f.getAttribute('t')))throw Error('공유·배열 수식은 전체 엔진에서 수정하세요.');
  for(const el of Array.from(cell.children))if(['v','f','is'].includes(el.localName))el.remove();
  cell.removeAttribute('t');
  const number=/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value);
  if(!literal&&value.startsWith('='))child(cell,spreadsheet,'f').textContent=value.slice(1);
  else if(!literal&&number)child(cell,spreadsheet,'v').textContent=value;
  else if(value){cell.setAttribute('t','inlineStr');const text=child(child(cell,spreadsheet,'is'),spreadsheet,'t');text.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');text.textContent=value;}
  const isFormula=!literal&&value.startsWith('=');
  map.set(pos.name,{node:cell,formula:isFormula,raw:value,shown:isFormula?'':value});
  const dimension=nodes(doc,'dimension')[0];
  if(dimension){
   const old=dimension.getAttribute('ref').split(':').map(address);
   const xs=[pos,...old.filter(Boolean)];
   dimension.setAttribute('ref',columnName(Math.min(...xs.map(a=>a.col)))+Math.min(...xs.map(a=>a.row))+':'+columnName(Math.max(...xs.map(a=>a.col)))+Math.max(...xs.map(a=>a.row)));
  }
  this.dirtyParts.add(part);
  const wb=await this.xml(this.root);
  const calc=nodes(wb,'calcPr')[0]||child(wb.documentElement,spreadsheet,'calcPr');
  calc.setAttribute('fullCalcOnLoad','1');calc.setAttribute('forceFullCalc','1');
  this.dirtyParts.add(this.root);
 }
 async shapes(part){
  const doc=await this.xml(part),root=await this.xml(this.root),size=nodes(root,'sldSz')[0];
  const width=Number(size?.getAttribute('cx'))||12192000,height=Number(size?.getAttribute('cy'))||6858000;
  return nodes(doc,'sp').filter(shape=>direct(shape,'txBody').length).map((shape,index)=>{
   const body=direct(shape,'txBody')[0],paras=direct(body,'p'),xf=nodes(direct(shape,'spPr')[0]||shape,'xfrm')[0],off=xf&&direct(xf,'off')[0],ext=xf&&direct(xf,'ext')[0];
   return {body,paras,label:nodes(shape,'cNvPr')[0]?.getAttribute('name')||'텍스트 '+(index+1),text:paras.map(p=>nodes(p,'t').map(t=>t.textContent).join('')).join('\n'),
    x:off?Number(off.getAttribute('x'))/width:.06,y:off?Number(off.getAttribute('y'))/height:.09+index*.25,
    w:ext?Number(ext.getAttribute('cx'))/width:.88,h:ext?Number(ext.getAttribute('cy'))/height:.22};
  });
 }
 async addTextBox(part){
  const doc=await this.xml(part),tree=nodes(doc,'spTree')[0],existing=await this.shapes(part);
  const id=nodes(tree,'cNvPr').reduce((n,x)=>Math.max(n,+x.getAttribute('id')||0),0)+1;
  const shape=child(tree,presentation,'p:sp'),nv=child(shape,presentation,'p:nvSpPr');
  child(nv,presentation,'p:cNvPr',{id,name:'텍스트 '+id});child(nv,presentation,'p:cNvSpPr',{txBox:1});child(nv,presentation,'p:nvPr');
  const sp=child(shape,presentation,'p:spPr'),xf=child(sp,drawing,'a:xfrm');
  child(xf,drawing,'a:off',{x:750000,y:550000+Math.min(existing.length,6)*720000});child(xf,drawing,'a:ext',{cx:7800000,cy:1000000});
  child(child(sp,drawing,'a:prstGeom',{prst:'rect'}),drawing,'a:avLst');child(sp,drawing,'a:noFill');
  const body=child(shape,presentation,'p:txBody');child(body,drawing,'a:bodyPr');child(body,drawing,'a:lstStyle');child(body,drawing,'a:p');
  this.dirtyParts.add(part);
 }
 async pictures(part){
  const doc=await this.xml(part),root=await this.xml(this.root),size=nodes(root,'sldSz')[0],rels=await this.relations(part);
  const width=Number(size?.getAttribute('cx'))||12192000,height=Number(size?.getAttribute('cy'))||6858000;
  const pictures=[];
  for(const pic of nodes(doc,'pic').slice(0,75)){
   const blip=nodes(pic,'blip')[0],ref=blip?.getAttributeNS(relNs,'embed'),link=rels.find(r=>r.id===ref),src=link?.path;
   const m=src&&/\.(png|jpe?g|webp|gif)$/i.exec(src),xf=nodes(pic,'xfrm')[0];
   const off=xf&&direct(xf,'off')[0],ext=xf&&direct(xf,'ext')[0];
   if(!m||!off||!ext)continue;
   const object=this.zip.file(src);if(!object||object._data?.uncompressedSize>12*1048576)continue;
   const bytes=await object.async('uint8array'),mime='image/'+(m[1].toLowerCase().replace('jpg','jpeg'));
   pictures.push({blob:new Blob([bytes],{type:mime}),x:+off.getAttribute('x')/width,y:+off.getAttribute('y')/height,w:+ext.getAttribute('cx')/width,h:+ext.getAttribute('cy')/height});
  }
  return pictures;
 }
 async setText(part,index,text){
  const box=(await this.shapes(part))[index];
  if(!box||text.length>50000)throw Error('텍스트 길이나 개체를 확인하세요.');
  const lines=text.split('\n'),old=box.paras.map(p=>nodes(p,'t').map(t=>t.textContent).join(''));
  lines.forEach((line,i)=>{
   if(old[i]===line)return;
   const para=box.paras[i]||child(box.body,drawing,'a:p');
   const leaves=nodes(para,'t');
   if(!leaves.length){child(child(para,drawing,'a:r'),drawing,'a:t').textContent=line;return;}
   // Preserve run properties and links around edits in the same paragraph.
   let prefix=0,suffix=0,before=old[i]||'';
   while(prefix<before.length&&prefix<line.length&&before[prefix]===line[prefix])prefix++;
   while(suffix<before.length-prefix&&suffix<line.length-prefix&&before[before.length-1-suffix]===line[line.length-1-suffix])suffix++;
   let offset=0,inserted=false;const cut=before.length-suffix;
   for(const leaf of leaves){const val=leaf.textContent,start=offset,end=start+val.length;offset=end;
    const keepLeft=start<prefix?val.slice(0,Math.min(val.length,prefix-start)):'';
    const keepRight=end>cut?val.slice(Math.max(0,cut-start)):'';
    const add=!inserted&&end>=prefix;if(add)inserted=true;
    leaf.textContent=keepLeft+(add?line.slice(prefix,line.length-suffix):'')+keepRight;
   }
  });
  for(const extra of box.paras.slice(lines.length))extra.remove();
  this.dirtyParts.add(part);
 }
 async comments(part){
  if(this.notes.has(part))return this.notes.get(part);
  const result=[],rels=await this.relations(part);
  for(const rel of rels.filter(r=>r.type==='comments' || /threadedComment/i.test(r.type))){
   const doc=await this.xml(rel.path);
   for(const c of [...nodes(doc,'comment'),...nodes(doc,'cm'),...nodes(doc,'threadedComment')]){
    const t=nodes(c,'t');
    result.push({ref:c.getAttribute('ref')||'',text:t.length?t.map(v=>v.textContent).join(''):nodes(c,'text')[0]?.textContent||''});
   }
  }
  this.notes.set(part,result);return result;
 }
 async addPart(name){
  const calc=this.kind==='calc',dir=calc?'xl/worksheets/':'ppt/slides/',stem=calc?'sheet':'slide';
  if(calc&&(!name.trim()||name.length>31||/[\\/:?*\[\]]/.test(name)||this.parts.some(p=>p.name.toLowerCase()===name.toLowerCase())))throw Error('중복되지 않는 유효한 시트 이름을 입력하세요.');
  let number=1;while(this.zip.file(dir+stem+number+'.xml')||this.docs.has(dir+stem+number+'.xml'))number++;
  const filename=dir+stem+number+'.xml',root=await this.xml(this.root),rp=relPath(this.root),rels=await this.xml(rp),ct=await this.xml('[Content_Types].xml');
  let n=1;const ids=new Set(nodes(rels,'Relationship').map(r=>r.getAttribute('Id')));while(ids.has('rId'+n))n++;
  const id='rId'+n,type=calc?'worksheet':'slide',target=filename.slice(this.root.lastIndexOf('/')+1);
  if(calc)this.docs.set(filename,parse('<worksheet xmlns="'+spreadsheet+'"><sheetData/></worksheet>'));
  else{
   const blank=await OfficeFile.blank('impress');
   this.docs.set(filename,await blank.xml(blank.parts[0].path));
   const layout=(await this.relations(this.parts[0].path)).find(r=>r.type==='slideLayout');
   if(!layout?.path)throw Error('슬라이드 레이아웃을 찾을 수 없습니다.');
   const linkDoc=parse('<Relationships xmlns="'+relPackage+'"/>');
   child(linkDoc.documentElement,relPackage,'Relationship',{Id:'rId1',Type:relNs+'/slideLayout',Target:'/'+layout.path});
   this.docs.set(relPath(filename),linkDoc);this.dirtyParts.add(relPath(filename));
  }
  child(rels.documentElement,relPackage,'Relationship',{Id:id,Type:relNs+'/'+type,Target:target});
  const holder=nodes(root,calc?'sheets':'sldIdLst')[0],tag=calc?'sheet':'sldId',attribute=calc?'sheetId':'id';
  const largest=direct(holder,tag).reduce((m,e)=>Math.max(m,Number(e.getAttribute(attribute))||0),calc?0:255);
  const element=child(holder,calc?spreadsheet:presentation,calc?'sheet':'p:sldId',{[attribute]:largest+1,...(calc?{name}: {})});
  element.setAttributeNS(relNs,'r:id',id);
  child(ct.documentElement,ctNs,'Override',{PartName:'/'+filename,ContentType:'application/vnd.openxmlformats-officedocument.'+(calc?'spreadsheetml.worksheet':'presentationml.slide')+'+xml'});
  [filename,this.root,rp,'[Content_Types].xml'].forEach(p=>this.dirtyParts.add(p));
  await this.refreshParts();return this.parts.length-1;
 }
 async save(){
  for(const part of this.dirtyParts)this.zip.file(part,serialize(this.docs.get(part)));
  return this.zip.generateAsync({type:'uint8array',compression:'DEFLATE',compressionOptions:{level:4}});
 }
}
