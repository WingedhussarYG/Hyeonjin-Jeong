// Browser exports use the same clip, title, mask and adjustment painters as the original Cut monitor.
import * as M from './model.mjs';
import * as P from './pro.mjs';
import {loadElement, disposeElement, seekTo, canvasBlob} from './browser-media.mjs';

const candidates = {
  webm: ['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'],
  h264: ['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4;codecs=avc1,mp4a.40.2','video/mp4']
};
function mimeFor(format) {
  return typeof MediaRecorder === 'function' && HTMLCanvasElement.prototype.captureStream
    ? candidates[format]?.find(type => MediaRecorder.isTypeSupported(type)) : null;
}
export const formats = () => Object.keys(candidates).filter(key => mimeFor(key));
const abortError = () => new DOMException('Export cancelled.','AbortError');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function region(sequence, range) {
  const end = M.end(sequence);
  const start = range === 'inout' ? Math.max(0,sequence.in || 0) : 0;
  const stop = range === 'inout' && sequence.out != null ? Math.min(end,sequence.out) : end;
  if (stop <= start) throw Error('The selected sequence range is empty.');
  return [start,stop];
}

async function prepare(project, scale, start, end, audio, signal) {
  const sequence = M.active(project);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2,Math.round(sequence.width * scale / 2) * 2);
  canvas.height = Math.max(2,Math.round(sequence.height * scale / 2) * 2);
  const painter = canvas.getContext('2d',{alpha:false});
  if (!painter) throw Error('Canvas rendering is unavailable.');
  const tracks = new Map(sequence.tracks.map(t => [t.id,t]));
  const visible = sequence.tracks.filter(t => t.kind === 'video' && !t.hidden).reverse().flatMap(t => sequence.clips.filter(c => c.track === t.id));
  const solo = sequence.tracks.some(t => t.kind === 'audio' && t.solo);
  const audible = audio ? sequence.clips.filter(c => c.type === 'audio' && !tracks.get(c.track)?.mute && (!solo || tracks.get(c.track)?.solo)) : [];
  const clips = [...visible,...audible].filter(c => c.enabled !== false && c.start < end && c.start+c.duration > start);
  const sources = new Map(project.media.map(m => [m.id,m]));
  const parts = [];
  const ctx = audible.length ? new AudioContext({sampleRate:48000}) : null;
  const sink = ctx?.createMediaStreamDestination();
  const dispose = async () => {
    for (const part of parts) if (part.element) disposeElement(part.element);
    if (ctx && ctx.state !== 'closed') await ctx.close();
  };
  try {
    if (ctx) await ctx.resume();
    for (const clip of clips) {
      if(signal?.aborted) throw abortError();
      const track = tracks.get(clip.track);
      const part = {clip,track,active:false};
      parts.push(part);
      if (clip.type === 'title' || clip.type === 'shape') {
        const graphic = document.createElement('canvas');
        graphic.width = sequence.width;
        graphic.height = sequence.height;
        P.paintRaster(graphic.getContext('2d'), clip, graphic.width, graphic.height);
        part.graphic = graphic;
      } else if (clip.mediaId) {
        const media = sources.get(clip.mediaId);
        if (!media || media.offline || !media.url) throw Error('Relink offline media before exporting: ' + (media?.name || clip.name));
        part.media = media;
        part.element = await loadElement(media.url, clip.type === 'audio' ? 'audio' : media.kind);
        if (clip.type === 'audio') {
          const node = ctx.createMediaElementSource(part.element);
          part.gain = ctx.createGain();
          part.pan = ctx.createStereoPanner();
          node.connect(part.gain).connect(part.pan).connect(sink);
          part.element.muted = false;
        }
      }
    }
  } catch (err) { await dispose(); throw err; }

  async function draw(frame, still) {
    painter.fillStyle = sequence.background || '#000000';
    painter.fillRect(0,0,canvas.width,canvas.height);
    for (const part of parts) {
      const {clip,track,element,media} = part;
      const active = frame >= clip.start && frame < clip.start+clip.duration;
      if (!active) {
        if (part.active && element instanceof HTMLMediaElement) element.pause();
        part.active = false;
        continue;
      }
      const elapsed = (frame-clip.start)/sequence.fps;
      const duration = clip.duration/sequence.fps;
      const context = {W:canvas.width,H:canvas.height,factor:canvas.width/sequence.width,elapsed,d:duration};
      if (element instanceof HTMLMediaElement) {
        const sourceTime = clip.sourceIn + (clip.reverse ? Math.max(0,duration-elapsed-1/sequence.fps) : elapsed) * clip.speed;
        if (still || !part.active || clip.reverse || Math.abs(element.currentTime-sourceTime) > 0.22) {
          await seekTo(element,sourceTime);
        }
        if (clip.type === 'audio') {
          let volume = clip.reverse ? 0 : 10 ** ((M.keyValue(clip,'gain',elapsed) + (track.gain || 0))/20);
          if (clip.audioFadeIn) volume *= Math.min(1,elapsed/clip.audioFadeIn);
          if (clip.audioFadeOut) volume *= Math.min(1,(duration-elapsed)/clip.audioFadeOut);
          part.gain.gain.value = volume;
          part.pan.pan.value = clip.pan || 0;
          element.preservesPitch = clip.keepPitch !== false;
        }
        if (!still && !clip.reverse && element.paused && !element.ended) {
          element.playbackRate = clip.speed;
          await element.play();
        } else if (still || clip.reverse) element.pause();
      }
      part.active = true;
      if (clip.type === 'adjust') P.paintAdjust(painter,clip,context);
      else if (clip.type !== 'audio') P.paintClip(painter,clip,part.graphic || element || null,context);
    }
  }
  return {canvas,sink,draw,dispose};
}

