const fs=require('node:fs/promises'),path=require('node:path'),{spawn}=require('node:child_process');
const n=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
const num=v=>Number(v).toFixed(6).replace(/0+$/,'').replace(/\.$/,'')||'0';
const even=v=>Math.max(2,Math.round(v/2)*2);
// Keyframe easing (apps/cut/model.mjs ease()) as FFmpeg expressions of the segment progress u.
const EASE={linear:u=>u,hold:()=>'0',in:u=>`pow(${u},2)`,out:u=>`(1-pow(1-${u},2))`,inout:u=>`(pow(${u},2)*(3-2*${u}))`};
function expression(c,key,fallback,offset=0){const pts=(c.keyframes?.[key]||[]).slice().sort((a,b)=>a.time-b.time);if(!pts.length)return num(n(c[key],fallback));let e=num(pts.at(-1).value);for(let i=pts.length-2;i>=0;i--){const a=pts[i],b=pts[i+1],dt=b.time-a.time;if(dt<=0)continue;const u=`((t-${num(offset+a.time)})/${num(dt)})`;const line=`${num(a.value)}+(${num(b.value-a.value)})*${(EASE[a.ease]||EASE.linear)(u)}`;e=`if(lt(t,${num(offset+b.time)}),${line},${e})`;}return `if(lt(t,${num(offset+pts[0].time)}),${num(pts[0].value)},${e})`;}
const keyed=(c,key)=>!!c.keyframes?.[key]?.length;
const largest=(c,key,fallback)=>Math.max(Math.abs(n(c[key],fallback)),...(c.keyframes?.[key]||[]).map(k=>Math.abs(k.value)));
function audioTempo(speed){const f=[];while(speed>2){f.push('atempo=2');speed/=2;}while(speed<.5){f.push('atempo=0.5');speed*=2;}f.push('atempo='+num(speed));return f;}
// Blend modes: FFmpeg blend mode, whether the layer is blend's first input, and the layer colour that
// leaves the base unchanged (the layer is laid on it, so transparent areas do not affect the base).
const BLEND={multiply:['multiply',0,'white'],screen:['screen',0,'black'],overlay:['overlay',0,'0x808080'],darken:['darken',0,'white'],lighten:['lighten',0,'black'],difference:['difference',0,'black'],exclusion:['exclusion',0,'black'],softlight:['softlight',0,'0x808080'],hardlight:['hardlight',0,'0x808080'],colordodge:['dodge',1,'black'],colorburn:['burn',1,'white'],addition:['addition',0,'black']};
const RASTER=['title','shape'];
// Size of a clip scaled to fit the frame at 100 % (after crop); the Program monitor uses the same rule.
function fitSize(c,media,W,H){const vw=RASTER.includes(c.type)||c.type==='color'||!media?.width?W:media.width,vh=RASTER.includes(c.type)||c.type==='color'||!media?.height?H:media.height,sw=vw*(1-n(c.cropLeft)/100-n(c.cropRight)/100),sh=vh*(1-n(c.cropTop)/100-n(c.cropBottom)/100),f=Math.min(W/sw,H/sh);return [even(sw*f),even(sh*f)];}
function colorFx(c){const f=[];if(c.exposure||c.temperature){const k=2**n(c.exposure),warm=n(c.temperature)/500;f.push(`lutrgb=r='clip(val*${num(k*(1+warm))},0,255)':g='clip(val*${num(k)},0,255)':b='clip(val*${num(k*(1-warm))},0,255)'`);}if(n(c.saturation,100)!==100)f.push('hue=s='+num(n(c.saturation,100)/100));if(c.blur)f.push('gblur=sigma='+num(c.blur));return f;}
function alphaFx(c,d,opacity=true){const f=[];if(opacity){if(c.keyframes?.opacity?.length){const e=expression(c,'opacity',100);f.push(`geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*(${e.replace(/\bt\b/g,'T')})/100'`);}else if(n(c.opacity,100)!==100)f.push('colorchannelmixer=aa='+num(n(c.opacity,100)/100));}if(c.fadeIn)f.push(`fade=t=in:st=0:d=${num(c.fadeIn)}:alpha=1`);if(c.fadeOut)f.push(`fade=t=out:st=${num(Math.max(0,d-c.fadeOut))}:d=${num(c.fadeOut)}:alpha=1`);return f;}
const QUALITY={high:0,medium:1,low:2};
function makePlan(project,seq,{resolve,titleFiles={},format='h264',encoder='libopenh264',output,start=0,end=null,quality=18,fps:outFps=null,size=1,audio:withAudio=true,has={}}={}){
 const fps=seq.fps,frames=Math.max(1,...seq.clips.map(c=>c.start+c.duration)),duration=frames/fps,W=seq.width,H=seq.height;
 const inputs=[],filters=[`color=c=${/^#[0-9a-f]{6}$/i.test(seq.background)?'0x'+seq.background.slice(1):'black'}:s=${W}x${H}:r=${num(fps)}:d=${num(duration)},format=rgba[base]`];let input=0,base='base',serial=0;const audio=[];
 const tracks=seq.tracks.filter(t=>t.kind==='video').slice().reverse(),ordered=tracks.flatMap(t=>t.hidden?[]:seq.clips.filter(c=>c.track===t.id&&c.enabled!==false).sort((a,b)=>a.start-b.start));
 const solo=seq.tracks.some(t=>t.kind==='audio'&&t.solo);
 const still=file=>{inputs.push('-loop','1','-framerate',num(fps),'-t',num(file.d),'-protocol_whitelist','file,pipe','-i',file.path);return input++;};
 const maskInput=(c,d,w,h)=>{const file=titleFiles['mask:'+c.id];if(!file)throw Error('Mask raster missing: '+c.name);return `[${still({path:file,d})}:v]scale=${w}:${h},format=gbrap`;};
 for(const c of ordered){const id=serial++,d=c.duration/fps,at=c.start/fps,media=project.media.find(m=>m.id===c.mediaId),label='v'+id,enable=`enable='gte(t,${num(at)})*lt(t,${num(at+d)})'`;let chain=[],part=0;
  // Ends the current chain at a new label so the next step can use it with other streams.
  const cut=()=>{const l=`c${id}_${part++}`;filters.push(chain.join(',')+`[${l}]`);chain=[];return l;};
  if(c.type==='adjust'){// Adjustment layer: its effects apply to everything composited below it.
   const fx=colorFx(c),a='adj'+id;if(!fx.length&&!c.mask&&!c.keyframes?.opacity?.length&&n(c.opacity,100)===100)continue;
   filters.push(`[${base}]split[${a}a][${a}b]`);chain=[`[${a}b]trim=start=${num(at)}:duration=${num(d)}`,'setpts=PTS-STARTPTS',...fx,'format=rgba'];
   if(c.mask){const l=cut();filters.push(maskInput(c,d,W,H)+`[${a}m]`,`[${l}]format=gbrap[${a}g]`);chain=[`[${a}g][${a}m]blend=c3_mode=multiply:shortest=1`,'format=rgba'];}
   chain.push(...alphaFx(c,d),`setpts=PTS-STARTPTS+${num(at)}/TB`);filters.push(chain.join(',')+`[${a}fx]`,`[${a}a][${a}fx]overlay=0:0:${enable}:eof_action=pass:repeatlast=0:format=auto[mix${id}]`);base='mix'+id;continue;
  }
  const generated=RASTER.includes(c.type)||c.type==='color';
  if(c.type==='color'){const color=/^#[0-9a-f]{6}$/i.test(c.color)?'0x'+c.color.slice(1):'black';chain=[`color=c=${color}:s=${W}x${H}:r=${num(fps)}:d=${num(d)}`];}
  else {const raster=RASTER.includes(c.type),file=raster?titleFiles[c.id]:resolve(media);if(!file)throw Error(raster?'Title raster missing: '+c.name:'Media offline: '+c.name);const isStill=raster||media.kind==='image';inputs.push(...(isStill?['-loop','1','-framerate',num(fps)]:['-ss',num(c.sourceIn)]),'-t',num(d*(isStill?1:c.speed)),'-protocol_whitelist','file,pipe','-i',file);chain=[`[${input++}:v]setpts=PTS-STARTPTS`];if(c.reverse&&!isStill)chain.push('reverse');if(!isStill&&c.speed!==1)chain.push(`setpts=PTS/${num(c.speed)}`);chain.push(`fps=${num(fps)}`);}
  // Watermark removal on the source frame: FFmpeg delogo where the build has it, otherwise a blurred patch.
  if(c.delogo&&!generated){const g=c.delogo,fx=M=>Math.max(0,Math.min(100,n(g[M])))/100,[x0,y0,w0,h0]=['x','y','w','h'].map(fx);
   if(has.delogo&&media?.width&&media?.height){const X=Math.max(1,Math.round(media.width*x0)),Y=Math.max(1,Math.round(media.height*y0)),Wd=Math.max(2,Math.min(media.width-X-1,Math.round(media.width*w0))),Hd=Math.max(2,Math.min(media.height-Y-1,Math.round(media.height*h0)));chain.push(`delogo=x=${X}:y=${Y}:w=${Wd}:h=${Hd}`);}
   else if(w0>0&&h0>0){chain.push('format=rgba');const l=cut();filters.push(`[${l}]split[${l}a][${l}b]`,`[${l}b]crop=w=iw*${num(w0)}:h=ih*${num(h0)}:x=iw*${num(x0)}:y=ih*${num(y0)},gblur=sigma=${num(Math.max(1,n(g.strength,12)))}[${l}c]`);chain=[`[${l}a][${l}c]overlay=x=main_w*${num(x0)}:y=main_h*${num(y0)}`];}
  }
  // Blurred, frame-filling copy of the clip behind it (vertical video on a horizontal sequence and vice versa).
  let behind=null;if(c.bgFill==='blur'&&!generated){const l=cut();filters.push(`[${l}]split[${l}f][${l}g]`,`[${l}g]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,gblur=sigma=${num(Math.max(4,H/1080*40))},format=rgba,${[...alphaFx(c,d,false),`trim=duration=${num(d)}`,`setpts=PTS-STARTPTS+${num(at)}/TB`].join(',')}[${l}bg]`);behind=l+'bg';chain=[`[${l}f]null`];}
  const l=n(c.cropLeft)/100,r=n(c.cropRight)/100,t=n(c.cropTop)/100,b=n(c.cropBottom)/100;if(l+r+t+b)chain.push(`crop=iw*${num(1-l-r)}:ih*${num(1-t-b)}:iw*${num(l)}:ih*${num(t)}`);
  const uniform=c.uniform!==false,animated=keyed(c,'scale')||!uniform&&keyed(c,'scaleW')||keyed(c,'rotation');
  if(!animated&&uniform&&!c.mask){const scale=n(c.scale,100)/100;chain.push(`scale=w=${Math.max(2,Math.round(W*scale/2)*2)}:h=${Math.max(2,Math.round(H*scale/2)*2)}:force_original_aspect_ratio=decrease`,`setsar=1`,'format=rgba');if(c.rotation)chain.push(`rotate=${num(c.rotation*Math.PI/180)}:ow=rotw(iw):oh=roth(ih):c=none`);}
  else {const [FW,FH]=fitSize(c,media,W,H);chain.push(`scale=w=${FW}:h=${FH}`,'setsar=1','format=rgba');
   if(c.mask){const m=cut();filters.push(maskInput(c,d,FW,FH)+`[${m}m]`,`[${m}]format=gbrap[${m}g]`);chain=[`[${m}g][${m}m]blend=c3_mode=multiply:shortest=1`,'format=rgba'];}
   const SY=expression(c,'scale',100),SX=uniform?SY:expression(c,'scaleW',100),rotating=keyed(c,'rotation')||n(c.rotation);
   if(!animated){chain.push(`scale=w=${even(FW*n(uniform?c.scale:c.scaleW,100)/100)}:h=${even(FH*n(c.scale,100)/100)}`);if(c.rotation)chain.push(`rotate=${num(c.rotation*Math.PI/180)}:ow=rotw(iw):oh=roth(ih):c=none`);}
   else {const scaling=keyed(c,'scale')||!uniform&&keyed(c,'scaleW');
    if(scaling)chain.push(`scale=w='max(2,2*trunc(${FW}*(${SX})/200))':h='max(2,2*trunc(${FH}*(${SY})/200))':eval=frame`);else chain.push(`scale=w=${even(FW*n(uniform?c.scale:c.scaleW,100)/100)}:h=${even(FH*n(c.scale,100)/100)}`);
    if(rotating){const angle=`a='(${expression(c,'rotation',0)})*PI/180'`;
     if(scaling){// The size changes every frame: centre it on a fixed transparent canvas so rotate keeps one output size.
      const diag=Math.hypot(FW*largest(c,uniform?'scale':'scaleW',100),FH*largest(c,'scale',100))/100,view=Math.hypot(W,H)+2*Math.hypot(largest(c,'x',0),largest(c,'y',0)),C=even(Math.ceil(Math.min(diag,view))+4);
      if(diag<=view)chain.push(`pad=w=${C}:h=${C}:x='(ow-iw)/2':y='(oh-ih)/2':color=black@0:eval=frame`);
      else{const s=cut();filters.push(`color=c=black@0:s=${C}x${C}:r=${num(fps)}:d=${num(d)},format=rgba[${s}cv]`);chain=[`[${s}cv][${s}]overlay=x=(W-w)/2:y=(H-h)/2:format=auto`,'format=rgba'];}
      chain.push(`rotate=${angle}:ow=${C}:oh=${C}:c=none`);}
     else chain.push(`rotate=${angle}:ow='hypot(iw,ih)':oh='hypot(iw,ih)':c=none`);}
   }
  }
  chain.push(...colorFx(c));
  if(c.keyColor&&/^#[0-9a-f]{6}$/i.test(c.keyColor))chain.push(`colorkey=0x${c.keyColor.slice(1)}:${num(n(c.keySimilarity,.12))}:${num(n(c.keyBlend,.08))}`);
  chain.push(...alphaFx(c,d),`trim=duration=${num(d)}`,`setpts=PTS-STARTPTS+${num(at)}/TB`);filters.push(chain.join(',')+'['+label+']');
  if(behind){filters.push(`[${base}][${behind}]overlay=0:0:${enable}:eof_action=pass:repeatlast=0:format=auto[behind${id}]`);base='behind'+id;}
  const x=expression(c,'x',0,at),y=expression(c,'y',0,at),next='mix'+id,place=`x='(W-w)/2+(${x})':y='(H-h)/2+(${y})':${enable}:eof_action=pass:repeatlast=0:format=auto`,mode=BLEND[c.blend];
  if(!mode)filters.push(`[${base}][${label}]overlay=${place}[${next}]`);
  else{const [fm,layerFirst,neutral]=mode;filters.push(`color=c=${neutral}:s=${W}x${H}:r=${num(fps)}:d=${num(duration)},format=rgba[nb${id}]`,`[nb${id}][${label}]overlay=${place},format=gbrp[ly${id}]`,`[${base}]format=gbrp[bb${id}]`,`${layerFirst?`[ly${id}][bb${id}]`:`[bb${id}][ly${id}]`}blend=all_mode=${fm}${layerFirst?'':':'+enable},format=rgba[${next}]`);}
  base=next;
 }
 for(const c of seq.clips.filter(c=>c.type==='audio'&&c.enabled!==false)){const tr=seq.tracks.find(t=>t.id===c.track);if(tr?.mute||solo&&!tr?.solo)continue;const media=project.media.find(m=>m.id===c.mediaId);if(!media?.hasAudio)continue;const file=resolve(media);if(!file)throw Error('Media offline: '+c.name);const d=c.duration/fps,at=c.start/fps;inputs.push('-ss',num(c.sourceIn),'-t',num(d*c.speed),'-protocol_whitelist','file,pipe','-i',file);const ch=[`[${input++}:a]asetpts=PTS-STARTPTS`];if(c.reverse)ch.push('areverse');ch.push(...(c.keepPitch===false&&c.speed!==1?['aresample=48000',`asetrate=${Math.round(48000*c.speed)}`]:audioTempo(c.speed)),'aresample=48000','aformat=sample_fmts=fltp:channel_layouts=stereo');const gain=expression(c,'gain',0);ch.push(`volume='pow(10,(${gain}+${num(n(tr.gain))})/20)':eval=frame`);if(c.pan)ch.push(`pan=stereo|c0=${num(1-Math.max(0,c.pan))}*c0|c1=${num(1+Math.min(0,c.pan))}*c1`);if(c.audioFadeIn)ch.push(`afade=t=in:d=${num(c.audioFadeIn)}`);if(c.audioFadeOut)ch.push(`afade=t=out:st=${num(Math.max(0,d-c.audioFadeOut))}:d=${num(c.audioFadeOut)}`);ch.push(`atrim=duration=${num(d)}`,`adelay=${Math.round(at*48000)}S:all=1`);const label='audio'+audio.length;filters.push(ch.join(',')+'['+label+']');audio.push(label);}
 if(audio.length)filters.push(audio.map(a=>'['+a+']').join('')+`amix=inputs=${audio.length}:normalize=0:dropout_transition=0,alimiter=limit=0.95:level=false:latency=true,apad,atrim=duration=${num(duration)}[audio]`);else filters.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${num(duration)}[audio]`);
 const from=Math.max(0,start/fps),to=end==null?duration:Math.min(duration,end/fps);if(to<=from)throw Error('Export In/Out range is empty.');
 const rate=Number(outFps)>0?Number(outFps):fps,k=Math.max(.1,Math.min(1,Number(size)||1)),video=format!=='wav',sound=format==='wav'||format!=='png'&&withAudio!==false,level=typeof quality==='string'?QUALITY[quality]??0:null;
 filters.push(video?`[${base}]trim=start=${num(from)}:end=${num(to)},setpts=PTS-STARTPTS${k!==1?`,scale=${even(W*k)}:${even(H*k)}`:''}${rate!==fps?`,fps=${num(rate)}`:''},format=${format==='png'?'rgb24':'yuv420p'}[video]`:`[${base}]nullsink`,sound?`[audio]atrim=start=${num(from)}:end=${num(to)},asetpts=PTS-STARTPTS[aout]`:'[audio]anullsink');
 const maps=[...(video?['-map','[video]']:[]),...(sound?['-map','[aout]']:['-an'])],aac=sound?['-c:a','aac','-b:a','192k']:[];
 const opts=format==='wav'?[...maps,'-vn','-c:a','pcm_s24le']:format==='png'?[...maps,'-frames:v','1','-c:v','png','-update','1']:[...maps,...(format==='prores'?['-c:v','prores_ks','-profile:v','3','-pix_fmt','yuv422p10le',...(sound?['-c:a','pcm_s24le']:[])]:format==='webm'?['-c:v','libvpx-vp9','-crf',String([24,33,42][level??0]),'-b:v','0','-deadline','good','-cpu-used','4','-row-mt','1','-pix_fmt','yuv420p',...(sound?['-c:a','libopus','-b:a','160k']:[])]:format==='mpeg4'?['-c:v','mpeg4','-q:v',String([3,5,8][level??0]),...aac,'-movflags','+faststart']:['-c:v',encoder,...(encoder==='libx264'?['-crf',String(level==null?quality:[18,23,28][level]),'-preset','medium']:['-b:v',String(Math.round(W*k*H*k*rate*[.12,.07,.04][level??0]))]),'-pix_fmt','yuv420p',...aac,'-movflags','+faststart']),'-r',num(rate)];
 return {inputs,filters:filters.join(';\n'),options:opts,output,duration:to-from,frames:Math.round((to-from)*rate)};
}
function run(bin,args,{onProgress=()=>{},signal,cwd,maxOutput=4*1024*1024}={}){return new Promise((resolve,reject)=>{const child=spawn(bin,args,{cwd,windowsHide:true,stdio:['ignore','pipe','pipe'],shell:false});let stdout='',stderr='',line='';const abort=()=>child.kill('SIGTERM');signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();child.stdout.on('data',b=>{stdout=(stdout+b).slice(-maxOutput);line+=b;const lines=line.split('\n');line=lines.pop();for(const s of lines){const [key,value]=s.split('=');if(key==='out_time_us')onProgress(Number(value)/1e6);}});child.stderr.on('data',b=>stderr=(stderr+b).slice(-16000));child.on('error',reject);child.on('close',code=>{signal?.removeEventListener('abort',abort);if(signal?.aborted)reject(Error('Cancelled.'));else if(code!==0)reject(Error(stderr.trim().slice(-3000)||'Encoder exited with code '+code));else resolve({stdout,stderr});});});}
async function execute(plan,ffmpeg,work,onProgress,signal){await fs.mkdir(work,{recursive:true});const script=path.join(work,'filters.txt');await fs.writeFile(script,plan.filters);await run(ffmpeg,['-hide_banner','-nostdin','-y','-filter_complex_threads','1',...plan.inputs,'-filter_complex_script',script,...plan.options,'-progress','pipe:1','-nostats',plan.output],{onProgress,signal});return plan.output;}
module.exports={makePlan,execute,run,audioTempo,expression,fitSize,BLEND};
