// Lucid Cut — the ArtCraft video-editor features added to the Premiere-style editor: rich titles,
// shape clips, masks, blend modes, adjustment layers, eased scale/rotation keys, watermark removal,
// a blurred background fill, sequence presets, social-video guides and direct manipulation in the
// Program monitor. app.mjs calls these for the live monitor and the Inspector; host/desktop/render.cjs
// renders the same clip properties through FFmpeg (titles, shapes and masks are sent as PNG rasters).
import * as M from './model.mjs';

// Canvas composite operations matching render.cjs BLEND (FFmpeg blend modes).
export const COMPOSITE={normal:'source-over',multiply:'multiply',screen:'screen',overlay:'overlay',darken:'darken',lighten:'lighten',difference:'difference',exclusion:'exclusion',softlight:'soft-light',hardlight:'hard-light',colordodge:'color-dodge',colorburn:'color-burn',addition:'lighter'};
const BLEND_LABELS={normal:'Normal',multiply:'Multiply',screen:'Screen',overlay:'Overlay',darken:'Darken',lighten:'Lighten',difference:'Difference',exclusion:'Exclusion',softlight:'Soft Light',hardlight:'Hard Light',colordodge:'Color Dodge',colorburn:'Color Burn',addition:'Linear Dodge (Add)'};
export const SHAPES=[['rectangle','Rectangle'],['ellipse','Ellipse'],['triangle','Triangle'],['diamond','Diamond'],['polygon','Polygon'],['star','Star'],['heart','Heart'],['line','Line'],['arrow','Arrow']];
const MASK_LABELS={rectangle:'Rectangle',ellipse:'Ellipse',diamond:'Diamond',star:'Star',heart:'Heart',split:'Split (left side)',bars:'Bars (letterbox)'};
const EASE_LABELS={linear:'Linear',in:'Ease In',out:'Ease Out',inout:'Ease In / Out',hold:'Hold'};
export const PRESETS=[['','Custom'],['1920x1080','HD 1080p · 16:9'],['3840x2160','4K UHD · 16:9'],['1280x720','HD 720p · 16:9'],['1080x1920','Vertical 9:16 · TikTok, Reels, Shorts'],['1080x1350','Portrait 4:5 · Instagram feed'],['1080x1080','Square 1:1'],['2560x1080','Ultrawide 21:9']];
export const GUIDES=[['thirds','Rule of Thirds'],['center','Center Cross'],['social','Social UI Safe Zones (9:16)']];
export const MARKER_COLORS=[['green','#3fbf5f'],['red','#e5484d'],['purple','#9b6cf0'],['orange','#f0883e'],['yellow','#e5c53e'],['white','#e8e8e8'],['blue','#4a8cf0'],['cyan','#3ec7d8']];
export const markerColor=m=>(MARKER_COLORS.find(c=>c[0]===m.color)||MARKER_COLORS[0])[1];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// Size of a clip scaled to fit the frame at 100 % after crop (render.cjs fitSize uses the same rule).
const even=v=>Math.max(2,Math.round(v/2)*2);
export function fitSize(c,m,W,H){const own=['title','shape','color','adjust'].includes(c.type)||!m?.width,vw=own?W:m.width,vh=own?H:m.height,sw=vw*(1-(c.cropLeft||0)/100-(c.cropRight||0)/100),sh=vh*(1-(c.cropTop||0)/100-(c.cropBottom||0)/100),f=Math.min(W/sw,H/sh);return c.type==='adjust'?[W,H]:[even(sw*f),even(sh*f)];}

