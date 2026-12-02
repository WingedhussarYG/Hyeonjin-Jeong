// Uses the renderer's own text geometry, including nested table cells.
export function installHwpMemoHighlights(engine,bridge,input){
 let layer;
 engine.memoHighlights=(notes,activeId)=>{
  const content=input.container.querySelector('#scroll-content');if(!content)return;const doc=content.ownerDocument;if(!doc.getElementById('lucid-memo-print-style')){const style=doc.createElement('style');style.id='lucid-memo-print-style';style.textContent='@media print{#lucid-memo-highlights{display:none!important}}';doc.head.append(style)}
  if(!layer?.isConnected){layer=content.ownerDocument.createElement('div');layer.id='lucid-memo-highlights';layer.setAttribute('aria-hidden','true');layer.style.cssText='position:absolute;inset:0;pointer-events:none;z-index:4;';content.append(layer)}layer.replaceChildren();
  const zoom=input.viewportManager.getZoom();
  for(const [index,note] of notes.entries()){if(!note.range)continue;const {start:s,end:e}=note.range;let rects=[];
   try{if(s.cellIndex!==undefined){const path=s.cellPath||[{controlIndex:s.controlIndex,cellIndex:s.cellIndex,cellParaIndex:s.cellParaIndex||0}];rects=bridge.getSelectionRectsInCellByPath(s.sectionIndex,s.parentParaIndex??s.paragraphIndex,JSON.stringify(path),s.cellParaIndex||0,s.charOffset,e.cellParaIndex||0,e.charOffset);if(!rects.length)rects=[bridge.getCursorRectByPath(s.sectionIndex,s.parentParaIndex??s.paragraphIndex,JSON.stringify(path),s.charOffset)]}
    else{rects=bridge.getSelectionRects(s.sectionIndex,s.paragraphIndex,s.charOffset,e.paragraphIndex,e.charOffset);if(!rects.length)rects=[bridge.getCursorRect(s.sectionIndex,s.paragraphIndex,s.charOffset)]}
   }catch{continue}
   for(const [i,r] of rects.entries()){if(!r||!Number.isFinite(r.x)||!Number.isFinite(r.y))continue;const active=note.id===activeId,mark=content.ownerDocument.createElement('div');mark.dataset.memoId=note.id;mark.style.cssText=`position:absolute;box-sizing:border-box;left:${input.virtualScroll.getPageLeftResolved(r.pageIndex,content.clientWidth)+r.x*zoom}px;top:${input.virtualScroll.getPageOffset(r.pageIndex)+r.y*zoom}px;width:${Math.max(3,r.width*zoom||0)}px;height:${Math.max(8,r.height*zoom||0)}px;background:${active?'#ffb62950':'#ffd74a38'};border:${active?2:1}px solid ${active?'#a94800':'#b87b00'};`;
    if(!i){const label=content.ownerDocument.createElement('span');label.textContent=index+1;label.style.cssText='position:absolute;left:-1px;top:-13px;font:700 10px/12px sans-serif;color:#713d00;background:#fff4ba;padding:0 2px;border-radius:2px;';mark.append(label)}layer.append(mark);
   }
  }
 };
}
