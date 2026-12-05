export const VERSION=1;
export const uid=()=>globalThis.crypto.randomUUID?.()||Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
export const clamp=(n,a,b)=>Math.max(a,Math.min(b,Number(n)||0));
export const frame=(s,fps)=>Math.round(s*fps);
export const clone=x=>JSON.parse(JSON.stringify(x));
export function newSequence(name='Sequence 01',width=1920,height=1080,fps=30){return {id:uid(),name,width,height,fps,sampleRate:48000,background:'#000000',in:0,out:null,markers:[],tracks:[...['V3','V2','V1'].map(id=>({id,kind:'video',name:id,locked:false,hidden:false})),...['A1','A2','A3'].map(id=>({id,kind:'audio',name:id,locked:false,mute:false,solo:false,gain:0}))],clips:[]};}
export function newProject(name='Untitled project'){const s=newSequence();return {format:'lucid-cut',version:VERSION,name,media:[],bins:['Footage','Audio','Graphics'],sequences:[s],active:s.id,notes:[],created:new Date().toISOString()};}
export const active=p=>p.sequences.find(s=>s.id===p.active)||p.sequences[0];
export const end=s=>Math.max(1,...s.clips.map(c=>c.start+c.duration));
export const defaults=()=>({x:0,y:0,scale:100,rotation:0,opacity:100,exposure:0,saturation:100,temperature:0,blur:0,cropLeft:0,cropRight:0,cropTop:0,cropBottom:0,gain:0,pan:0,fadeIn:0,fadeOut:0,audioFadeIn:0,audioFadeOut:0,keyColor:null,keySimilarity:.12,keyBlend:.08,keyframes:{},uniform:true,scaleW:100,blend:'normal',mask:null,keepPitch:true});
export function clipFor(media,track,start,duration,sourceIn=0){return {id:uid(),mediaId:media.id,name:media.name,type:track.startsWith('A')?'audio':media.kind==='image'?'image':'video',track,start:Math.max(0,Math.round(start)),duration:Math.max(1,Math.round(duration)),sourceIn:Math.max(0,sourceIn),speed:1,reverse:false,enabled:true,linked:null,...defaults()};}
// Clip types drawn by Lucid Cut itself (no media file), keyable properties, easing curves,
// blend modes (FFmpeg blend + canvas composite names) and mask shapes.
export const GENERATED=['title','color','shape','adjust'];
export const KEYABLE=['x','y','opacity','gain','scale','scaleW','rotation'];
export const EASES=['linear','hold','in','out','inout'];
export const BLENDS=['normal','multiply','screen','overlay','darken','lighten','difference','exclusion','softlight','hardlight','colordodge','colorburn','addition'];
export const MASKS=['rectangle','ellipse','diamond','star','heart','split','bars'];
export function ease(kind,u){u=clamp(u,0,1);return kind==='hold'?0:kind==='in'?u*u:kind==='out'?1-(1-u)*(1-u):kind==='inout'?u*u*(3-2*u):u;}
export function validate(p){
 if(!p||p.format!=='lucid-cut'||p.version!==VERSION||!Array.isArray(p.media)||!Array.isArray(p.sequences)||!p.sequences.length)throw Error('This is not a supported Lucid Cut project.');

 const finite=(n,min,max,label)=>{if(!Number.isFinite(n)||n<min||n>max)throw Error('Invalid '+label);};
 const ids=new Set();for(const m of p.media){if(typeof m.id!=='string'||ids.has(m.id))throw Error('Duplicate media ID');ids.add(m.id);if(typeof m.path!=='string'||m.path.length>32768)throw Error('Invalid media path');finite(m.duration,0,Number.MAX_SAFE_INTEGER,'media duration');}
 for(const s of p.sequences){finite(s.width,16,Number.MAX_SAFE_INTEGER,'sequence width');finite(s.height,16,Number.MAX_SAFE_INTEGER,'sequence height');finite(s.fps,1,Number.MAX_SAFE_INTEGER,'frame rate');if(s.width%2||s.height%2)throw Error('Sequence dimensions must be even.');if(!Array.isArray(s.tracks)||!Array.isArray(s.clips))throw Error('Too many tracks or clips.');const tracks=new Map(s.tracks.map(t=>[t.id,t]));if(tracks.size!==s.tracks.length)throw Error('Duplicate track IDs');
  for(const c of s.clips){if(!tracks.has(c.track))throw Error('Clip track missing');finite(c.start,0,Number.MAX_SAFE_INTEGER,'clip position');finite(c.duration,1,Number.MAX_SAFE_INTEGER,'clip duration');if(!Number.isInteger(c.start)||!Number.isInteger(c.duration))throw Error('Clip positions must be whole frames.');if(!GENERATED.includes(c.type)&&!ids.has(c.mediaId))throw Error('Media reference missing');finite(c.sourceIn,0,Number.MAX_SAFE_INTEGER,'source in');finite(c.speed,.1,16,'speed');for(const [key,min,max]of [['x',-Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER],['y',-Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER],['scale',1,800],['rotation',-360,360],['opacity',0,100],['exposure',-5,5],['saturation',0,300],['temperature',-100,100],['blur',0,50],['gain',-60,24],['pan',-1,1],['scaleW',1,800]])finite(c[key]??defaults()[key],min,max,key);if(c.blend!=null&&!BLENDS.includes(c.blend))throw Error('Invalid blend mode');if(c.mask&&(typeof c.mask!=='object'||!MASKS.includes(c.mask.type)))throw Error('Invalid mask');if(c.mask)for(const [key,min,max]of [['cx',-100,200],['cy',-100,200],['w',0,400],['h',0,400],['feather',0,100]])finite(Number(c.mask[key]??50),min,max,'mask '+key);if(c.delogo){if(typeof c.delogo!=='object')throw Error('Invalid watermark region');for(const key of ['x','y','w','h','strength'])finite(Number(c.delogo[key]??0),0,100,'watermark '+key);}if(c.bgFill!=null&&!['none','blur'].includes(c.bgFill))throw Error('Invalid background fill');for(const key of ['cropLeft','cropRight','cropTop','cropBottom'])finite(c[key]||0,0,45,key);for(const key of ['fadeIn','fadeOut','audioFadeIn','audioFadeOut'])finite(c[key]||0,0,c.duration/s.fps,key);for(const [key,points]of Object.entries(c.keyframes||{})){if(!KEYABLE.includes(key)||!Array.isArray(points))throw Error('Invalid keyframes');for(const k of points){finite(k.time,0,Number.MAX_SAFE_INTEGER,'keyframe time');finite(k.value,-Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER,'keyframe value');if(k.ease!=null&&!EASES.includes(k.ease))throw Error('Invalid keyframe easing');}}}
 }
 return p;
}
export function assertUnlocked(s,c){if(s.tracks.find(t=>t.id===c.track)?.locked)throw Error('The track is locked.');}
export function selectedGroup(s,id,linked=true){const c=s.clips.find(c=>c.id===id);return c?s.clips.filter(x=>x.id===id||linked&&c.linked&&x.linked===c.linked):[];}
export function splitAt(s,at,ids=null){const out=[],links=new Map();for(const c of [...s.clips]){if(ids&&!ids.includes(c.id)||at<=c.start||at>=c.start+c.duration||s.tracks.find(t=>t.id===c.track)?.locked)continue;const before=at-c.start,right=clone(c);right.id=uid();right.start=at;right.duration=c.duration-before;if(c.reverse)c.sourceIn+=right.duration/s.fps*c.speed;else right.sourceIn+=before/s.fps*c.speed;c.duration=before;if(c.linked){if(!links.has(c.linked))links.set(c.linked,uid());right.linked=links.get(c.linked);}for(const key of Object.keys(c.keyframes||{})){const points=c.keyframes[key];const atSec=before/s.fps,v=keyValue(right,key,atSec);c.keyframes[key]=[...points.filter(k=>k.time<atSec),{time:atSec,value:v}];right.keyframes[key]=[{time:0,value:v},...points.filter(k=>k.time>atSec).map(k=>({time:k.time-atSec,value:k.value}))];}for(const x of [c,right]){x.fadeIn=Math.min(x.fadeIn,x.duration/s.fps);x.fadeOut=Math.min(x.fadeOut,x.duration/s.fps);x.audioFadeIn=Math.min(x.audioFadeIn,x.duration/s.fps);x.audioFadeOut=Math.min(x.audioFadeOut,x.duration/s.fps);}s.clips.push(right);out.push(right.id);}return out;}
export function removeClips(s,ids,ripple=false){const cuts=s.clips.filter(c=>ids.includes(c.id));for(const c of cuts)assertUnlocked(s,c);if(!cuts.length)return;const a=Math.min(...cuts.map(c=>c.start)),b=Math.max(...cuts.map(c=>c.start+c.duration));s.clips=s.clips.filter(c=>!ids.includes(c.id));if(ripple){for(const c of s.clips)if(c.start>=b&&!s.tracks.find(t=>t.id===c.track)?.locked)c.start-=b-a;}}
export function trimClip(s,c,edge,delta,media){assertUnlocked(s,c);delta=Math.round(delta);const limit=media&&media.kind!=='image'?media.duration:Number.MAX_SAFE_INTEGER,sourceEnd=c.sourceIn+c.duration/s.fps*c.speed;if(edge==='in'){const available=c.reverse?Math.floor((limit-sourceEnd)*s.fps/c.speed):Math.floor(c.sourceIn*s.fps/c.speed);delta=clamp(delta,Math.max(-available,-c.start),c.duration-1);c.start+=delta;c.duration-=delta;if(!c.reverse)c.sourceIn+=delta/s.fps*c.speed;}else{const available=c.reverse?Math.floor(c.sourceIn*s.fps/c.speed):Math.floor((limit-sourceEnd)*s.fps/c.speed);delta=clamp(delta,1-c.duration,Math.max(0,available));c.duration+=delta;if(c.reverse)c.sourceIn=Math.max(0,c.sourceIn-delta/s.fps*c.speed);}for(const k of ['fadeIn','fadeOut','audioFadeIn','audioFadeOut'])c[k]=Math.min(c[k]||0,c.duration/s.fps);return delta;}
export function insertClip(s,c,mode='overwrite'){const tr=s.tracks.find(t=>t.id===c.track);if(!tr||tr.locked)throw Error('Choose an unlocked target track.');if(mode==='insert'){splitAt(s,c.start);for(const old of s.clips)if(old.start>=c.start&&!s.tracks.find(t=>t.id===old.track)?.locked)old.start+=c.duration;}else if(mode==='overwrite'){const ids=s.clips.filter(x=>x.track===c.track).map(x=>x.id);splitAt(s,c.start,ids);splitAt(s,c.start+c.duration,s.clips.filter(x=>x.track===c.track).map(x=>x.id));s.clips=s.clips.filter(x=>x.track!==c.track||x.start<c.start||x.start>=c.start+c.duration);}s.clips.push(c);}
export function keyValue(c,key,time){const pts=(c.keyframes?.[key]||[]).slice().sort((a,b)=>a.time-b.time);if(!pts.length)return c[key];if(time<=pts[0].time)return pts[0].value;for(let i=1;i<pts.length;i++)if(time<=pts[i].time){const a=pts[i-1],b=pts[i];return a.value+(b.value-a.value)*ease(a.ease,(time-a.time)/(b.time-a.time||1));}return pts.at(-1).value;}
export function timecode(f,fps){const base=Math.round(fps),n=Math.max(0,Math.round(f)),ff=n%base,ss=Math.floor(n/base)%60,mm=Math.floor(n/base/60)%60,hh=Math.floor(n/base/3600);return [hh,mm,ss,ff].map(n=>String(n).padStart(2,'0')).join(':');}
export function srt(p){const s=active(p);const time=f=>{const ms=Math.round(f/s.fps*1000),sec=Math.floor(ms/1000);return [Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(n=>String(n).padStart(2,'0')).join(':')+','+String(ms%1000).padStart(3,'0')};return s.clips.filter(c=>c.type==='title'&&c.caption).sort((a,b)=>a.start-b.start).map((c,i)=>`${i+1}\n${time(c.start)} --> ${time(c.start+c.duration)}\n${c.text}\n`).join('\n');}
export function parseSRT(text,s){const items=[];for(const block of text.replace(/\r/g,'').trim().split(/\n\s*\n/)){const lines=block.split('\n'),ix=lines.findIndex(l=>l.includes('-->'));if(ix<0)continue;const parse=t=>{const m=t.trim().match(/^(\d+):(\d+):(\d+)[,.](\d+)/);return m?(Number(m[1])*3600+Number(m[2])*60+Number(m[3])+Number('0.'+m[4])):NaN};const [a,b]=lines[ix].split('-->').map(parse);if(!Number.isFinite(a)||b<=a)continue;items.push({id:uid(),type:'title',name:'Caption',text:lines.slice(ix+1).join('\n').replace(/<[^>]*>/g,''),caption:true,track:s.tracks.find(t=>t.kind==='video'&&!t.locked)?.id,start:frame(a,s.fps),duration:Math.max(1,frame(b-a,s.fps)),sourceIn:0,speed:1,enabled:true,font:'Arial',fontSize:48,color:'#ffffff',boxColor:'#000000',boxOpacity:65,align:'center',textY:88,...defaults()});}return items;}

// ---- Captions, markers and range edits added in Lucid Studio 1.2 -------------------------------
// WebVTT uses a header line and "." before milliseconds; hours may be left out of short timestamps.
export function vtt(p){const body=srt(p).replace(/(\d\d:\d\d:\d\d),(\d{3})/g,'$1.$2').replace(/^\d+\n(?=\d\d:\d\d:\d\d\.)/gm,'');return 'WEBVTT\n\n'+body;}
export function parseCaptions(text,s){
 const clean=String(text).replace(/^\uFEFF/,'').replace(/\r/g,'');
 if(!/^WEBVTT/.test(clean))return parseSRT(clean,s);
 const cues=clean.split(/\n\s*\n/).filter(block=>block.includes('-->')&&!/^(NOTE|STYLE|REGION)\b/.test(block)).map(block=>block.split('\n').map(line=>{
  if(!line.includes('-->'))return line;
  const full=stamp=>{const parts=stamp.trim().split(/\s+/)[0].split(':');return (parts.length===2?'00:':'')+parts.join(':')};   // also drops cue settings after the end time
  const [from,to]=line.split('-->');return full(from)+' --> '+full(to);
 }).join('\n'));
 return parseSRT(cues.join('\n\n'),s);
}
export function markersCSV(s){
 const cell=v=>'"'+String(v??'').replaceAll('"','""')+'"';
 const rows=[...s.markers].sort((a,b)=>a.frame-b.frame).map(k=>[cell(k.name),timecode(k.frame,s.fps),timecode(k.frame+(k.duration||0),s.fps),k.duration||0,cell(k.color),cell(k.comment)].join(','));
 return ['Name,In,Out,Duration (frames),Colour,Comment',...rows].join('\r\n');
}
// Lift removes everything between two frames and leaves the gap; Extract also closes it.
// Clips on locked tracks are left alone, and in an extract nothing on a locked track moves.
export function liftRange(s,from,to,ripple=false){
 from=Math.round(from);to=Math.round(to);if(!(to>from))throw Error('Mark an In and an Out point first.');
 splitAt(s,from);splitAt(s,to);
 const locked=new Set(s.tracks.filter(t=>t.locked).map(t=>t.id));
 const gone=s.clips.filter(c=>!locked.has(c.track)&&c.start>=from&&c.start+c.duration<=to).map(c=>c.id);
 s.clips=s.clips.filter(c=>!gone.includes(c.id));
 if(ripple){const shift=to-from;for(const c of s.clips)if(!locked.has(c.track)&&c.start>=to)c.start-=shift;s.markers=s.markers.filter(k=>k.frame<from||k.frame>=to);for(const k of s.markers)if(k.frame>=to)k.frame-=shift;}
 return gone.length;
}
// Move clips by whole frames; refuses to overlap neighbours or pass the sequence start.
export function nudgeClips(s,ids,delta){
 const moving=s.clips.filter(c=>ids.includes(c.id));if(!moving.length)return 0;
 for(const c of moving){assertUnlocked(s,c);if(c.start+delta<0)throw Error('The clip is already at the start of the sequence.');}
 for(const c of moving){const a=c.start+delta,b=a+c.duration;if(s.clips.some(o=>o.track===c.track&&!ids.includes(o.id)&&o.start<b&&o.start+o.duration>a))throw Error('There is no room to nudge: another clip is in the way.');}
 for(const c of moving)c.start+=delta;return moving.length;
}
// One-click keyframe animations. Times are seconds from the clip start; values use the clip's own units.
export const ANIMATIONS=[['fade','Fade in and out'],['zoom-in','Slow zoom in'],['zoom-out','Slow zoom out'],['slide-left','Slide in from the left'],['slide-right','Slide in from the right'],['rise','Rise and settle'],['pop','Pop in'],['none','Remove animation keyframes']];
export function animate(c,kind,fps,width=1920){
 if(c.type==='audio')throw Error('Animation presets apply to video, image, title and shape clips.');
 const length=c.duration/fps,edge=Math.min(1,length/3),k=(time,value,ease='inout')=>({time,value,ease});
 const keys={...(c.keyframes||{})};for(const key of ['x','y','opacity','scale','scaleW','rotation'])delete keys[key];
 const scale=c.scale??100,x=c.x??0,y=c.y??0,opacity=c.opacity??100;
 if(kind==='fade')keys.opacity=[k(0,0,'out'),k(edge,opacity),k(length-edge,opacity,'in'),k(length,0)];
 else if(kind==='zoom-in')keys.scale=[k(0,scale,'linear'),k(length,scale*1.15)];
 else if(kind==='zoom-out')keys.scale=[k(0,scale*1.15,'linear'),k(length,scale)];
 else if(kind==='slide-left'||kind==='slide-right'){keys.x=[k(0,x+(kind==='slide-left'?-width:width),'out'),k(edge,x)];keys.opacity=[k(0,0,'out'),k(edge/2,opacity)];}
 else if(kind==='rise'){keys.y=[k(0,y+80,'out'),k(edge,y)];keys.opacity=[k(0,0,'out'),k(edge,opacity)];}
 else if(kind==='pop'){const quick=Math.min(.4,length/2);keys.scale=[k(0,scale*.6,'out'),k(quick*.7,scale*1.08,'inout'),k(quick,scale)];keys.opacity=[k(0,0,'out'),k(quick*.5,opacity)];}
 else if(kind!=='none')throw Error('Unknown animation preset.');
 if(keys.scale&&c.uniform!==false)keys.scaleW=keys.scale.map(point=>({...point}));
 c.keyframes=keys;return c;
}