// ---- Titles and shapes (rasterized full-frame, like the original title layers) -------------------
const RASTER_KEYS=['text','font','fontSize','color','boxColor','boxOpacity','boxRadius','textX','textY','align','bold','italic','underline','strike','letterSpacing','lineHeight','strokeColor','strokeWidth','shadow','shape','fill','fillOpacity','shapeW','shapeH','radius','sides'];
export const rasterSignature=(c,W,H)=>JSON.stringify([c.type,...RASTER_KEYS.map(k=>c[k]),W,H]);
export function shapePath(ctx,kind,cx,cy,w,h,{radius=0,sides=6}={}){
 if(kind==='ellipse'){ctx.ellipse(cx,cy,Math.max(.5,w/2),Math.max(.5,h/2),0,0,Math.PI*2);return;}
 if(kind==='rectangle'){ctx.roundRect(cx-w/2,cy-h/2,w,h,M.clamp(radius,0,Math.min(w,h)/2));return;}
 if(kind==='heart'){ctx.moveTo(cx,cy+h/2);ctx.bezierCurveTo(cx-w*.62,cy+h*.08,cx-w*.5,cy-h*.62,cx,cy-h*.22);ctx.bezierCurveTo(cx+w*.5,cy-h*.62,cx+w*.62,cy+h*.08,cx,cy+h/2);ctx.closePath();return;}
 const pts=[];
 if(kind==='diamond')pts.push([0,-1],[1,0],[0,1],[-1,0]);
 else if(kind==='triangle')pts.push([0,-1],[1,1],[-1,1]);
 else if(kind==='star')for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,r=i%2?.45:1;pts.push([Math.cos(a)*r,Math.sin(a)*r]);}
 else{const k=M.clamp(Math.round(sides||6),3,64);for(let i=0;i<k;i++){const a=-Math.PI/2+i*2*Math.PI/k;pts.push([Math.cos(a),Math.sin(a)]);}}
 pts.forEach(([x,y],i)=>i?ctx.lineTo(cx+x*w/2,cy+y*h/2):ctx.moveTo(cx+x*w/2,cy+y*h/2));ctx.closePath();
}
function paintShape(ctx,c,W,H){const w=W*M.clamp(c.shapeW??40,1,400)/100,h=H*M.clamp(c.shapeH??40,1,400)/100,cx=W/2,cy=H/2,sw=M.clamp(c.strokeWidth||0,0,400),kind=c.shape||'rectangle';
 ctx.canvas.bounds={x:cx-w/2-sw/2,y:cy-h/2-sw/2,w:w+sw,h:h+sw};
 if(kind==='line'||kind==='arrow'){const lw=Math.max(1,sw||10);ctx.canvas.bounds={x:cx-w/2-lw/2,y:cy-lw*2,w:w+lw,h:lw*4};ctx.strokeStyle=c.fill||'#ffffff';ctx.fillStyle=ctx.strokeStyle;ctx.lineWidth=Math.max(1,sw||10);ctx.lineCap='round';const head=kind==='arrow'?Math.max(ctx.lineWidth*3,14):0;ctx.beginPath();ctx.moveTo(cx-w/2,cy);ctx.lineTo(cx+w/2-head*.8,cy);ctx.stroke();if(head){ctx.beginPath();ctx.moveTo(cx+w/2,cy);ctx.lineTo(cx+w/2-head,cy-head*.6);ctx.lineTo(cx+w/2-head,cy+head*.6);ctx.closePath();ctx.fill();}return;}
 ctx.beginPath();shapePath(ctx,kind,cx,cy,w,h,{radius:c.radius,sides:c.sides});
 if((c.fillOpacity??100)>0){ctx.globalAlpha=M.clamp(c.fillOpacity??100,0,100)/100;ctx.fillStyle=c.fill||'#ffffff';ctx.fill();ctx.globalAlpha=1;}
 if(sw){ctx.lineJoin='round';ctx.strokeStyle=c.strokeColor||'#000000';ctx.lineWidth=sw;ctx.stroke();}
}
// Title text: font style, alignment, letter spacing, line height, outline, shadow, rounded box.
export function paintRaster(ctx,c,W,H){if(c.type==='shape')return paintShape(ctx,c,W,H);
 const size=M.clamp(c.fontSize||64,8,400),font=String(c.font||'Arial').replace(/[;{}"]/g,'');ctx.font=`${c.italic?'italic ':''}${c.bold?'bold ':''}${size}px "${font}"`;if('letterSpacing' in ctx)ctx.letterSpacing=M.clamp(c.letterSpacing||0,-50,200)+'px';
 const align=c.align==='left'||c.align==='right'?c.align:'center';ctx.textAlign=align;ctx.textBaseline='middle';
 const lines=String(c.text||'').split('\n'),lineH=size*M.clamp(c.lineHeight||1.25,.5,4),cx=W*(c.textX??50)/100,cy=H*(c.textY??50)/100,maxW=W*.95,widths=lines.map(l=>Math.min(maxW,ctx.measureText(l).width)),max=Math.max(0,...widths),startX=w=>align==='left'?cx:align==='right'?cx-w:cx-w/2;
 {const pad=c.boxOpacity?size*.35:size*.1;ctx.canvas.bounds={x:startX(max)-pad,y:cy-lines.length*lineH/2,w:max+pad*2,h:lines.length*lineH};}
 if(c.boxOpacity){const pad=size*.35;ctx.fillStyle=c.boxColor||'#000';ctx.globalAlpha=c.boxOpacity/100;ctx.beginPath();ctx.roundRect(startX(max)-pad,cy-lines.length*lineH/2,max+pad*2,lines.length*lineH,M.clamp(c.boxRadius||0,0,lines.length*lineH/2));ctx.fill();ctx.globalAlpha=1;}
 lines.forEach((l,i)=>{const y=cy+(i-(lines.length-1)/2)*lineH;
  if(c.shadow){ctx.shadowColor='rgba(0,0,0,.7)';ctx.shadowBlur=size*.14;ctx.shadowOffsetY=size*.05;}
  if(c.strokeWidth>0){ctx.lineJoin='round';ctx.strokeStyle=c.strokeColor||'#000000';ctx.lineWidth=M.clamp(c.strokeWidth,0,60)*2;ctx.strokeText(l,cx,y,maxW);ctx.shadowColor='transparent';}
  ctx.fillStyle=c.color||'#fff';ctx.fillText(l,cx,y,maxW);ctx.shadowColor='transparent';
  if(c.underline||c.strike){const th=Math.max(1,size/15),x0=startX(widths[i]);if(c.underline)ctx.fillRect(x0,y+size*.42,widths[i],th);if(c.strike)ctx.fillRect(x0,y-th/2,widths[i],th);}
 });
}

// ---- Masks: white shape on transparent, feathered and optionally inverted ------------------------
const maskCache=new Map();
export function maskCanvas(mask,w,h){w=Math.max(2,Math.round(w));h=Math.max(2,Math.round(h));const key=JSON.stringify([mask,w,h]);let cv=maskCache.get(key);if(cv)return cv;if(maskCache.size>32)maskCache.clear();
 cv=document.createElement('canvas');cv.width=w;cv.height=h;const x=cv.getContext('2d'),feather=M.clamp(mask.feather??0,0,100)/100*Math.min(w,h)/2,cx=w*(mask.cx??50)/100,cy=h*(mask.cy??50)/100,mw=w*(mask.w??60)/100,mh=h*(mask.h??60)/100;
 if(feather>0)x.filter=`blur(${feather/2}px)`;x.fillStyle='#fff';x.beginPath();
 if(mask.type==='split')x.rect(-w,-h,cx+w,h*3);else if(mask.type==='bars')x.rect(-w,cy-mh/2,w*3,mh);else shapePath(x,mask.type,cx,cy,mw,mh,{radius:Math.min(mw,mh)*.08});
 x.fill();if(mask.invert){x.filter='none';x.globalCompositeOperation='xor';x.fillRect(0,0,w,h);}
 maskCache.set(key,cv);return cv;
}
export const defaultMask=type=>({type,cx:50,cy:50,w:type==='bars'?78:60,h:type==='bars'?78:60,feather:type==='split'||type==='bars'?0:6,invert:false});

// ---- Live monitor --------------------------------------------------------------------------------
export function transformAt(c,t){const v=(k,d)=>{const x=M.keyValue(c,k,t);return Number.isFinite(x)?x:d},sy=v('scale',100)/100;return {x:v('x',0),y:v('y',0),sy,sx:c.uniform===false?v('scaleW',100)/100:sy,rot:v('rotation',0)};}
function opacityAt(c,t,d,keys=true){let a=keys?M.keyValue(c,'opacity',t)/100:1;if(!Number.isFinite(a))a=1;if(c.fadeIn)a*=Math.min(1,t/c.fadeIn);if(c.fadeOut)a*=Math.min(1,(d-t)/c.fadeOut);return M.clamp(a,0,1);}
const filterOf=(c,factor)=>`brightness(${2**(c.exposure||0)}) saturate(${(c.saturation??100)/100}) blur(${(c.blur||0)*factor}px)`;
const layers=new Map();
// Draws one visual clip; returns its box on the canvas for the selection handles.
export function paintClip(ctx,c,visual,{W,H,factor,elapsed,d}){
 const vw=visual?(visual.videoWidth||visual.naturalWidth||visual.width):W/factor,vh=visual?(visual.videoHeight||visual.naturalHeight||visual.height):H/factor,l=(c.cropLeft||0)/100,r=(c.cropRight||0)/100,t=(c.cropTop||0)/100,b=(c.cropBottom||0)/100,sw=vw*(1-l-r),sh=vh*(1-t-b),F=Math.min(W/sw,H/sh),T=transformAt(c,elapsed),w=sw*F*T.sx,h=sh*F*T.sy;
 if(c.bgFill==='blur'&&visual){ctx.save();ctx.globalAlpha=opacityAt(c,elapsed,d,false);ctx.filter=`blur(${Math.max(4,H/factor/1080*40)*factor}px)`;const k=Math.max(W/vw,H/vh);try{ctx.drawImage(visual,(W-vw*k)/2,(H-vh*k)/2,vw*k,vh*k)}catch{}ctx.restore();}
 let src=visual,sx0=vw*l,sy0=vh*t,sW=sw,sH=sh;
 if(c.mask||c.delogo&&visual){const lw=Math.max(2,Math.round(sw*F)),lh=Math.max(2,Math.round(sh*F));let cv=layers.get(c.id);if(!cv){cv=document.createElement('canvas');layers.set(c.id,cv);if(layers.size>48)layers.delete(layers.keys().next().value);}if(cv.width!==lw||cv.height!==lh){cv.width=lw;cv.height=lh;}const x=cv.getContext('2d');
  x.save();x.globalCompositeOperation='copy';try{if(visual)x.drawImage(visual,sx0,sy0,sw,sh,0,0,lw,lh);else{x.fillStyle=c.color||'#000';x.fillRect(0,0,lw,lh);}}catch{}x.restore();
  if(c.delogo&&visual){const g=c.delogo,k=lw/sw;x.save();x.beginPath();x.rect((vw*g.x/100-sx0)*k,(vh*g.y/100-sy0)*k,vw*g.w/100*k,vh*g.h/100*k);x.clip();x.filter=`blur(${Math.max(1,g.strength??12)*k}px)`;try{x.drawImage(visual,sx0,sy0,sw,sh,0,0,lw,lh)}catch{}x.restore();}
  if(c.mask){x.save();x.globalCompositeOperation='destination-in';x.drawImage(maskCanvas(c.mask,lw,lh),0,0);x.restore();}
  src=cv;sx0=0;sy0=0;sW=lw;sH=lh;}
 // Rasterized titles and shapes report the bounds of what they draw, so the handles fit the graphic.
 let bw=w,bh=h,bx=0,by=0;const B=visual?.bounds;if(B){const kx=F*T.sx,ky=F*T.sy,ox=(B.x+B.w/2-vw/2)*kx,oy=(B.y+B.h/2-vh/2)*ky,a=T.rot*Math.PI/180;bw=B.w*kx;bh=B.h*ky;bx=ox*Math.cos(a)-oy*Math.sin(a);by=ox*Math.sin(a)+oy*Math.cos(a);}
 ctx.save();ctx.globalAlpha=opacityAt(c,elapsed,d);ctx.globalCompositeOperation=COMPOSITE[c.blend]||'source-over';ctx.filter=filterOf(c,factor);ctx.translate(W/2+T.x*factor,H/2+T.y*factor);ctx.rotate(T.rot*Math.PI/180);
 try{if(src)ctx.drawImage(src,sx0,sy0,sW,sH,-w/2,-h/2,w,h);else{ctx.fillStyle=c.color||'#000';ctx.fillRect(-w/2,-h/2,w,h);}}catch{}ctx.restore();
 return {id:c.id,cx:W/2+T.x*factor+bx,cy:H/2+T.y*factor+by,w:bw,h:bh,rot:T.rot};
}
// Adjustment layer: re-draws everything below it through its colour effects (and mask).
let scratch=null;
export function paintAdjust(ctx,c,{W,H,factor,elapsed,d}){const a=opacityAt(c,elapsed,d);if(a<=0)return;scratch??=document.createElement('canvas');if(scratch.width!==W||scratch.height!==H){scratch.width=W;scratch.height=H;}const x=scratch.getContext('2d');
 x.save();x.globalCompositeOperation='copy';x.filter=filterOf(c,factor);x.drawImage(ctx.canvas,0,0);x.restore();
 if(c.mask){x.save();x.globalCompositeOperation='destination-in';x.drawImage(maskCanvas(c.mask,W,H),0,0);x.restore();}
 ctx.save();ctx.globalAlpha=a;ctx.drawImage(scratch,0,0);ctx.restore();
}
// Canvas pixels per CSS pixel: the monitor canvas is letterboxed with object-fit: contain.
export function canvasPoint(canvas,e){const r=canvas.getBoundingClientRect(),s=Math.min(r.width/canvas.width,r.height/canvas.height)||1;return {x:(e.clientX-r.left-(r.width-canvas.width*s)/2)/s,y:(e.clientY-r.top-(r.height-canvas.height*s)/2)/s,k:1/s};}
const pixelScale=canvas=>{const r=canvas.getBoundingClientRect();return 1/(Math.min(r.width/canvas.width,r.height/canvas.height)||1);};
export function drawGuides(ctx,set,W,H){if(!set.size)return;const k=pixelScale(ctx.canvas);ctx.save();ctx.lineWidth=k;ctx.setLineDash([]);
 if(set.has('thirds')){ctx.strokeStyle='rgba(255,255,255,.5)';ctx.beginPath();for(const i of [1,2]){ctx.moveTo(W*i/3,0);ctx.lineTo(W*i/3,H);ctx.moveTo(0,H*i/3);ctx.lineTo(W,H*i/3);}ctx.stroke();}
 if(set.has('center')){ctx.strokeStyle='rgba(255,255,255,.65)';ctx.beginPath();ctx.moveTo(W/2-14*k,H/2);ctx.lineTo(W/2+14*k,H/2);ctx.moveTo(W/2,H/2-14*k);ctx.lineTo(W/2,H/2+14*k);ctx.stroke();}
 if(set.has('social')){// Areas covered by the TikTok / Reels / Shorts interface (top bar, caption + buttons, action column).
  const fw=Math.min(W,H*9/16),fh=fw*16/9>H?H:fw*16/9,ox=(W-fw)/2,oy=(H-fh)/2;ctx.fillStyle='rgba(229,72,77,.24)';ctx.fillRect(ox,oy,fw,fh*.08);ctx.fillRect(ox,oy+fh*.78,fw,fh*.22);ctx.fillRect(ox+fw*.86,oy+fh*.36,fw*.14,fh*.42);ctx.strokeStyle='rgba(255,255,255,.7)';ctx.setLineDash([6*k,4*k]);ctx.strokeRect(ox,oy,fw,fh);ctx.setLineDash([]);ctx.fillStyle='rgba(255,255,255,.85)';ctx.font=`${11*k}px sans-serif`;ctx.fillText('UI',ox+6*k,oy+fh*.08-6*k);}
 ctx.restore();
}
export function drawHandles(ctx,b){const k=pixelScale(ctx.canvas);ctx.save();ctx.translate(b.cx,b.cy);ctx.rotate(b.rot*Math.PI/180);ctx.strokeStyle='#8ebff1';ctx.fillStyle='#ffffff';ctx.lineWidth=k;ctx.strokeRect(-b.w/2,-b.h/2,b.w,b.h);for(const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,1]]){ctx.fillRect(x*b.w/2-4*k,y*b.h/2-4*k,8*k,8*k);ctx.strokeRect(x*b.w/2-4*k,y*b.h/2-4*k,8*k,8*k);}ctx.beginPath();ctx.moveTo(0,-b.h/2);ctx.lineTo(0,-b.h/2-20*k);ctx.stroke();ctx.beginPath();ctx.arc(0,-b.h/2-26*k,5*k,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.restore();}
// Program monitor: drag inside the box to move, a corner to scale, the top knob to rotate (Shift: axis / 15°).
export function installMonitor(canvas,{box,begin,update,end}){canvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;const b=box();if(!b)return;const p=canvasPoint(canvas,e),a=-b.rot*Math.PI/180,dx=p.x-b.cx,dy=p.y-b.cy,lx=dx*Math.cos(a)-dy*Math.sin(a),ly=dx*Math.sin(a)+dy*Math.cos(a),tol=9*p.k;
 const mode=Math.hypot(lx,ly+b.h/2+26*p.k)<=tol?'rotate':Math.abs(Math.abs(lx)-b.w/2)<=tol&&Math.abs(Math.abs(ly)-b.h/2)<=tol?'scale':Math.abs(lx)<=b.w/2&&Math.abs(ly)<=b.h/2?'move':null;if(!mode)return;
 const start=begin(mode);if(!start)return;e.preventDefault();try{canvas.setPointerCapture(e.pointerId)}catch{}const d0=Math.hypot(dx,dy)||1,a0=Math.atan2(dy,dx);let values=null;
 const move=ev=>{const q=canvasPoint(canvas,ev),qx=q.x-b.cx,qy=q.y-b.cy;
  if(mode==='move'){let mx=(q.x-p.x)/start.factor,my=(q.y-p.y)/start.factor;if(ev.shiftKey){if(Math.abs(mx)>Math.abs(my))my=0;else mx=0;}values={x:Math.round(start.x+mx),y:Math.round(start.y+my)};}
  else if(mode==='scale'){const k=Math.hypot(qx,qy)/d0;values={scale:M.clamp(Math.round(start.scale*k*10)/10,1,800)};if(start.uniform===false)values.scaleW=M.clamp(Math.round(start.scaleW*k*10)/10,1,800);}
  else{let deg=start.rotation+(Math.atan2(qy,qx)-a0)*180/Math.PI;deg=((deg+540)%360)-180;if(ev.shiftKey)deg=Math.round(deg/15)*15;values={rotation:Math.round(deg*10)/10};}
  update(values);};
 const up=()=>{canvas.removeEventListener('pointermove',move);canvas.removeEventListener('pointerup',up);canvas.removeEventListener('pointercancel',up);end(values);};
 canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);});}

