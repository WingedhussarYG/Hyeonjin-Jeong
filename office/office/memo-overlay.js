'use strict';
// View coordinates only. Never apply a character/cell background or add shapes.
globalThis.LucidMemoOverlay=function(api){
 const get=(o,p,f=null)=>{try{return o.getPropertyValue(p)}catch{return f}};
 const rect=r=>({x:r.X,y:r.Y,w:r.Width,h:r.Height});
 function leaves(c){const out=[];let visited=0;function walk(win,x=0,y=0,depth=0,parent='root'){if(depth>9||++visited>180||!win.isVisible())return;const r=win.getPosSize(),here={x:x+r.X,y:y+r.Y,w:r.Width,h:r.Height,parent,originX:x,originY:y},children=(typeof win.getWindows==='function'?win.getWindows():[]).filter(w=>w.isVisible());if(r.Width>0&&r.Height>0&&children.reduce((a,w)=>{const s=w.getPosSize();return a+s.Width*s.Height},0)<r.Width*r.Height*.5)out.push(here);for(const [i,w] of children.entries())walk(w,here.x,here.y,depth+1,parent+'.'+i)}walk(c.getFrame().getComponentWindow());return out}
 const largest=c=>leaves(c).sort((a,b)=>b.w*b.h-a.w*a.h)[0];
 function clipped(r,clip){const x=Math.max(r.x,clip.x),y=Math.max(r.y,clip.y),right=Math.min(r.x+r.w,clip.x+clip.w),bottom=Math.min(r.y+r.h,clip.y+clip.h);return right>x&&bottom>y?{x,y,w:right-x,h:bottom-y}:null}
 let writerCache,restoreConfigured=false;
 function allowViewRestore(){if(restoreConfigured)return;const provider=api.context.getServiceManager().createInstanceWithContext('com.sun.star.configuration.ConfigurationProvider',api.context),settings=provider.createInstanceWithArguments('com.sun.star.configuration.ConfigurationUpdateAccess',[api.prop('nodepath','/org.openoffice.Office.Common/Load')]);settings.setPropertyValue('ViewPositionForAnyUser',true);settings.commitChanges();restoreConfigured=true;}
 function writer(c,notes){
  const viewData=()=>String(c.getViewData()).split(';').map(Number),data=viewData(),viewport=largest(c);if(!viewport||data.length<7)return [];
  const key=JSON.stringify([api.state(),data[2],data[7],viewport.w,notes.map(n=>n.id)]);
  if(writerCache?.key!==key){
   if(!api.model().getURL()&&(data[1]<data[4]||data[1]>data[6]))return [];
   allowViewRestore();const model=api.model(),view=c.getViewCursor(),selection=c.getSelection(),saved=String(c.getViewData()),items=[];
   // Consult native layout, restoring the selection and saved view in finally.
   // Cache layout coordinates so ordinary scrolling never moves the view cursor.
   const original=view.getText().createTextCursorByRange(view.getStart());original.gotoRange(view.getEnd(),true);
   api.measuring(true);
   try{for(const note of notes){const anchor=api.field(note.id).getAnchor(),text=anchor.getText(),end=anchor.getEnd(),boxes=[],seen=new Set();
     view.gotoRange(anchor.getStart(),false);
     for(let line=0;line<4000;line++){
      const lineStart=view.getText().createTextCursorByRange(view.getStart()),start=viewData(),height=Number(get(view,'CharHeight',12))*20*1.2;
      const point=start[0]+':'+start[1];if(seen.has(point))break;seen.add(point);
      const atEnd=text.compareRegionStarts(view.getStart(),end)<=0;
      if(!atEnd){view.gotoEndOfLine(false);if(text.compareRegionStarts(view.getStart(),end)<0)view.gotoRange(end,false)}
      const boundary=view.getText().createTextCursorByRange(view.getStart()),finish=viewData(),wrapped=finish[1]!==start[1];let endX=finish[0];
      if(wrapped&&view.goLeft(1,false)){const last=viewData(),character=view.getText().createTextCursorByRange(view.getStart());character.goRight(1,true);const ch=character.getString(),em=Number(get(view,'CharHeight',12))*20;if(last[1]===start[1])endX=last[0]+em*(/\s/.test(ch) ? .33 : /[\u2e80-\uffff]/.test(ch) ? 1 : .6);view.gotoRange(boundary,false)}
      boxes.push({x:Math.min(start[0],endX),y:start[1],w:Math.max(45,Math.abs(endX-start[0])),h:height});
      if(atEnd||text.compareRegionStarts(view.getStart(),end)<=0)break;
      if(!view.goRight(1,false))break;if(wrapped)view.gotoStartOfLine(false);if(text.compareRegionStarts(lineStart,view.getStart())<=0)break;
     }
     items.push({id:note.id,rects:boxes});
    }
   }finally{try{view.gotoRange(original.getStart(),false);view.gotoRange(original.getEnd(),true);try{c.select(selection)}catch{}c.restoreViewData(saved)}finally{api.measuring(false)}}
   writerCache={key,items};
  }
  const scale=viewport.w/(data[5]-data[3]);
  return writerCache.items.map(item=>({id:item.id,rects:item.rects.map(r=>clipped({x:viewport.x+(r.x-data[3])*scale,y:viewport.y+(r.y-data[4])*scale,w:r.w*scale,h:r.h*scale},viewport)).filter(Boolean)}));
 }
 function calc(c,notes){
  const visible=get(c,'VisibleArea'),screen=get(c,'VisibleAreaOnScreen');if(!visible||!screen||!visible.Width||!visible.Height)return [];
  const active=rect(screen),sx=screen.Width/visible.Width,sy=screen.Height/visible.Height,sheet=c.getActiveSheet(),all=leaves(c),matched=all.find(r=>Math.abs(r.x-active.x)<2&&Math.abs(r.y-active.y)<2&&Math.abs(r.w-active.w)<2&&Math.abs(r.h-active.h)<2);
  const n=c.getCount(),panes=[];let grids=n===1?[active]:all.filter(r=>matched&&r.parent.slice(0,r.parent.lastIndexOf('.'))===matched.parent.slice(0,matched.parent.lastIndexOf('.'))&&r.w>20&&r.h>14&&(!get(c,'HasColumnRowHeaders',true)||(r.x>r.originX&&r.y>r.originY)));
  // Native pane order is top-left, bottom-left, top-right, bottom-right.
  grids.sort((a,b)=>a.x-b.x||a.y-b.y);
  if(grids.length!==n)grids=[active];
  for(let i=0;i<grids.length;i++){const range=grids.length===n?c.getByIndex(i).getVisibleRange():c.getVisibleRange(),origin=sheet.getCellByPosition(range.StartColumn,range.StartRow).getPropertyValue('Position');panes.push({range,origin,box:grids[i]})}
  const rtl=Number(get(sheet,'TableLayout',0))===1;
  return notes.filter(note=>note.target?.sheet===c.getVisibleRange().Sheet).map(note=>{const cell=sheet.getCellRangeByName(note.target.range),cursor=sheet.createCursorByRange(cell);cursor.collapseToMergedArea();const position=get(cursor,'Position'),size=get(cursor,'Size'),a=cursor.getRangeAddress(),rects=[];
   if(position&&size&&size.Width&&size.Height)for(const p of panes){if(a.EndColumn<p.range.StartColumn||a.StartColumn>p.range.EndColumn||a.EndRow<p.range.StartRow||a.StartRow>p.range.EndRow)continue;
    const x=rtl?p.box.x+p.box.w-(position.X-p.origin.X+size.Width)*sx:p.box.x+(position.X-p.origin.X)*sx;
    const r=clipped({x,y:p.box.y+(position.Y-p.origin.Y)*sy,w:size.Width*sx,h:size.Height*sy},p.box);if(r)rects.push(r);
   }return {id:note.id,rects};
  });
 }
 function impress(c,notes){const visible=get(c,'VisibleArea'),box=largest(c);if(!visible||!box||!visible.Width)return [];const page=c.getCurrentPage(),pages=api.model().getDrawPages();let index=-1;for(let i=0;i<pages.getCount();i++)if(api.z.sameUnoObject(page,pages.getByIndex(i))){index=i;break}
  const scale=box.w/visible.Width;
  return notes.filter(n=>n.target?.slide===index&&n.status!=='missing').map(n=>{const t=n.target,p=n.preview||{x:t.x||0,y:t.y||0,w:t.type==='slide'?get(page,'Width')/100:t.width||2,h:t.type==='slide'?get(page,'Height')/100:t.height||2};const r=clipped({x:box.x+(p.x*100-visible.X)*scale,y:box.y+(p.y*100-visible.Y)*scale,w:Math.max(5,p.w*100*scale),h:Math.max(5,p.h*100*scale)},box);return {id:n.id,outline:t.type==='slide'||t.type==='shape'||t.type==='text',rects:r?[r]:[]}});
 }
 return ()=>{const model=api.model(),c=model.getCurrentController(),kind=api.kind(),notes=api.notes(),size=c.getFrame().getContainerWindow().getPosSize();const items=({writer,calc,impress})[kind](c,notes);return {state:api.state(),width:size.Width,height:size.Height,items}};
};
