import {OfficeArchive} from '../compatibility.js';
import {rewriteZip} from './zip.js';
const HP='http://www.hancom.co.kr/hwpml/2011/paragraph';
const all=(e,n)=>Array.from(e.getElementsByTagNameNS(HP,n));
const children=(e,n)=>Array.from(e.children).filter(x=>x.namespaceURI===HP&&x.localName===n);
const text=p=>children(p,'run').map(r=>children(r,'t').map(t=>t.textContent).join('')).join('');
const element=(doc,name,attrs={},value)=>{const e=doc.createElementNS(HP,'hp:'+name);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(value!==undefined)e.textContent=value;return e};
function params(field){return Object.fromEntries(Array.from(field.children).filter(e=>e.localName==='parameters').flatMap(p=>Array.from(p.children).map(e=>[e.getAttribute('name'),e.textContent])))}
function param(field,name,value){let p=children(field,'parameters')[0];if(!p){p=element(field.ownerDocument,'parameters',{cnt:0,name:''});field.prepend(p)}let e=Array.from(p.children).find(e=>e.getAttribute('name')===name);if(!e){e=element(field.ownerDocument,['Prop','Number'].includes(name)?'integerParam':'stringParam',{name});p.append(e)}e.textContent=value;p.setAttribute('cnt',p.children.length)}
function content(field){const list=children(field,'subList')[0];return list?children(list,'p').map(text).join('\n'):''}
function setContent(field,value){
 const doc=field.ownerDocument;let list=children(field,'subList')[0];
 if(!list){list=element(doc,'subList',{id:'',textDirection:'HORIZONTAL',lineWrap:'BREAK',vertAlign:'TOP',linkListIDRef:0,linkListNextIDRef:0,textWidth:0,textHeight:0,hasTextRef:0,hasNumRef:0});field.append(list)}
 const template=children(list,'p')[0],paraPr=template?.getAttribute('paraPrIDRef')||'0',charPr=template&&children(template,'run')[0]?.getAttribute('charPrIDRef')||'0';
 list.replaceChildren();for(const line of value.split('\n')){const p=element(doc,'p',{id:0,paraPrIDRef:paraPr,styleIDRef:0,pageBreak:0,columnBreak:0,merged:0}),run=element(doc,'run',{charPrIDRef:charPr});run.append(element(doc,'t',{},line));p.append(run);list.append(p)}
}
function clean(value,max,label){value=String(value??'').replace(/\r\n?/g,'\n');if(!value.trim()||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(value))throw Error(label+'을 확인하세요.');return value}
function samePath(a,b){const omit=p=>JSON.stringify([p.sectionIndex,p.paragraphIndex,p.parentParaIndex??null,p.cellPath??null,p.controlIndex??null,p.cellIndex??null,p.cellParaIndex??null]);return omit(a)===omit(b)}
export class HwpxMemos{
 static async open(bytes){const self=new HwpxMemos();self.archive=new OfficeArchive(bytes);self.sections=[];self.paragraphs=[];self.changed=new Set();
  for(const name of [...self.archive.entries.keys()].filter(n=>/^Contents\/section\d+\.xml$/.test(n)).sort((a,b)=>+a.match(/\d+/)[0]-+b.match(/\d+/)[0])){
   const doc=await self.archive.xml(name),sectionIndex=+name.match(/\d+/)[0];self.sections.push({name,doc,sectionIndex});
   const walk=(p,position)=>{
    self.paragraphs.push({p,position,name});
    // Tables and text boxes are addressed by the engine's structural control order.
    const controls=children(p,'run').flatMap(r=>Array.from(r.children).flatMap(c=>c.localName==='ctrl'?Array.from(c.children).filter(x=>x.localName!=='fieldEnd'):['secPr','tbl','pic','rect','ellipse','line','polygon','curve','connectLine','ole','equation','container','arc'].includes(c.localName)?[c]:[]));
    controls.forEach((c,controlIndex)=>{if(c.localName!=='tbl')return;const cells=children(c,'tr').flatMap(tr=>children(tr,'tc'));cells.forEach((cell,cellIndex)=>{const sub=children(cell,'subList')[0];if(!sub)return;children(sub,'p').forEach((q,cellParaIndex)=>{const path=[...(position.cellPath||[]),{controlIndex,cellIndex,cellParaIndex}];walk(q,{sectionIndex,parentParaIndex:position.parentParaIndex??position.paragraphIndex,paragraphIndex:cellParaIndex,controlIndex:path[0].controlIndex,cellIndex:cellIndex,cellParaIndex:cellParaIndex,cellPath:path})})})});
   };children(doc.documentElement,'p').forEach((p,paragraphIndex)=>walk(p,{sectionIndex,paragraphIndex}));
  }return self;
 }
 locate(position){return this.paragraphs.find(r=>r.position.sectionIndex===position.sectionIndex&&(position.cellIndex===undefined&&!position.cellPath?.length?r.position.paragraphIndex===position.paragraphIndex&&r.position.cellIndex===undefined:r.position.parentParaIndex===(position.parentParaIndex??position.paragraphIndex)&&JSON.stringify(r.position.cellPath)===JSON.stringify(position.cellPath||[{controlIndex:position.controlIndex,cellIndex:position.cellIndex,cellParaIndex:position.cellParaIndex}])))}
 list(){const notes=[];for(const section of this.sections){for(const field of all(section.doc,'fieldBegin').filter(e=>e.getAttribute('type')==='MEMO')){
   const id=field.getAttribute('id'),p=field.closest('p')||field.parentElement?.parentElement?.parentElement;
   const record=this.paragraphs.find(r=>r.p===p);if(!record)continue;
   const markers=[];let offset=0;for(const r of children(p,'run'))for(const node of r.children){if(node.localName==='t')offset+=[...node.textContent].length;else if(node.localName==='ctrl')for(const m of node.children)markers.push({node:m,offset});}
   const start=markers.find(m=>m.node===field)?.offset||0;
   // HWP allows a field to finish in a later paragraph.
   let endRecord=record,endOffset=start,endNode;
   for(const r of this.paragraphs.filter(r=>r.position.sectionIndex===section.sectionIndex)){let n=0;for(const run of children(r.p,'run'))for(const c of run.children){if(c.localName==='t')n+=[...c.textContent].length;else if(c.localName==='ctrl')for(const x of c.children)if(x.localName==='fieldEnd'&&x.getAttribute('beginIDRef')===id){endRecord=r;endOffset=n;endNode=x}}}
   const values=params(field),body=text(p),anchor=endRecord===record?[...body].slice(start,endOffset).join(''):([...body].slice(start).join('')+' … '+[...text(endRecord.p)].slice(0,endOffset).join(''));
   notes.push({id:section.sectionIndex+':'+id,text:content(field),author:values.Author||'',date:values.CreateDateTime||'',anchor,range:{start:{...record.position,charOffset:start},end:{...endRecord.position,charOffset:endOffset}},field,endNode,name:record.name});
  }}return notes;
 }
 describeRange(range){const start=this.locate(range.start),end=this.locate(range.end);if(!start||!end)return '현재 커서 위치';const a=range.start.charOffset,b=range.end.charOffset;if(start!==end)return [...text(start.p)].slice(a).join('')+' … '+[...text(end.p)].slice(0,b).join('');const chars=[...text(start.p)];let left=a,right=b;if(a===b){while(left>0&&!/\s/.test(chars[left-1]))left--;while(right<chars.length&&!/\s/.test(chars[right]))right++}return chars.slice(left,right).join('')||'현재 커서 위치'}
 relink(id,range){const note=this.list().find(n=>n.id===id);if(!note)throw Error('메모를 찾지 못했습니다.');this.remove([id]);const next=this.add(range,{text:note.text,author:note.author});const added=this.list().find(n=>n.id===next);if(note.date)param(added.field,'CreateDateTime',note.date);return next}
 publicList(){return this.list().map(({field,endNode,name,...item})=>item)}
 boundary(p,offset){
  let n=0;for(const run of children(p,'run'))for(const node of Array.from(run.children)){
   if(node.localName!=='t')continue;const chars=[...node.textContent],end=n+chars.length;
   if(offset>=n&&offset<=end){
    // Only split plain text. Tab/ruby/inline-object subtrees need their own editor.
    if(node.children.length)throw Error('탭·덧말·개체가 섞인 범위는 일반 글자만 선택해 메모를 넣어 주세요.');
    const right=run.cloneNode(false),rightText=node.cloneNode(false);rightText.textContent=chars.slice(offset-n).join('');node.textContent=chars.slice(0,offset-n).join('');right.append(rightText);
    while(node.nextSibling)right.append(node.nextSibling);run.after(right);return right;
   }n=end;
  }if(offset===0&&n===0){const run=element(p.ownerDocument,'run',{charPrIDRef:0});run.append(element(p.ownerDocument,'t',{},''));p.insertBefore(run,children(p,'linesegarray')[0]||null);return run;}
  if(offset===n)return null;throw Error('선택한 글자의 위치를 찾지 못했습니다.');
 }
 add(range,{text:body,author}){
  body=clean(body,10000,'메모 내용');author=clean(author||'작성자',100,'작성자');
  const start=this.locate(range.start),end=this.locate(range.end);if(!start||!end)throw Error('현재 선택 위치에는 메모를 넣을 수 없습니다.');
  if(range.start.sectionIndex!==range.end.sectionIndex)throw Error('하나의 구역 안에서 메모 범위를 선택하세요.');
  if((range.start.cellIndex!==undefined||range.end.cellIndex!==undefined)&&!samePath(range.start,range.end))throw Error('표에서는 한 문단 안의 글자를 선택하세요.');
  // A caret targets the surrounding word, as in Hancom. Empty paragraphs support point notes.
  range=structuredClone(range);const chars=[...text(start.p)];if(start===end&&range.start.charOffset===range.end.charOffset){let a=range.start.charOffset,b=a;while(a>0&&!/\s/.test(chars[a-1]))a--;while(b<chars.length&&!/\s/.test(chars[b]))b++;range.start.charOffset=a;range.end.charOffset=b;}
  const doc=start.p.ownerDocument,ids=new Set(this.sections.flatMap(s=>all(s.doc,'fieldBegin').map(e=>e.getAttribute('id'))));let id;do{id=String(crypto.getRandomValues(new Uint32Array(1))[0]||1)}while(ids.has(id));
  const number=this.list().length+1,field=element(doc,'fieldBegin',{id,type:'MEMO',name:'',editable:1,dirty:0,fieldid:id});
  const now=new Date(),pad=n=>String(n).padStart(2,'0'),created=now.getFullYear()+'-'+pad(now.getMonth()+1)+'-'+pad(now.getDate())+' '+pad(now.getHours())+':'+pad(now.getMinutes())+':'+pad(now.getSeconds());
  for(const [key,value] of Object.entries({Prop:'0',Command:'',ID:'memo'+id,Number:String(number),Author:author,CreateDateTime:created,MemoShapeIDRef:'65535'}))param(field,key,value);
  setContent(field,body);
  const endBoundary=this.boundary(end.p,range.end.charOffset),endRun=element(doc,'run',{charPrIDRef:0}),endCtrl=element(doc,'ctrl');endCtrl.append(element(doc,'fieldEnd',{beginIDRef:id,fieldid:id}));endRun.append(endCtrl);end.p.insertBefore(endRun,endBoundary);
  const startBoundary=this.boundary(start.p,range.start.charOffset),run=element(doc,'run',{charPrIDRef:0}),ctrl=element(doc,'ctrl');ctrl.append(field);run.append(ctrl);start.p.insertBefore(run,startBoundary);
  this.changed.add(start.name);this.changed.add(end.name);return range.start.sectionIndex+':'+id;
 }
 edit(id,values){const note=this.list().find(n=>n.id===id);if(!note)throw Error('메모가 더 이상 존재하지 않습니다.');setContent(note.field,clean(values.text,10000,'메모 내용'));param(note.field,'Author',clean(values.author||'작성자',100,'작성자'));this.changed.add(note.name)}
 remove(ids){const selected=new Set(ids);for(const note of this.list())if(selected.has(note.id)){for(const node of [note.field,note.endNode])if(node){const ctrl=node.parentElement,run=ctrl.parentElement;node.remove();if(!ctrl.children.length)ctrl.remove();if(!run.children.length)run.remove()}this.changed.add(note.name)}}
 async bytes(){const replacement=new Map(this.sections.filter(s=>this.changed.has(s.name)).map(s=>[s.name,new XMLSerializer().serializeToString(s.doc)]));return rewriteZip(this.archive,replacement)}
}