// ---- Inspector sections --------------------------------------------------------------------------
export function choice(label,key,value,options){return `<div class="field"><label for="prop-${key}">${esc(label)}</label><select id="prop-${key}" data-prop="${key}">${options.map(([v,t])=>`<option value="${esc(v)}" ${String(value??'')===String(v)?'selected':''}>${esc(t)}</option>`).join('')}</select></div>`;}
const check=(label,key,on)=>`<div class="field"><label for="prop-${key}">${esc(label)}</label><input id="prop-${key}" data-prop="${key}" type="checkbox" ${on?'checked':''}></div>`;
export function visualSections(c,{field,hasMedia}){
 const generated=['title','shape','color'].includes(c.type);let html='';
 if(c.type==='adjust')html+=`<div class="effect-section"><h3>Adjustment Layer</h3><p class="hint">Color, blur and mask settings below apply to every track under this clip.</p>${field('Opacity (%)','opacity',c.opacity,0,100,1,true)}</div>`;
 else html+=`<div class="effect-section"><h3>Motion <button data-action="frame-size">Reset</button></h3>${field('Position X','x',c.x,-Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER,1,true)}${field('Position Y','y',c.y,-Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER,1,true)}${field(c.uniform===false?'Scale height (%)':'Scale (%)','scale',c.scale,1,800,.1,true)}${c.uniform===false?field('Scale width (%)','scaleW',c.scaleW??100,1,800,.1,true):''}${check('Uniform scale','uniform',c.uniform!==false)}${field('Rotation (°)','rotation',c.rotation,-360,360,.1,true)}${field('Opacity (%)','opacity',c.opacity,0,100,1,true)}${choice('Blend mode','blend',c.blend||'normal',M.BLENDS.map(b=>[b,BLEND_LABELS[b]]))}${!generated&&hasMedia?choice('Background fill','bgFill',c.bgFill||'none',[['none','None'],['blur','Blurred copy of the clip']]):''}<p class="hint">Drag the clip in the Program monitor: inside to move, a corner to scale, the top knob to rotate.</p></div>`;
 if(c.type==='title')html+=`<div class="effect-section"><h3>Text</h3><textarea id="title-text" aria-label="Title text">${esc(c.text)}</textarea>${field('Font family','font',c.font,0,0,1,false,'text')}${field('Font size','fontSize',c.fontSize,8,400,1)}<div class="style-toggles">${[['bold','B'],['italic','I'],['underline','U'],['strike','S']].map(([k,t])=>`<label class="toggle ${k}"><input data-prop="${k}" type="checkbox" ${c[k]?'checked':''}><span>${t}</span></label>`).join('')}</div>${choice('Alignment','align',c.align||'center',[['left','Left'],['center','Center'],['right','Right']])}${field('Text position X (%)','textX',c.textX??50,0,100,1)}${field('Text height (%)','textY',c.textY,0,100,1)}${field('Letter spacing (px)','letterSpacing',c.letterSpacing||0,-50,200,.5)}${field('Line height','lineHeight',c.lineHeight||1.25,.5,4,.05)}${field('Text color','color',c.color,0,0,1,false,'color')}${field('Outline color','strokeColor',c.strokeColor||'#000000',0,0,1,false,'color')}${field('Outline width','strokeWidth',c.strokeWidth||0,0,60,.5)}${check('Drop shadow','shadow',c.shadow)}${field('Box color','boxColor',c.boxColor,0,0,1,false,'color')}${field('Box opacity (%)','boxOpacity',c.boxOpacity,0,100,1)}${field('Box corner radius','boxRadius',c.boxRadius||0,0,200,1)}${check('Caption (include in SRT)','caption',c.caption)}</div>`;
 else if(c.type==='shape')html+=`<div class="effect-section"><h3>Shape</h3>${choice('Shape','shape',c.shape||'rectangle',SHAPES)}${field('Width (% of frame)','shapeW',c.shapeW??40,1,400,1)}${field('Height (% of frame)','shapeH',c.shapeH??40,1,400,1)}${field(c.shape==='line'||c.shape==='arrow'?'Color':'Fill color','fill',c.fill||'#ffffff',0,0,1,false,'color')}${c.shape==='line'||c.shape==='arrow'?'':field('Fill opacity (%)','fillOpacity',c.fillOpacity??100,0,100,1)+field('Stroke color','strokeColor',c.strokeColor||'#000000',0,0,1,false,'color')}${field(c.shape==='line'||c.shape==='arrow'?'Thickness':'Stroke width','strokeWidth',c.strokeWidth||0,0,400,1)}${c.shape==='rectangle'||!c.shape?field('Corner radius','radius',c.radius||0,0,2000,1):''}${c.shape==='polygon'?field('Sides','sides',c.sides||6,3,64,1):''}</div>`;
 else if(c.type==='color')html+=`<div class="effect-section"><h3>Color Matte</h3>${field('Color','color',c.color,0,0,1,false,'color')}</div>`;
 const m=c.mask;html+=`<div class="effect-section"><h3>Mask</h3>${choice('Mask shape','mask.type',m?.type||'',[['','None'],...M.MASKS.map(k=>[k,MASK_LABELS[k]])])}${m?`${m.type==='bars'?'':field(m.type==='split'?'Split position (%)':'Center X (%)','mask.cx',m.cx,-100,200,1)}${m.type==='split'?'':field('Center Y (%)','mask.cy',m.cy,-100,200,1)}${m.type==='split'||m.type==='bars'?'':field('Width (%)','mask.w',m.w,0,400,1)}${m.type==='split'?'':field(m.type==='bars'?'Visible height (%)':'Height (%)','mask.h',m.h,0,400,1)}${field('Feather (%)','mask.feather',m.feather,0,100,1)}${check('Invert','mask.invert',m.invert)}`:'<p class="hint">Shows only part of the clip. The mask moves with the clip.</p>'}</div>`;
 if(c.delogo)html+=`<div class="effect-section"><h3>Remove Watermark <button data-action="delogo-off">Remove</button></h3>${field('Region X (%)','delogo.x',c.delogo.x,0,100,.5)}${field('Region Y (%)','delogo.y',c.delogo.y,0,100,.5)}${field('Region width (%)','delogo.w',c.delogo.w,0,100,.5)}${field('Region height (%)','delogo.h',c.delogo.h,0,100,.5)}${field('Blur strength','delogo.strength',c.delogo.strength??12,1,100,1)}<p class="hint">Percent of the source frame. Export uses FFmpeg delogo where available, otherwise a blurred patch.</p></div>`;
 return html;
}
export function keyframeSection(c,{fps,ease}){const rows=Object.entries(c.keyframes||{}).flatMap(([k,list])=>list.map((x,i)=>({k,i,...x}))).sort((a,b)=>a.time-b.time||a.k.localeCompare(b.k));
 return `<div class="effect-section"><h3>Keyframes <span class="hint">${rows.length}</span></h3><p class="hint">Move the playhead, set a value, then click ◇. Once a property has keyframes, editing it (or dragging in the monitor) sets a keyframe at the playhead.</p>${choice('Easing for new keyframes','__ease',ease,Object.entries(EASE_LABELS))}${rows.length?`<div class="kf-list">${rows.map(r=>`<div class="kf-row"><button class="kf-seek" data-kf-seek="${r.time}" title="Go to keyframe">${esc(r.k)} · ${M.timecode(Math.round(r.time*fps),fps)}</button><span>${Math.round(r.value*100)/100}</span><select data-kf-ease="${r.k}:${r.i}" aria-label="Easing">${Object.entries(EASE_LABELS).map(([v,t])=>`<option value="${v}" ${(r.ease||'linear')===v?'selected':''}>${t}</option>`).join('')}</select><button data-kf-del="${r.k}:${r.i}" title="Delete keyframe">✕</button></div>`).join('')}</div>`:''}<button data-action="clear-keys" class="pill">Clear selected clip keyframes</button></div>`;}
// Sets an Inspector property; keyframed properties get a keyframe at the playhead instead.
export function setProperty(c,key,value,{time,fps,ease}){
 if(key.startsWith('mask.')){const k=key.slice(5);if(k==='type'){c.mask=value?{...defaultMask(value),...(c.mask||{}),type:value}:null;return;}c.mask={...(c.mask||defaultMask('rectangle')),[k]:value};return;}
 if(key.startsWith('delogo.')){c.delogo={...(c.delogo||{}),[key.slice(7)]:value};return;}
 if(key==='uniform'){c.uniform=!!value;if(!value)c.scaleW=c.scale;return;}
 if(M.KEYABLE.includes(key)&&c.keyframes?.[key]?.length){const list=c.keyframes[key],hit=list.find(k=>Math.abs(k.time-time)<=.5/fps);if(hit)hit.value=value;else c.keyframes[key]=[...list,{time,value,ease}].sort((a,b)=>a.time-b.time);return;}
 c[key]=value;
}
