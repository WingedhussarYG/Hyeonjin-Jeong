import './host.js';

// Keep the handoff within this editor tab if the full Office engine reloads into the basic editor.
const slot='lucid.studio.pending-document:'+location.pathname;
let pendingId=sessionStorage.getItem(slot);
let delivering=false;
function showError(message) {
  const toast=document.getElementById('toast');
  if(toast){toast.textContent=message;toast.hidden=false;}
}
async function deliver() {
  if(delivering || !pendingId || !window.lucid?.ready)return;
  delivering=true;
  try {
    const item=await window.lucidStudio.library.get(pendingId);
    const bytes=await window.lucidStudio.library.read(pendingId);
    if(!item || !bytes)throw Error('라이브러리에서 문서를 찾을 수 없습니다.');
    await window.lucid.openBytes(bytes,item.file || item.name);
    sessionStorage.removeItem(slot);
    pendingId=null;
  } catch(error) {
    showError(error.message || '문서를 열 수 없습니다. 편집 창에서 문서 열기를 선택하세요.');
    pendingId=null;
    sessionStorage.removeItem(slot);
  } finally {delivering=false;}
}
window.lucidStudio.onDeliver(payload=>{
  if(!payload.libraryIds?.length)return;
  pendingId=payload.libraryIds[0];sessionStorage.setItem(slot,pendingId);
  void deliver();
});
const timer=setInterval(()=>{
  if(!pendingId || window.lucid?.ready){clearInterval(timer);void deliver();}
},200);

