// Browser file access for the Lucid Cut renderer. Project JSON retains desktop-compatible media names.
const sources = new Map();
const localMedia = new Map();
let database;

function openDatabase() {
  if (!database) database = new Promise((resolve, reject) => {
    const req = indexedDB.open('lucid-cut-web', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('media');
      req.result.createObjectStore('projects');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return database;
}

async function readStore(store, key) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(store).objectStore(store).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function writeStore(store, key, value) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.oncomplete = resolve;
    tx.onerror = tx.onabort = () => reject(tx.error || Error('Local storage unavailable.'));
    tx.objectStore(store).put(value, key);
  });
}

export const getProject = key => readStore('projects', key);
export const putProject = (key, value) => writeStore('projects', key, value);

export function pickFiles(accept, multiple = false) {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.hidden = true;
    function finish(files) { input.remove(); resolve(files); }
    input.onchange = () => finish(Array.from(input.files));
    input.oncancel = () => finish([]);
    document.body.append(input);
    input.click();
  });
}

export function filename(name) {
  return String(name || 'Untitled').split(/[\\/]/).at(-1).replace(/[\u0000-\u001f<>:"|?*]/g, '_') || 'Untitled';
}

export function download(blob, name) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.download = filename(name);
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return link.download;
}

export async function sourceFor(id) {
  let file = localMedia.get(id);
  if (!file) {
    file = await readStore('media', id).catch(() => null);
    if (file) localMedia.set(id, file);
  }
  return file;
}

export function urlFor(id, file) {
  const old = sources.get(id);
  if (old?.file === file) return old.url;
  const url = URL.createObjectURL(file);
  if (old) URL.revokeObjectURL(old.url);
  sources.set(id, {file, url});
  return url;
}

const mediaMime = {
  jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', gif:'image/gif', bmp:'image/bmp', webp:'image/webp', avif:'image/avif',
  wav:'audio/wav', mp3:'audio/mpeg', m4a:'audio/mp4', flac:'audio/flac', aac:'audio/aac', oga:'audio/ogg', ogg:'audio/ogg',
  mp4:'video/mp4', m4v:'video/mp4', mov:'video/quicktime', webm:'video/webm', ogv:'video/ogg'
};
export function inferMime(file) {
  return file.type?.match(/^(image|audio|video)\//) ? file.type : mediaMime[file.name.split('.').at(-1).toLowerCase()] || '';
}

export function onMedia(el, eventName, start) {
  return new Promise((resolve, reject) => {
    function done(err) {
      clearTimeout(timer);
      el.removeEventListener(eventName, success);
      el.removeEventListener('error', fail);
      err ? reject(err) : resolve();
    }
    const success = () => done();
    const fail = () => done(Error('The browser could not decode this media file.'));
    const timer = setTimeout(() => done(Error('Timed out reading the media. Check its format.')), 20000);
    el.addEventListener(eventName, success, {once:true});
    el.addEventListener('error', fail, {once:true});
    try {start();} catch (e) {done(e);}
  });
}

export async function loadElement(url, kind) {
  const el = kind === 'image' ? new Image() : document.createElement(kind === 'audio' ? 'audio' : 'video');
  if (kind === 'image') {
    await onMedia(el, 'load', () => { el.src = url; });
  } else {
    el.playsInline = true;
    el.preload = 'auto';
    el.muted = true;
    await onMedia(el, 'loadeddata', () => { el.src = url; el.load(); });
  }
  return el;
}
export function disposeElement(el) {
  if (el instanceof HTMLMediaElement) {
    el.pause();
    el.removeAttribute('src');
    el.load();
  }
}
export async function seekTo(el, seconds) {
  const target = Math.max(0, Math.min(seconds, Number.isFinite(el.duration) ? Math.max(0, el.duration - 0.001) : seconds));
  if (Math.abs(target - el.currentTime) > 0.001) await onMedia(el,'seeked',() => { el.currentTime = target; });
}

export async function registerFile(file, id = crypto.randomUUID()) {
  const mime = inferMime(file);
  const kind = mime.split('/')[0];
  if (!['image','video','audio'].includes(kind)) throw Error('Choose an image, video or audio format playable in this browser.');
  if (file.type !== mime) file = new File([file],file.name,{type:mime,lastModified:file.lastModified});
  const probe = URL.createObjectURL(file);
  let el;
  try {
    el = await loadElement(probe, kind);
    const width = el.videoWidth || el.naturalWidth || 0;
    const height = el.videoHeight || el.naturalHeight || 0;
    if (kind !== 'image' && !Number.isFinite(el.duration)) {
      // MediaRecorder WebM streams sometimes omit their duration header. Seek to the end to read it.
      await onMedia(el,'seeked',() => { el.currentTime = 1e10; });
    }
    const duration = kind === 'image' ? 5 : el.duration;
    if (!Number.isFinite(duration) || duration <= 0) throw Error('No finite media duration found.');
    const hasAudio = kind === 'audio' || (kind === 'video' && (el.audioTracks ? el.audioTracks.length > 0 : typeof el.mozHasAudio === 'boolean' ? el.mozHasAudio : true));
    const meta = {id, path:filename(file.name), name:filename(file.name), mime, kind, width, height, duration, fps:0, hasAudio,
      hasVideo:kind !== 'audio', sampleRate:hasAudio ? 48000 : 0, channels:hasAudio ? 2 : 0, size:file.size,
      modified:file.lastModified, bin:kind === 'audio' ? 'Audio' : 'Footage', url:urlFor(id,file), warnings:[]};
    localMedia.set(id, file);
    try {await writeStore('media', id, file);}
    catch {meta.warnings.push('Browser storage is full or unavailable. Collect a portable project or relink this file after reopening.');}
    return meta;
  } finally { if(el) disposeElement(el); URL.revokeObjectURL(probe); }
}

export async function frameFromFile(id, kind, time, maxWidth) {
  const file = await sourceFor(id);
  if (!file) throw Error('Media offline. Relink the source file first.');
  const el = await loadElement(urlFor(id,file), kind);
  try {
    if (kind !== 'image') await seekTo(el,time);
    const width = el.videoWidth || el.naturalWidth;
    const height = el.videoHeight || el.naturalHeight;
    if (!width || !height) throw Error('The selected source has no image frames.');
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, (maxWidth || width) / width);
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext('2d').drawImage(el,0,0,canvas.width,canvas.height);
    return canvas;
  } finally { disposeElement(el); }
}

export function canvasBlob(canvas) {
  return new Promise((resolve,reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('Unable to encode PNG.')), 'image/png'));
}
export function asDataURL(file) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export async function audioWave(id) {
  const file = await sourceFor(id);
  if (!file) throw Error('Media offline.');
  const ctx = new OfflineAudioContext(1,1,24000);
  const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
  const canvas = document.createElement('canvas');
  canvas.width = 640; canvas.height = 48;
  const painter = canvas.getContext('2d');
  painter.strokeStyle = '#92c7b0';
  const samples = decoded.getChannelData(0);
  painter.beginPath();
  for (let x = 0; x < canvas.width; x++) {
    const from = Math.floor(x * samples.length / canvas.width);
    const to = Math.floor((x + 1) * samples.length / canvas.width);
    let peak = 0;
    for (let i=from; i<to; i+=Math.max(1,Math.floor((to-from)/144))) peak = Math.max(peak,Math.abs(samples[i]));
    painter.moveTo(x,24 - 23*peak); painter.lineTo(x,24 + 23*peak);
  }
  painter.stroke();
  return canvas.toDataURL('image/png');
}
