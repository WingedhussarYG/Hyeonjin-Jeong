import * as M from './model.mjs';
import {formats,renderVideo,renderFrame} from './browser-render.mjs';
import {
  pickFiles,registerFile,sourceFor,urlFor,filename,download,inferMime,
  getProject,putProject,frameFromFile,canvasBlob,asDataURL,audioWave
} from './browser-media.mjs';

const metadata = new Map();
const jobs = new Map();
const previewURLs = new Set();
const listeners = new Set();
const mediaTypes = 'video/*,audio/*,image/*';
const library = () => {
  if (!window.lucidStudio?.library) throw Error('Studio Library is unavailable in this browser session.');
  return window.lucidStudio.library;
};
let currentName;
const progress = data => listeners.forEach(fn => fn(data));

async function register(file, id) {
  const item = await registerFile(file,id);
  item.offline = false;
  metadata.set(item.id,item);
  return item;
}

async function importFiles(files) {
  const result = [];
  for (const file of files) {
    try {result.push(await register(file));}
    catch (error) {result.push({name:file.name,error:error.message});}
  }
  return result;
}

function projectCopy(project) {
  const copy = structuredClone(M.validate(project));
  delete copy.browserMedia;
  for (const item of copy.media) {
    for (const key of ['url','thumb','wave','proxy','offline','warnings']) delete item[key];
    item.path = filename(item.path);
    item.relativePath = item.path;
  }
  return copy;
}

function validateBrowserProject(project) {
  M.validate(project);
  // The packaged renderer uses IDs in generated DOM attributes. Accept the original ID format
  // and escape user-visible names separately in the renderer.
  const id = value => {if(typeof value !== 'string' || !/^[\w.:-]+$/.test(value)) throw Error('Invalid project item ID.');};
  if (!Array.isArray(project.bins)) project.bins = [];
  for (const item of project.media) {
    id(item.id);
    if (!['video','image','audio'].includes(item.kind)) throw Error('Invalid media type.');
    for (const key of ['width','height','channels','sampleRate']) item[key] = Number(item[key]) || 0;
  }
  for (const seq of project.sequences) {
    id(seq.id);
    for (const track of seq.tracks) {
      id(track.id);
      if (!['video','audio'].includes(track.kind)) throw Error('Invalid track type.');
      track.gain = Number(track.gain) || 0;
    }
    for (const clip of seq.clips) {
      id(clip.id);
      if (!['audio','image','video',...M.GENERATED].includes(clip.type)) throw Error('Invalid clip type.');
    }
    for (const marker of seq.markers || []) {id(marker.id);marker.frame=Number(marker.frame)||0;marker.duration=Number(marker.duration)||0;}
  }
}

async function restore(project, name) {
  validateBrowserProject(project);
  const missing = [];
  const embedded = new Map((project.browserMedia || []).map(m => [m.id,m]));
  delete project.browserMedia;
  for (const item of project.media) {
    delete item.url; delete item.thumb; delete item.wave; delete item.proxy;
    const archived = embedded.get(item.id);
    if (archived) {
      if (typeof archived.data !== 'string' || !/^data:(?:audio|video|image)\/[a-z0-9.+-]+;base64,/i.test(archived.data)) throw Error('Invalid embedded media.');
      const comma = archived.data.indexOf(',');
      const binary = atob(archived.data.slice(comma+1));
      const bytes = Uint8Array.from(binary,char => char.charCodeAt(0));
      const type = archived.data.slice(5,archived.data.indexOf(';'));
      await register(new File([bytes],filename(item.path),{type}),item.id);
    }
    const file = await sourceFor(item.id);
    item.offline = !file;
    item.url = file ? urlFor(item.id,file) : '';
    if (!file) missing.push(item.name);
    metadata.set(item.id,item);
  }
  currentName = name;
  return {project, path:name, missing};
}

