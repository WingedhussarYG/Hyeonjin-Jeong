// Integration for the pinned rhwp bridge. A document edit is an ordinary history
// command: old handles stay alive until their commands are discarded. Snapshot
// disposal is bound to the handle that created it, never to the active document.
import {installHwpMemoHighlights} from './hwp-memo-highlights.js';
import {HwpxMemos} from './hwpx-memos.js';
export function installMemoEngine({engine,bridge,input,Document,state}){
 installHwpMemoHighlights(engine,bridge,input);
 const references=new Map();
 const retain=doc=>references.set(doc,(references.get(doc)||0)+1);
 const release=doc=>{const n=(references.get(doc)||1)-1;if(n)references.set(doc,n);else{references.delete(doc);if(doc!==bridge.doc&&doc.__wbg_ptr)doc.free()}};
 const history=input.history,execute=history.execute;
 history.execute=function(command,wasm){
  if(!command.lucidDocumentCommand&&!command.lucidOwner&&typeof command.discard==='function'){
   const owner=bridge.doc;retain(owner);command.lucidOwner=owner;
   const dispose=command.discard;let disposed=false;
   const proxy=new Proxy(bridge,{get(target,key,receiver){return key==='doc'?owner:Reflect.get(target,key,receiver)}});
   command.discard=function(){if(disposed)return;disposed=true;try{if(owner.__wbg_ptr)dispose?.call(this,proxy)}finally{release(owner)}};
  }
  try{return execute.call(this,command,wasm)}catch(e){if(!command.retainOnFailure?.())command.discard?.(wasm);throw e}
 };
 const read=()=>{bridge.onBeforeExport?.();const result=bridge.exportHwpxWithReport();if(result.contentLoss.losses.length)throw Error('이 문서는 HWPX 변환 시 손실이 감지되어 메모를 수정할 수 없습니다. 원본을 보존하세요.');return result.bytes};
 const plain=doc=>{const s=doc.getTextFileText();try{return JSON.parse(s)}catch{return s}};
 function selection(){
  if(input.cursor.isInHeaderFooter()||input.cursor.isInFootnote()||input.getSelectedPictureRef?.())throw Error('메모는 본문 또는 표 안의 글자를 선택해 넣어 주세요.');
  const selected=input.getSelection(),p=input.cursor.getPosition();
  return selected||{start:{...p},end:{...p}};
 }
 engine.memoRead=async()=>({bytes:read(),state:await state()});
 engine.memoCapture=async()=>{const range=selection(),bytes=read();return {range,bytes,state:await state()}};
 engine.memoFocus=range=>{input.cursor.moveTo(range.start);input.cursor.setAnchor?.();input.cursor.moveTo(range.end);input.updateCaret();input.focus();};
 engine.memoCommit=async(bytes,expected)=>{
  const now=await state();if(now.documentEpoch!==expected.documentEpoch||now.changeSeq!==expected.changeSeq||now.documentSha256!==expected.documentSha256)throw Error('본문이 바뀌었습니다. 메모 창을 다시 열어 적용하세요.');
  const before=bridge.doc,position={...input.cursor.getPosition()},next=new Document(bytes);
  try{next.convertToEditable();if(plain(before)!==plain(next))throw Error('메모 변경 후 본문이 달라져 적용을 중단했습니다.');
   const expectedNotes=(await HwpxMemos.open(bytes)).publicList(),actualNotes=(await HwpxMemos.open(next.exportHwpx())).publicList(),signature=notes=>JSON.stringify(notes.map(n=>[n.text,n.author,n.anchor]));
   if(signature(expectedNotes)!==signature(actualNotes))throw Error('메모를 읽어들이는 과정에서 내용이 달라져 적용을 중단했습니다.');
   const current=await state();if(current.documentEpoch!==expected.documentEpoch||current.changeSeq!==expected.changeSeq||bridge.doc!==before)throw Error('본문이 바뀌었습니다. 메모 창을 다시 열어 적용하세요.');
   bridge.ensureParagraphStableIdsFor(next);next.setFileName(bridge.fileName)}catch(e){next.free();throw e}
  const swap=doc=>{bridge.releaseCanvasFontResources();bridge.doc=doc;bridge._documentGeneration++;bridge._documentDigest=null;};
  retain(before);retain(next);let disposed=false,executed=false;
  const command={type:'lucidMemo',lucidDocumentCommand:true,execute(){swap(next);executed=true;return {...position}},undo(){swap(before);return {...position}},mergeWith(){return null},snapshotResourceCount(){return 8},discard(){if(disposed)return;disposed=true;release(before);release(next)}};
  try{input.executeOperation({kind:'command',command,meta:{refresh:'full'}});if(!executed)throw Error('이 문서에서는 메모를 편집할 수 없습니다.');}catch(e){if(bridge.doc===next)swap(before);command.discard();throw e}
  return engine.memoRead();
 };
 // Read-only diagnostics for the native regression harness.
 engine.memoDiagnostics=()=>({retainedDocuments:references.size,historyDepth:history.undoStack?.length});
 engine.selection=()=>selection();
 engine.selectRange=range=>{input.cursor.moveTo(range.start);input.cursor.setAnchor?.();input.cursor.moveTo(range.end);input.updateCaret();input.focus()};
}