export async function renderFrame(project, frame) {
  M.validate(project);
  const seq = M.active(project);
  const at = Math.max(0,Math.min(Math.floor(frame || 0),M.end(seq)-1));
  const scene = await prepare(project,1,at,at+1,false);
  try {await scene.draw(at,true); return await canvasBlob(scene.canvas);}
  finally {await scene.dispose();}
}

export async function renderVideo(project, options, signal, progress) {
  M.validate(project);
  const mime = mimeFor(options.format);
  if (!mime) throw Error('The browser has no encoder for this output format. Try a supported browser or the desktop FFmpeg encoder.');
  if (document.hidden) throw Error('Keep the Cut tab visible during browser export.');
  const seq = M.active(project);
  const [start,end] = region(seq,options.range);
  const fps = Number(options.fps) || seq.fps;
  const duration = (end-start)/seq.fps;
  const scene = await prepare(project,options.size || 1,start,end,options.audio !== false,signal);
  let stream,recorder;
  const parts = [];
  let error;
  try {
    if (signal.aborted) throw abortError();
    await scene.draw(start,true);
    stream = scene.canvas.captureStream(fps);
    scene.sink?.stream.getAudioTracks().forEach(track => stream.addTrack(track));
    const multiplier = {high:.19,medium:.12,low:.075}[options.quality] || .12;
    recorder = new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:Math.max(180000,Math.round(scene.canvas.width*scene.canvas.height*fps*multiplier))});
    const finished = new Promise(resolve => {
      recorder.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
      recorder.onerror = event => {error = event.error || Error('The browser encoder failed.');resolve();};
      recorder.onstop = resolve;
    });
    recorder.start(250);
    const began = performance.now();
    let shown = -1;
    try {
      while (true) {
        if (signal.aborted) throw abortError();
        if (document.hidden) throw Error('Browser export was interrupted because the Cut tab was hidden. Keep this tab in front during export.');
        if (error) throw error;
        const elapsed = (performance.now()-began)/1000;
        if (elapsed >= duration) break;
        const frame = start + Math.min(end-start-1,Math.floor(elapsed*seq.fps));
        await scene.draw(frame,false);
        const percent = Math.floor(elapsed/duration*100);
        if (percent !== shown) {shown=percent;progress(elapsed/duration);}
        await delay(Math.max(1,1000/fps - (performance.now()-began-elapsed*1000)));
      }
    } finally { if(recorder.state !== 'inactive') recorder.stop(); await finished; }
    if (error) throw error;
    const blob = new Blob(parts,{type:recorder.mimeType});
    if (!blob.size) throw Error('The encoder produced an empty video.');
    return blob;
  } finally {
    stream?.getTracks().forEach(track => track.stop());
    await scene.dispose();
  }
}