const recentKey = 'recent-list';
const recent = async () => (await getProject(recentKey).catch(() => null)) || [];
async function remember(project,name) {
  await putProject('file:'+name,projectCopy(project));
  const list = await recent();
  await putProject(recentKey,[name,...list.filter(x => x !== name)].slice(0,12));
}
async function saveProject(project, as, portable = false) {
  const data = projectCopy(project);
  if (portable) {
    data.browserMedia = [];
    for (const item of data.media) {
      const file = await sourceFor(item.id);
      if (!file) throw Error('Relink offline media before collecting: '+item.name);
      data.browserMedia.push({id:item.id,data:await asDataURL(file)});
    }
  }
  const suggested = (as || !currentName ? filename(project.name) + '.lcut' : currentName);
  const name = portable ? suggested.replace(/\.lcut$/i,'') + '-portable.lcut' : suggested;
  const blob = new Blob([JSON.stringify(data)],{type:'application/json'});
  download(blob,name);
  if (!portable) {
    currentName = name;
    await remember(project,name).catch(() => {});
  }
  return name;
}

let sessionKey;
try {
  sessionKey = sessionStorage.getItem('lucid-cut-session') || crypto.randomUUID();
  sessionStorage.setItem('lucid-cut-session',sessionKey);
} catch {sessionKey = crypto.randomUUID();}
async function recoveryProject() {
  const own = await getProject('recovery:'+sessionKey);
  if (own) return own;
  const key = await getProject('last-recovery');
  return key ? getProject('recovery:'+key) : null;
}

function frame(id, time, max) {
  const item = metadata.get(id);
  if(!item) throw Error('Media offline. Relink this source.');
  return frameFromFile(id,item.kind,time,max);
}
async function libraryAdd(name, blob) {
  return library().add(name,new Uint8Array(await blob.arrayBuffer()),{kind:blob.type.split('/')[0],type:blob.type,mime:blob.type,source:{app:'cut'}});
}
async function importLibrary(ids) {
  const result=[];
  for (const id of ids || []) {
    let name = String(id);
    try {
      const item = await library().get(id);
      if(!item) throw Error('Library item missing.');
      name = item.name;
      const bytes = await library().read(id);
      result.push(await register(new File([bytes],name,{type:item.mime || item.type || ''})));
    } catch (e) {result.push({name,error:e.message});}
  }
  return result;
}

async function mediaDemo() {
  const demos = [['Coast-Study.mp4','video/mp4'],['Colour-Study.mp4','video/mp4'],['Ambient.ogg','audio/ogg']];
  return Promise.all(demos.map(async ([name,type]) => {
    const response = await fetch(new URL('./demo/'+name,import.meta.url));
    if (!response.ok) throw Error('Sample media could not load: '+name);
    return register(new File([await response.blob()],name,{type}));
  }));
}

async function encode(input) {
  if(jobs.size) throw Error('Wait for the current export or cancel it first.');
  const task = crypto.randomUUID();
  const ctrl = new AbortController();
  jobs.set(task,ctrl);
  progress({task,status:'rendering',progress:0});
  try {
    const opts = {...input.options};
    if (input.action === 'preview') {opts.format=formats()[0];opts.size=.5;opts.range='entire';}
    const blob = await renderVideo(input.project,opts,ctrl.signal,value => progress({task,status:'rendering',progress:value}));
    let output;
    if (input.action === 'preview') { output = URL.createObjectURL(blob); previewURLs.add(output); }
    else output = download(blob,filename(M.active(input.project).name)+(opts.format === 'h264' ? '.mp4' : '.webm'));
    progress({task,status:'complete',progress:1});
    return output;
  } catch (error) {progress({task,status:ctrl.signal.aborted ? 'cancelled' : 'failed',message:error.message});throw error;}
  finally {jobs.delete(task);}
}

