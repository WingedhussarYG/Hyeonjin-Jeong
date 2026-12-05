// Pure display layer: no saved formatting, annotations, or document objects.
export class MemoHighlights{
 constructor(review){this.review=review;this.enabled=true;this.serial=0;this.timer=null;this.lastHwp='';
  for(const name of ['lucid-office-view','lucid-office-selection'])window.addEventListener(name,()=>this.schedule());
  window.addEventListener('resize',()=>this.schedule());
  this.observer=new ResizeObserver(()=>this.schedule());this.observer.observe(document.getElementById('document-stage'));
  // HWP page layout and zoom have no host event; this only checks cheap state.
  setInterval(()=>{if(this.review.w.mode==='hwp'&&this.review.notes.length&&this.enabled){const e=this.review.host.engine,i=e?._input(),content=i?.container.querySelector('#scroll-content');if(!content)return;const key=[i.viewportManager.getZoom(),content.clientWidth,content.scrollHeight].join(':');if(key!==this.lastHwp){this.lastHwp=key;this.schedule()}}},400);
 }
 clear(){this.serial++;clearTimeout(this.timer);this.layer?.remove();this.layer=null;this.review.host.engine?.memoHighlights?.([],null);}
 schedule(){clearTimeout(this.timer);this.timer=setTimeout(()=>this.update().catch(()=>{}),110)}
 async update(){const r=this.review,seq=++this.serial;
  if(!this.enabled||!r.supported||!r.notes.length){this.clear();return}
  if(r.w.mode==='hwp'){this.layer?.remove();this.layer=null;r.host.engine.memoHighlights(r.notes,r.activeId);return}
  r.host.engine?.memoHighlights?.([],null);
  const office=r.w.office;if(!office)return;const result=await office.action('memo-overlay');if(seq!==this.serial||r.w.mode!=='office'||!this.enabled)return;
  const doc=r.w.officeFrame?.contentDocument||document,canvas=doc.getElementById('qtcanvas');if(!canvas)return;
  if(!doc.getElementById('lucid-memo-print-style')){const style=doc.createElement('style');style.id='lucid-memo-print-style';style.textContent='@media print{#lucid-memo-highlights{display:none!important}}';doc.head.append(style)}
  const parent=canvas.parentElement,box=canvas.getBoundingClientRect(),origin=parent.getBoundingClientRect();if(!box.width||!box.height)return;
  if(!this.layer||this.layer.ownerDocument!==doc||!this.layer.isConnected){this.layer?.remove();this.layer=doc.createElementNS('http://www.w3.org/2000/svg','svg');this.layer.id='lucid-memo-highlights';this.layer.setAttribute('aria-hidden','true');this.layer.style.cssText='position:absolute;pointer-events:none;z-index:8;overflow:hidden;';parent.append(this.layer)}
  const svg=this.layer;Object.assign(svg.style,{left:box.left-origin.left+parent.scrollLeft+'px',top:box.top-origin.top+parent.scrollTop+'px',width:box.width+'px',height:box.height+'px'});svg.setAttribute('viewBox',`0 0 ${result.width} ${result.height}`);svg.replaceChildren();
  for(const item of result.items){const number=r.notes.findIndex(n=>n.id===item.id)+1;if(!number)continue;const active=item.id===r.activeId;
   for(const [index,rect] of item.rects.entries()){const mark=doc.createElementNS(svg.namespaceURI,'rect');for(const [name,value] of Object.entries({x:rect.x,y:rect.y,width:rect.w,height:rect.h,fill:active?'#ffb629':'#ffd74a','fill-opacity':item.outline ? .08 : active ? .3 : .2,stroke:active?'#a94800':'#b87b00','stroke-width':active?2:1,'vector-effect':'non-scaling-stroke'}))mark.setAttribute(name,value);mark.dataset.memoId=item.id;svg.append(mark);
    if(index===0){const label=doc.createElementNS(svg.namespaceURI,'text');label.setAttribute('x',rect.x+rect.w-3);label.setAttribute('y',Math.max(10,rect.y+9));label.setAttribute('font-size','9');label.setAttribute('text-anchor','end');label.setAttribute('font-family','sans-serif');label.setAttribute('font-weight','bold');label.setAttribute('fill','#713d00');label.setAttribute('paint-order','stroke');label.setAttribute('stroke','#fff4ba');label.setAttribute('stroke-width','3');label.textContent=number;svg.append(label)}
   }
  }
 }
}
