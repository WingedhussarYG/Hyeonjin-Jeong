import * as mupdf from '../vendor/mupdf/mupdf.js';
import {manuscriptPages} from '../manuscript.js';
import {installPageTools} from './page-tools.js';
import {installMarks} from './marks.js';
import {installExtras} from './extras.js';
import {extractFace} from './font-face.js';

const identity=[1,0,0,1,0,0];
const rgb=value=>Array.isArray(value)?value:(value||'#172333').replace('#','').match(/../g).map(x=>parseInt(x,16)/255);
const num=n=>Number(Number(n).toFixed(4));
function metadata(annot){try{return JSON.parse(annot.getObject().get('Lucid').asString())}catch{return null}}
function rawRect(r){return [Math.min(r[0],r[2]),Math.min(r[1],r[3]),Math.max(r[0],r[2]),Math.max(r[1],r[3])]}

export class PDFEngine {
 constructor(){this.doc=null;this.font=null;this.name='빈 문서.pdf';this.encrypted=false;this.password='';this.modified=false}
 setFont(bytes){this.font?.destroy();this.font=new mupdf.Font('NanumGothic',bytes);this.fontMetrics=extractFace(bytes).metrics}
 open(bytes,name,password=''){
  const next=new mupdf.PDFDocument(bytes);
  const encrypted=!next.getTrailer().get('Encrypt').isNull();
  const locked=next.needsPassword(),access=encrypted?next.authenticatePassword(password):4;if(locked&&!access){next.destroy();throw Error('PASSWORD_REQUIRED')}
  next.disableJS();this.doc?.destroy();this.doc=next;this.name=name;this.encrypted=encrypted;this.owner=!!(access&4);this.password=password;this.modified=false;this.prepareLayers();next.enableJournal();return this.info();
 }
 create(){this.doc?.destroy();this.doc=new mupdf.PDFDocument();this.doc.insertPage(-1,this.doc.addPage([0,0,595.28,841.89],0,{},''));this.prepareLayers();this.doc.enableJournal();this.name='빈 문서.pdf';this.encrypted=false;this.owner=true;this.password='';this.modified=false;return this.info()}
 // Changing or removing protection takes the permission password of the document.
 unlock(password){const access=this.doc.authenticatePassword(password);if(access)this.password=password;else this.doc.authenticatePassword(this.password);if(!(access&4))throw Error('권한 암호가 맞지 않습니다.');this.owner=true;return this.info()}
 info(){return {name:this.name,pages:this.doc.countPages(),encrypted:this.encrypted,modified:this.modified,permissions:Object.fromEntries(['edit','annotate','copy','assemble','form','print'].map(p=>[p,this.doc.hasPermission(p)])),undo:!this.inOperation&&this.doc.canUndo(),redo:!this.inOperation&&this.doc.canRedo()}}
 page(index){if(!Number.isInteger(index)||index<0||index>=this.doc.countPages())throw Error('잘못된 페이지입니다.');return this.doc.loadPage(index)}
 operation(label,fn,permission='annotate'){
  if(!this.doc.hasPermission(permission))throw Error('이 PDF는 해당 작업을 허용하지 않습니다. 편집 권한이 있는 원본을 사용하세요.');
  this.doc.beginOperation(label);this.inOperation=true;try{const r=fn();this.doc.endOperation();this.inOperation=false;this.modified=true;return r&&typeof r==='object'?{...r,...this.info()}:r}catch(e){this.doc.abandonOperation();this.inOperation=false;throw e}
 }
 render(index,scale=1.3,{hideAnnotations=false}={}){
  const page=this.page(index);try{const bounds=page.getBounds(),w=bounds[2]-bounds[0],h=bounds[3]-bounds[1];scale=Math.min(scale,Math.sqrt(18000000/(w*h)));
   const pix=new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB,[0,0,Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale))],true);
   // Painted on white: highlighters and watermarks multiply with what is below them, which goes muddy on a transparent page.
   pix.clear(255);const device=new mupdf.DrawDevice(identity,pix),matrix=[scale,0,0,scale,-bounds[0]*scale,-bounds[1]*scale];if(hideAnnotations){page.runPageContents(device,matrix);page.runPageWidgets(device,matrix)}else page.run(device,matrix);device.close();device.destroy();
   const pixels=new Uint8ClampedArray(pix.getPixels());const result={pixels,width:pix.getWidth(),height:pix.getHeight(),bounds,scale,lines:this.lines(page),links:this.links(page),annotations:hideAnnotations?[]:this.annotations(page),fields:page.getWidgets().filter(f=>!f.isPushButton()).map(f=>f.getBounds())};pix.destroy();return result;
  }finally{page.destroy()}
 }
 lines(page){if(!this.doc.hasPermission('copy'))return [];const lines=[];
  const append=(st,annotationId)=>{let line;try{st.walk({beginLine(rect,wmode,direction){line={rect,text:'',size:12,wmode,direction,chars:[],annotationId}},onChar(c,origin,font,size,quad){line.text+=c;line.size=size;line.chars.push({text:c,origin,size,quad})},endLine(){if(line.text.trim())lines.push(line)}})}finally{st.destroy()}};
  append(page.toStructuredText('preserve-whitespace'));for(const [id,a] of page.getAnnotations().entries()){if(a.getType()!=='FreeText'||a.getFlags()&(mupdf.PDFAnnotation.IS_HIDDEN|mupdf.PDFAnnotation.IS_INVISIBLE))continue;const list=a.toDisplayList();try{append(list.toStructuredText('preserve-whitespace'),id)}finally{list.destroy()}}
  return lines;
 }
 links(page){const objects=this.linkObjects(page);return page.getLinks().map((link,at,all)=>{const uri=link.getURI(),rect=link.getBounds();let target=null;try{const page=this.doc.resolveLink(link);if(Number.isInteger(page)&&page>=0&&page<this.doc.countPages())target=page}catch{}
  // MuPDF leaves out links without a target, so numbers are only given when both lists agree.
  const id=all.length===objects.length?at:null,details=id===null?{style:'none'}:this.linkDetails(objects[id]);return {...details,id,uri,rect,page:details.file?null:target,external:!details.file&&/^(https?:|mailto:)/i.test(uri)}}).filter(l=>l.page!==null||l.external||l.file)}
 metadata(){return Object.fromEntries(['Title','Author','Subject','Keywords','Creator','Producer','CreationDate','ModDate'].map(k=>[k,this.doc.getMetaData('info:'+k)||'']))}
 setMetadata(values){return this.operation('문서 정보 수정',()=>{for(const k of ['Title','Author','Subject','Keywords'])if(typeof values[k]==='string')this.doc.setMetaData('info:'+k,values[k].slice(0,4000));return this.info()},'edit')}
 annotations(page){return page.getAnnotations().map((a,i)=>({id:i,type:a.getType(),rect:a.getBounds(),text:a.getContents(),data:metadata(a),style:this.styleOf(a),readonly:!!(a.getFlags()&(mupdf.PDFAnnotation.IS_READ_ONLY|mupdf.PDFAnnotation.IS_LOCKED))}))}
 // The look of an annotation as it is stored in the PDF; a missing key means the property does not apply.
 styleOf(a){const style={},read=(key,fn)=>{try{const value=fn();if(value!==undefined)style[key]=value}catch{}},hex=c=>c?.length===3?'#'+c.map(v=>Math.round(v*255).toString(16).padStart(2,'0')).join(''):c?.length===1?'#'+Math.round(c[0]*255).toString(16).padStart(2,'0').repeat(3):c?.length===4?'#'+[0,1,2].map(i=>Math.round(255*(1-c[i])*(1-c[3])).toString(16).padStart(2,'0')).join(''):undefined;
  read('color',()=>hex(a.getColor()));if(a.hasInteriorColor())read('fill',()=>hex(a.getInteriorColor())??null);if(a.hasBorder()){read('width',()=>a.getBorderWidth());read('dash',()=>a.getBorderStyle()==='Dashed'||a.getBorderDashCount()>0)}
  if(a.hasLineEndingStyles())read('ends',()=>{const e=a.getLineEndingStyles();return [e.start,e.end]});read('opacity',()=>Math.round(a.getOpacity()*100));if(a.hasAuthor())read('author',()=>a.getAuthor());return style}
 wrap(text,width,size,key=''){
  const main=this.face(key).font,lines=[];for(const para of String(text).split('\n')){let line='',advance=0;for(const ch of para){let font=main,gid=font.encodeCharacter(ch);if(!gid&&ch.trim()){font=this.font;gid=font.encodeCharacter(ch)}if(!gid&&ch.trim())throw Error('제공 글꼴에 없는 문자가 있습니다: '+ch);const a=font.advanceGlyph(gid)*size;if(advance+a>width&&line){lines.push(line);line='';advance=0}line+=ch;advance+=a}lines.push(line)}return lines;
 }
 // Draw an annotation from content written with the origin at its lower left corner, upright on turned pages too.
 drawAppearance(page,a,width,height,used,content){
  const turn=((page.getObject().getInheritable('Rotate').asNumber()%360)+360)%360,shared=this.fontPool&&[...used].every(([key,codes])=>[...codes.keys()].every(code=>this.fontPool.used.get(key)?.has(code)))?this.fontPool.references:null,fonts=shared||this.embedFonts(used),names={};for(const key of used.keys())names[key]='F'+Object.keys(names).length;
  const matrix={0:identity,90:[0,1,-1,0,0,0],180:[-1,0,0,-1,0,0],270:[0,-1,1,0,0,0]}[turn]||identity;
  const resources=this.doc.newDictionary(),list=this.doc.newDictionary();for(const [key,name] of Object.entries(names))list.put(name,fonts[key]);resources.put('Font',list);
  // The resources must already be a PDF object: converting them inside setAppearance overwrites the appearance name.
  a.getObject().delete('AP');a.setAppearance('N',null,matrix,[0,0,width,height],resources,content(names));
 }
 textAnnotation(page,data){
  if(data.kind==='stamp')return this.stampAnnotation(page,data);
  const rect=rawRect(data.rect),size=Number(data.size)||12,color=rgb(data.color),key=data.font||'',spacing=Number(data.spacing)||1.3;const width=rect[2]-rect[0],height=rect[3]-rect[1];if(width<8||height<8)throw Error('텍스트 상자가 너무 작습니다.');
  const lines=this.wrap(data.text,width-6,size,key);if(lines.length*size*spacing>height-4)throw Error('텍스트가 상자보다 깁니다. 상자 높이를 늘리거나 글자 크기를 줄이세요.');
  const a=page.createAnnotation('FreeText');a.setRect(rect);a.setContents(data.text);a.setDefaultAppearance('Helv',size,color);a.setBorderWidth(0);a.setFlags(mupdf.PDFAnnotation.IS_PRINT);a.setAuthor(data.author||'Lucid Writer');if(data.opacity)a.setOpacity(data.opacity/100);
  const used=new Map(),rows=lines.map(line=>this.shape(line,size,key,used)),alpha=(data.opacity||100)/100;
  this.drawAppearance(page,a,width,height,used,names=>{let content='q\n';
   if(data.fill)content+=rgb(data.fill).map(num).join(' ')+` rg 0 0 ${num(width)} ${num(height)} re f\n`;if(data.border)content+=rgb(data.border).map(num).join(' ')+` RG 1 w 0.5 0.5 ${num(width-1)} ${num(height-1)} re S\n`;content+=color.map(num).join(' ')+' rg\n';
   rows.forEach((row,i)=>{const x=data.align==='center'?(width-row.width)/2:data.align==='right'?width-3-row.width:3;content+=this.showRuns(row.runs,names,size,x,height-(size+2+i*size*spacing))});return content+'Q\n'});
  if(alpha<1)this.appearanceOpacity(a,alpha);
  a.getObject().put('Lucid',this.doc.newString(JSON.stringify({...data,rect,size,color})));return a;
 }
 appearanceOpacity(a,alpha){
  const form=a.getObject().get('AP','N'),resources=form.get('Resources'),stream=form.readStream(),source=new Uint8Array(stream.asUint8Array());stream.destroy();const head=new TextEncoder().encode('/GSop gs\n'),next=new Uint8Array(head.length+source.length);next.set(head);next.set(source,head.length);
  resources.put('ExtGState',{GSop:{Type:'ExtGState',ca:alpha,CA:alpha}});form.writeStream(next);
 }
 // A rubber stamp: framed words that fill the rectangle.
 stampAnnotation(page,data){
  const rect=rawRect(data.rect),color=rgb(data.color||'#c62828'),width=rect[2]-rect[0],height=rect[3]-rect[1];if(width<30||height<14)throw Error('스탬프 영역이 너무 작습니다.');
  const lines=String(data.text).split('\n').slice(0,3),used=new Map(),key=data.font||'',unit=lines.map(line=>this.shape(line,1,key,used).width),room=height-10,size=Math.min(room/(lines.length*1.2),...unit.map(w=>(width-16)/(w||1)));
  const a=page.createAnnotation('Stamp');a.setRect(rect);a.setContents(data.text);a.setFlags(mupdf.PDFAnnotation.IS_PRINT);a.setAuthor(data.author||'Lucid Writer');a.setColor(color);
  const rows=lines.map(line=>this.shape(line,size,key,used)),line=Math.max(1,Math.min(3,height*.05)),r=Math.min(8,height/5),k=r*.4477,x0=line,y0=line,x1=width-line,y1=height-line;
  this.drawAppearance(page,a,width,height,used,names=>{const paint=color.map(num).join(' ');let content=`q\n${paint} RG ${paint} rg ${num(line)} w\n${[x0+r,y0,'m',x1-r,y0,'l',x1-k,y0,x1,y0+k,x1,y0+r,'c',x1,y1-r,'l',x1,y1-k,x1-k,y1,x1-r,y1,'c',x0+r,y1,'l',x0+k,y1,x0,y1-k,x0,y1-r,'c',x0,y0+r,'l',x0,y0+k,x0+k,y0,x0+r,y0,'c s'].map(v=>typeof v==='number'?num(v):v).join(' ')}\n`;
   const total=lines.length*size*1.2;rows.forEach((row,i)=>{content+=this.showRuns(row.runs,names,size,(width-row.width)/2,(height+total)/2-size*(1.2*i+.95))});return content+'Q\n'});
  a.getObject().put('Lucid',this.doc.newString(JSON.stringify({...data,rect,color:data.color||'#c62828'})));return a;
 }
 add(index,data){return this.operation('개체 추가',()=>{const page=this.page(index);try{this.addOnPage(page,data);page.update();return this.info()}finally{page.destroy()}})}
 addOnPage(page,data){
  if(['text','stamp','footnote','endnote','marker','number'].includes(data.kind))return this.textAnnotation(page,data);
  const type={rectangle:'Square',ellipse:'Circle',line:'Line',arrow:'Line',highlight:'Highlight',underline:'Underline',strike:'StrikeOut',squiggly:'Squiggly',area:'Square',ink:'Ink',comment:'Text',image:'Stamp'}[data.kind];if(!type)throw Error('지원하지 않는 개체입니다.');
  const a=page.createAnnotation(type);a.setFlags(mupdf.PDFAnnotation.IS_PRINT);a.setAuthor(data.author||'Lucid Writer');a.setColor(rgb(data.color));if(a.hasBorder())a.setBorderWidth(data.kind==='area'?0:Number(data.width)||1.5);
  const rect=rawRect(data.rect);if(a.hasRect())a.setRect(rect);
  if(['line','arrow'].includes(data.kind)){a.setLine([data.rect[0],data.rect[1]],[data.rect[2],data.rect[3]]);if(data.kind==='arrow')a.setLineEndingStyles('None','ClosedArrow')}
  if(['highlight','underline','strike','squiggly'].includes(data.kind)){let quads=[];if(data.points?.length>1&&this.doc.hasPermission('copy')){const st=page.toStructuredText();try{quads=st.highlight(data.points[0],data.points.at(-1),500)}catch{}finally{st.destroy()}}a.setQuadPoints(quads.length?quads:[[rect[0],rect[1],rect[2],rect[1],rect[0],rect[3],rect[2],rect[3]]]);if(data.kind==='highlight')a.setOpacity(.35)}
  if(data.kind==='ink')a.setInkList([data.points]);
  if(data.kind==='area'){a.setInteriorColor(rgb(data.color));a.setOpacity(.35)}
  if(data.kind==='comment'){a.setContents(data.text||'');a.setIcon('Note')}
  if(data.kind==='image'){const im=new mupdf.Image(data.bytes);a.setStampImage(im);a.setRect(rect);im.destroy()}
  if(data.fill&&a.hasInteriorColor())a.setInteriorColor(rgb(data.fill));
  const {bytes,points,...meta}=data;a.getObject().put('Lucid',this.doc.newString(JSON.stringify(meta)));a.update();return a;
 }
 edit(index,id,changes){return this.operation('개체 수정',()=>{const page=this.page(index);try{const a=page.getAnnotations()[id];if(!a)throw Error('개체를 찾지 못했습니다.');this.change(page,a,changes);page.update();return this.info()}finally{page.destroy()}})}
 change(page,a,changes){
  if(a.getFlags()&(mupdf.PDFAnnotation.IS_READ_ONLY|mupdf.PDFAnnotation.IS_LOCKED))throw Error('잠긴 주석입니다.');const data=metadata(a);
  if(data&&['text','stamp','footnote','endnote','marker','number'].includes(data.kind)){this.textAnnotation(page,{...data,...changes});page.deleteAnnotation(a);return}
  if(changes.text!==undefined)a.setContents(changes.text);if(changes.color)a.setColor(rgb(changes.color));if(changes.author!==undefined&&a.hasAuthor())a.setAuthor(changes.author);
  if(changes.fill!==undefined&&a.hasInteriorColor())a.setInteriorColor(changes.fill?rgb(changes.fill):[]);if(changes.opacity!==undefined)a.setOpacity(Math.max(0,Math.min(100,changes.opacity))/100);
  if(a.hasBorder()){if(changes.width!==undefined)a.setBorderWidth(Math.max(0,Number(changes.width)||0));if(changes.dash!==undefined){a.clearBorderDash();a.setBorderStyle(changes.dash?'Dashed':'Solid');if(changes.dash)a.setBorderDashPattern([4,3])}}
  if(changes.ends&&a.hasLineEndingStyles())a.setLineEndingStyles(changes.ends[0],changes.ends[1]);
  if(changes.rect){const before=a.getBounds(),after=rawRect(changes.rect),sx=(after[2]-after[0])/(before[2]-before[0]||1),sy=(after[3]-after[1])/(before[3]-before[1]||1);if([0,1,2,3].some(i=>Math.abs(before[i]-after[i])>.6)){const point=([x,y])=>[after[0]+(x-before[0])*sx,after[1]+(y-before[1])*sy];if(a.hasLine()){const p=a.getLine().map(point);a.setLine(p[0],p[1])}else if(a.hasInkList())a.setInkList(a.getInkList().map(stroke=>stroke.map(point)));else if(a.hasQuadPoints())a.setQuadPoints(a.getQuadPoints().map(q=>{const out=[];for(let i=0;i<8;i+=2)out.push(...point([q[i],q[i+1]]));return out}));else if(a.hasVertices())a.setVertices(a.getVertices().map(point));else if(a.hasRect()){const r=a.getRect();a.setRect([...point([r[0],r[1]]),...point([r[2],r[3]])])}}}
  a.update();
 }
 delete(index,id){return this.operation('개체 삭제',()=>{const p=this.page(index);try{const a=p.getAnnotations()[id];if(!a)throw Error('개체를 찾지 못했습니다.');if(a.getFlags()&(mupdf.PDFAnnotation.IS_READ_ONLY|mupdf.PDFAnnotation.IS_LOCKED))throw Error('잠긴 주석입니다.');p.deleteAnnotation(a);return this.info()}finally{p.destroy()}})}
 replace(index,rect,text,size,scanned=false){return this.operation('본문 텍스트 수정',()=>{const p=this.page(index);try{const a=p.createAnnotation('Redact');a.setRect(rect);a.update();p.applyRedactions(false,scanned?2:0,0,0);if(text){const r=[rect[0],rect[1],Math.max(rect[2],rect[0]+80),Math.max(rect[3]+8,rect[1]+size*1.5+6)];this.textAnnotation(p,{kind:'text',rect:r,text,size,color:'#172333'})}p.update();return this.info()}finally{p.destroy()}},'edit')}
 redact(index,rect){return this.operation('선택 영역 지우기',()=>{const p=this.page(index);try{const a=p.createAnnotation('Redact');a.setRect(rect);a.update();p.applyRedactions(true,2,2,0);return this.info()}finally{p.destroy()}},'edit')}
 note(index,point,text,endnote=false){return this.operation(endnote?'미주 추가':'각주 추가',()=>{
  const p=this.page(index);let target=p,targetIndex=index;try{
   let number=1;for(let i=0;i<this.doc.countPages();i++){const pg=this.page(i);for(const a of pg.getAnnotations()){const d=metadata(a);if(d?.kind===(endnote?'endnote':'footnote'))number=Math.max(number,(d.number||0)+1)}pg.destroy()}
   let width=p.getBounds()[2]-p.getBounds()[0],height=p.getBounds()[3]-p.getBounds()[1];const lines=this.wrap(number+'. '+text,width-86,10),boxHeight=lines.length*13+10;if(boxHeight>height-110)throw Error('주석이 한 페이지보다 깁니다. 나누어 추가하세요.');let y=height-42-boxHeight;
   if(endnote){targetIndex=this.doc.countPages();this.doc.insertPage(-1,this.doc.addPage([0,0,595.28,841.89],0,{},''));target=this.page(targetIndex);this.textAnnotation(target,{kind:'text',rect:[40,30,555,60],text:'미주 '+number,size:16,color:'#172333'});y=85;width=595.28;}
   else {for(const a of p.getAnnotations())if(metadata(a)?.kind==='footnote')y=Math.min(y,a.getBounds()[1]-boxHeight-5);if(y<40)throw Error('페이지에 각주를 추가할 공간이 부족합니다. 미주를 사용하세요.')}
   const box=[40,y,width-40,y+boxHeight];this.textAnnotation(target,{kind:endnote?'endnote':'footnote',number,rect:box,text:number+'. '+text,size:10,color:'#172333'});
   const marker=[point[0],point[1],point[0]+30,point[1]+20];this.textAnnotation(p,{kind:'marker',number,rect:marker,text:'['+number+']',size:9,color:'#bb4b28'});
   p.createLink(marker,this.doc.formatLinkURI({type:'XYZ',page:targetIndex,x:40,y,zoom:0}));target.createLink([40,y,65,y+16],this.doc.formatLinkURI({type:'XYZ',page:index,x:point[0],y:point[1],zoom:0}));p.update();if(target!==p)target.update();return {...this.info(),targetPage:targetIndex};
  }finally{if(target!==p)target.destroy();p.destroy()}
 })}
 numbers({start=1,prefix='',position='bottom-center',from=0,to=this.doc.countPages()-1}){return this.operation('페이지 번호',()=>{const used=new Map();for(let i=from;i<=to;i++)this.shape(prefix+(start+i-from),10,'',used);this.fontPool={used,references:this.embedFonts(used)};try{for(let i=from;i<=Math.min(to,this.doc.countPages()-1);i++){const p=this.page(i);try{for(const a of [...p.getAnnotations()])if(metadata(a)?.kind==='number')p.deleteAnnotation(a);const b=p.getBounds(),w=b[2]-b[0],h=b[3]-b[1],y=position.startsWith('top')?20:h-34,x=position.endsWith('left')?28:position.endsWith('right')?w-92:w/2-30;this.textAnnotation(p,{kind:'number',rect:[x,y,x+90,y+22],text:prefix+(start+i-from),size:10,color:'#172333'})}finally{p.destroy()}}}finally{this.fontPool=null}this.doc.setPageLabels(from,'D',prefix,start);return this.info()})}
 pageAction(index,action,args={}){return this.operation('페이지 '+action,()=>{if(action==='blank')this.doc.insertPage(index+1,this.doc.addPage([0,0,595.28,841.89],0,{},''));else if(action==='delete'){if(this.doc.countPages()===1)throw Error('마지막 페이지는 삭제할 수 없습니다.');this.doc.deletePage(index)}else if(action==='rotate'||action==='rotate-left'){const p=this.doc.findPage(index),angle=p.getInheritable('Rotate').asNumber();p.put('Rotate',(angle+(action==='rotate'?90:270))%360)}else if(action==='move'){const order=Array.from({length:this.doc.countPages()},(_,i)=>i);const [v]=order.splice(index,1);order.splice(args.to,0,v);this.doc.rearrangePages(order)}else if(action==='crop'){const p=this.page(index);p.setPageBox('CropBox',args.rect);p.destroy()}return this.info()},'assemble')}
 merge(bytes,password=''){return this.operation('PDF 병합',()=>{const source=new mupdf.PDFDocument(bytes);try{if(source.needsPassword()&&!source.authenticatePassword(password))throw Error('PASSWORD_REQUIRED');if(!source.hasPermission('assemble'))throw Error('병합 권한이 없는 문서입니다.');const map=this.doc.newGraftMap();for(let i=0;i<source.countPages();i++)map.graftPage(-1,source,i);map.destroy();return this.info()}finally{source.destroy()}},'assemble')}
 ocrLayer(index,lines){return this.operation('OCR 검색 텍스트 추가',()=>{
  const p=this.page(index);try{const obj=p.getObject(),resources=this.doc.newDictionary(),old=obj.getInheritable('Resources');old.forEach((v,k)=>resources.put(k,v));const fonts=this.doc.newDictionary(),oldFonts=resources.get('Font');if(!oldFonts.isNull())oldFonts.forEach((v,k)=>fonts.put(k,v));fonts.put('LucidOCR',this.doc.addFont(this.font));resources.put('Font',fonts);obj.put('Resources',resources);
   const transform=mupdf.Matrix.invert(p.getTransform());let content='q '+transform.map(num).join(' ')+' cm\n';
   for(const line of lines){const r=line.rect,size=Math.max(5,r[3]-r[1]);let hex='',advance=0;for(const ch of line.text){const gid=this.font.encodeCharacter(ch);hex+=gid.toString(16).padStart(4,'0');advance+=this.font.advanceGlyph(gid)}const sx=(r[2]-r[0])/(advance||1);content+=`BT /LucidOCR 1 Tf 3 Tr ${num(sx)} 0 0 ${num(-size)} ${num(r[0])} ${num(r[1]+size*.83)} Tm <${hex}> Tj ET\n`}
   content+='Q\n';const existing=obj.get('Contents'),arr=this.doc.newArray();if(existing.isArray())existing.forEach(v=>arr.push(v));else if(!existing.isNull())arr.push(existing);arr.push(this.doc.addStream(content,{}));obj.put('Contents',arr);p.update();return this.info();
  }finally{p.destroy()}
 },'edit')}
 forms(index){const p=this.page(index);try{return p.getWidgets().filter(w=>!w.isPushButton()).map((w,i)=>({id:i,name:w.getName(),value:w.getValue(),readonly:w.isReadOnly()||!this.doc.hasPermission('form'),type:w.isCheckbox()?'checkbox':w.isRadioButton()?'radio':w.isChoice()?'choice':w.isText()?'text':'unsupported',options:w.isChoice()?w.getOptions():[],password:w.isPassword()}))}finally{p.destroy()}}
 fillForms(index,values){return this.operation('양식 입력',()=>{const p=this.page(index);try{const widgets=p.getWidgets().filter(w=>!w.isPushButton());for(const f of values){const w=widgets[f.id];if(!w||w.isReadOnly())continue;let ok=1;if(w.isText())ok=w.setTextValue(String(f.value));else if(w.isChoice())ok=w.setChoiceValue(String(f.value));else if(w.isCheckbox()||w.isRadioButton()){if((w.getValue()!=='Off')!==!!f.checked)ok=w.toggle()}if(!ok)throw Error('양식 값을 적용하지 못했습니다: '+w.getName());w.update()}p.update();return this.info()}finally{p.destroy()}},'form')}
 search(query){if(!query)return [];if(!this.doc.hasPermission('copy'))throw Error('이 문서는 텍스트 추출을 허용하지 않습니다.');const out=[];for(let i=0;i<this.doc.countPages();i++){const p=this.page(i);try{const found=p.search(query);for(const quads of found)out.push({page:i,quads});for(const a of p.getAnnotations()){if(a.getType()!=='FreeText'||a.getFlags()&(mupdf.PDFAnnotation.IS_HIDDEN|mupdf.PDFAnnotation.IS_INVISIBLE))continue;const list=a.toDisplayList();try{for(const quads of list.search(query))out.push({page:i,quads})}finally{list.destroy()}}}finally{p.destroy()}}return out}
 text(){if(!this.doc.hasPermission('copy'))throw Error('이 문서는 텍스트 추출을 허용하지 않습니다.');let text='';for(let i=0;i<this.doc.countPages();i++){const p=this.page(i);try{text+=this.lines(p).map(l=>l.text).join('\n')+'\n'}finally{p.destroy()}}return text}
 undo(){if(this.doc.canUndo())this.doc.undo();this.modified=true;return this.info()}
 redo(){if(this.doc.canRedo())this.doc.redo();this.modified=true;return this.info()}
 manuscript({text='',title='원고지',columns=20,rows=10}){
  if(columns!==20||![10,20].includes(rows)||text.length>50000)throw Error('원고지 규격 또는 원고 길이를 확인하세요.');
  const original=this.doc,modified=this.modified,encrypted=this.encrypted;const doc=new mupdf.PDFDocument();this.doc=doc;this.encrypted=false;
  try{const pages=manuscriptPages(text,columns,rows);
   const font=doc.addFont(this.font),size=24,x0=57.6,y0=130;
   for(let n=0;n<pages.length;n++){let content='q 1 0 0 -1 0 841.89 cm 0.72 0.34 0.26 RG 0.5 w\n';for(let c=0;c<=columns;c++)content+=`${x0+c*size} ${y0} m ${x0+c*size} ${y0+rows*size} l S\n`;for(let r=0;r<=rows;r++)content+=`${x0} ${y0+r*size} m ${x0+columns*size} ${y0+r*size} l S\n`;content+='0.13 0.15 0.18 rg\n';for(let i=0;i<pages[n].length;i++){const ch=pages[n][i];if(!ch)continue;const gid=this.font.encodeCharacter(ch);if(!gid&&ch.trim())throw Error('원고지 글꼴에 없는 문자입니다: '+ch);const x=x0+(i%columns)*size+(size-this.font.advanceGlyph(gid)*14)/2,y=y0+Math.floor(i/columns)*size+18;content+=`BT /F0 1 Tf 14 0 0 -14 ${num(x)} ${num(y)} Tm <${gid.toString(16).padStart(4,'0')}> Tj ET\n`}for(const [label,x,y,size] of [[title,57,70,17],[String(n+1),285,794,10]]){let hex='';for(const ch of label)hex+=this.font.encodeCharacter(ch).toString(16).padStart(4,'0');content+=`BT /F0 1 Tf ${size} 0 0 ${-size} ${x} ${y} Tm <${hex}> Tj ET\n`}content+='Q';doc.insertPage(-1,doc.addPage([0,0,595.28,841.89],0,{Font:{F0:font}},content))}
   const buffer=doc.saveToBuffer('compress,garbage=4'),bytes=new Uint8Array(buffer.asUint8Array());buffer.destroy();return bytes;
  }finally{doc.destroy();this.doc=original;this.modified=modified;this.encrypted=encrypted}
 }
 // Saving with garbage collection renumbers a document's objects. Doing that to the open document breaks its undo history
 // and can lose recently added content, so the open document is written out as it is and the copy is what gets compacted.
 compact(document,options={},password=''){
  const save=(target,settings)=>{const buffer=target.saveToBuffer(settings);try{return new Uint8Array(buffer.asUint8Array())}finally{buffer.destroy()}};
  const copy=new mupdf.PDFDocument(save(document,{encrypt:'keep'}));
  try{if(copy.needsPassword()&&!copy.authenticatePassword(password))throw Error('PDF 암호를 다시 확인하지 못했습니다. 문서를 다시 열어 주세요.');return save(copy,{compress:true,garbage:4,encrypt:'keep',...options})}finally{copy.destroy()}
 }
 export(security={}){
  const options={},limit=value=>{if(new TextEncoder().encode(value).length>127)throw Error('PDF 암호는 UTF-8 기준 127바이트 이하여야 합니다.');return value};
  if(!this.owner&&(security.removePassword||security.password||security.ownerPassword))throw Error('이 문서의 보안을 바꾸려면 권한 암호가 필요합니다. ‘문서 보안’에서 권한 암호를 확인하세요.');
  if(security.removePassword)options.encrypt='none';
  else if(security.password||security.ownerPassword){options.encrypt=security.method||'aes-256';options['user-password']=limit(security.password||'');options['owner-password']=limit(security.ownerPassword||security.password);options.permissions=security.permissions??-4}
  const bytes=this.compact(this.doc,options,this.password);
  const check=new mupdf.PDFDocument(bytes);
  try{const locked=check.needsPassword(),key=security.password||security.ownerPassword||(security.removePassword?'':this.password);if(locked&&!check.authenticatePassword(key||''))throw Error('PDF 암호 검증에 실패했습니다.');if(check.countPages()!==this.doc.countPages())throw Error('PDF 재열기 검사에 실패했습니다.')}finally{check.destroy()}
  return bytes;
 }
}
installPageTools(PDFEngine,mupdf,metadata);
installMarks(PDFEngine,mupdf,metadata);
installExtras(PDFEngine,mupdf,metadata);