async function invoke(x) {
  switch (x.action) {
    case 'info':
      return {version:'1.0.0-web',platform:'web',engine:{available:true,engine:'Browser',formats:formats()},recent:await recent(),recovery:!!await recoveryProject().catch(() => null)};
    case 'import': return importFiles(await pickFiles(mediaTypes,true));
    case 'import-references':
      return (x.paths || []).map(path => {
        const basename = filename(path);
        const match = [...metadata.values()].find(m => m.name === basename);
        return match ? {...match,path} : {path,name:basename,error:'Select the source using Clip → Link Media.'};
      });
    case 'demo': return mediaDemo();
    case 'thumbnail': return (await frame(x.id,0,320)).toDataURL('image/png');
    case 'waveform': return audioWave(x.id);
    case 'duplicate-media': {
      const file = await sourceFor(x.id);
      if (!file) throw Error('Media offline.');
      const m = await register(file);
      return {id:m.id,url:m.url};
    }
    case 'relink': {
      const [file] = await pickFiles(mediaTypes);
      return file ? register(file,x.id) : null;
    }
    case 'new': currentName=null;return true;
    case 'open': {
      if (x.recent) {
        if (!(await recent()).includes(x.recent)) throw Error('Recent project not found.');
        return restore(await getProject('file:'+x.recent),x.recent);
      }
      const [file] = await pickFiles('.lcut,.xml,.prproj');
      if (!file) return null;
      if (/\.prproj$/i.test(file.name)) throw Error('Export Final Cut Pro XML from Premiere and import it into Cut.');
      if (/\.xml$/i.test(file.name)) return {xml:await file.text(),path:file.name};
      const result = await restore(JSON.parse(await file.text()),file.name);
      await remember(result.project,file.name).catch(() => {});
      return result;
    }
    case 'save': return saveProject(x.project,x.as);
    case 'collect': return saveProject(x.project,true,true);
    case 'autosave':
      await putProject('recovery:'+sessionKey,projectCopy(x.project));
      await putProject('last-recovery',sessionKey);
      return true;
    case 'recover': {
      const saved = await recoveryProject();
      if(!saved) throw Error('No saved recovery project is available.');
      return restore(saved,null);
    }
    case 'text-open': {const [file] = await pickFiles('.srt,.vtt,text/plain,text/vtt');return file ? file.text() : null;}
    case 'text-save': {
      if (!['srt','vtt','csv','xml','edl'].includes(x.extension)) throw Error('Invalid output type.');
      return download(new Blob([x.text],{type:'text/plain;charset=utf-8'}),filename(x.name)+'.'+x.extension);
    }
    case 'export': case 'preview': return encode(x);
    case 'cancel': jobs.get(x.task)?.abort();return true;
    case 'cache-clear': for(const url of previewURLs) URL.revokeObjectURL(url);previewURLs.clear();return true;
    case 'export-frame': case 'render-frame': {
      const blob=await renderFrame(x.project,x.options.frame);
      const name=filename(M.active(x.project).name)+' '+Math.floor(x.options.frame || 0)+'.png';
      if (x.action === 'render-frame') return asDataURL(blob);
      return x.library ? libraryAdd(name,blob) : download(blob,name);
    }
    case 'library-import': return importLibrary(x.ids);
    case 'library-add': {
      const file=await sourceFor(x.id);
      if(!file) throw Error('Media offline.');
      return libraryAdd(file.name,file);
    }
    case 'still': return libraryAdd(filename(metadata.get(x.id)?.name)+'-frame.png',await canvasBlob(await frame(x.id,x.time)));
    case 'frames-preview': {
      const list=[];
      for(const time of x.times.slice(0,48)) list.push({time,url:(await frame(x.id,time,192)).toDataURL('image/png')});
      return list;
    }
    case 'extract-frames': {
      const ids=[];
      for(const [index,time] of x.times.slice(0,240).entries()) {
        const item=await libraryAdd(filename(metadata.get(x.id)?.name)+'-'+String(index+1).padStart(3,'0')+'.png',await canvasBlob(await frame(x.id,time)));
        ids.push(item.id);
      }
      return {ids};
    }
    case 'proxy': throw Error('H.264 proxy generation requires the desktop FFmpeg engine. The web editor previews browser-compatible originals.');
    case 'text-edit': return ['undo','redo','cut','copy','paste','selectAll'].includes(x.command) && document.execCommand(x.command);
    default: throw Error('This operation is unavailable in the web editor.');
  }
}

// The desktop preload already exposes lucidCut (FFmpeg engine); only the browser edition installs this host.
if (!window.lucidCut) {
  if (!window.lucidStudio) await import('../host.js').catch(() => {});
  window.lucidCut = {
    invoke,
    onProgress(fn) { listeners.add(fn);return () => listeners.delete(fn); }
  };
  addEventListener('DOMContentLoaded', markBrowserEdition);
  if (document.readyState !== 'loading') markBrowserEdition();
}
function markBrowserEdition() {
  const badge = document.querySelector('.menubar .offline');
  if (badge) { badge.setAttribute('translate', 'no'); badge.textContent = '● WEB'; }
  const proxy = document.querySelector('[data-action="proxy"]');
  if (proxy) { proxy.disabled = true; proxy.title = 'Proxy generation uses the FFmpeg engine in Lucid Studio desktop'; }
}
