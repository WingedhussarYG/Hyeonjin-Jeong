// Browser edition host. It gives editor pages the same `lucidStudio` object and the launcher the
// same `studio` object that the desktop preloads expose, backed by browser storage.
import {createLibrary} from './library.js';

const SITE = new URL('..', import.meta.url);            // site root: host.js is <root>/studio/host.js
const programs = await fetch(new URL('./programs.json', import.meta.url)).then(response => {
  if (!response.ok) throw Error('프로그램 목록을 불러올 수 없습니다.');
  return response.json();
});
// Office programs have fixed pages; every other editor lives in its own folder.
for (const program of programs) program.route = new URL(program.route ? program.route.replace(/^\//, '') : 'studio/' + program.id + '/', SITE).pathname;
const byId = new Map(programs.map(program => [program.id, program]));
const here = location.pathname.startsWith(SITE.pathname) ? location.pathname.slice(SITE.pathname.length) : location.pathname.replace(/^\//, '');
const routeId = here.match(/^studio\/([^/]+)\//)?.[1] || here.match(/^(writer|calc|impress)\.html$/)?.[1] || 'shell';
const current = byId.has(routeId) ? routeId : 'shell';

// ---- Preferences (this browser only) ----------------------------------------------------------
const prefKey = 'lucid.studio.web.preferences';
const preferenceDefaults = {onboarded:false, sounds:true, openMode:'window', copyExportsToLibrary:false};
function getPreferences() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(prefKey) || '{}'); } catch {}
  return {...preferenceDefaults, ...saved, openMode:'window'};
}
function setPreferences(changes = {}) {
  const next = getPreferences();
  for (const name of ['sounds','onboarded','copyExportsToLibrary']) {
    if (typeof changes[name] === 'boolean') next[name] = changes[name];
  }
  try { localStorage.setItem(prefKey, JSON.stringify(next)); } catch {}
  return next;
}

// ---- Hand-over between tabs: the opener leaves a short-lived note, the editor collects it -----
const notePrefix = 'lucid.studio.launch.';
const noteLifetime = 10 * 60 * 1000;
const notes = {
  leave(options) {
    const now = Date.now();
    for (const key of Object.keys(localStorage).filter(name => name.startsWith(notePrefix))) {
      try { if (now - JSON.parse(localStorage.getItem(key)).created > noteLifetime) localStorage.removeItem(key); }
      catch { localStorage.removeItem(key); }
    }
    const id = crypto.randomUUID();
    localStorage.setItem(notePrefix + id, JSON.stringify({created:now, options}));
    return id;
  },
  collect() {
    const id = new URLSearchParams(location.hash.slice(1)).get('open');
    if (!id || !/^[a-f0-9-]{36}$/.test(id)) return null;
    try {
      const record = JSON.parse(localStorage.getItem(notePrefix + id));
      localStorage.removeItem(notePrefix + id);
      history.replaceState(null, '', location.pathname + location.search);
      if (record && Date.now() - record.created < noteLifetime) return record.options;
    } catch {}
    return null;
  }
};

function openProgram(id, options = {}) {
  const program = byId.get(id);
  if (!program) throw Error('프로그램을 찾을 수 없습니다.');
  const url = new URL(program.route, location.origin);
  if (Array.isArray(options.libraryIds) && options.libraryIds.length) {
    url.hash = new URLSearchParams({open:notes.leave({libraryIds:options.libraryIds.map(String)})});
  }
  window.open(url.href, '_blank', 'noopener');
  return true;
}

const library = createLibrary({program:current, open:openProgram});
let delivery = notes.collect();
function onDeliver(listener) {
  const value = delivery;
  if (value) {
    delivery = null;
    queueMicrotask(() => Promise.resolve(listener(value)).catch(error => console.error(error)));
  }
  return () => {};
}

window.lucidStudio = {
  version:'1.2.0', library, programs:() => programs, open:openProgram,
  settings:async () => getPreferences(), onDeliver
};

// ---- Launcher only ----------------------------------------------------------------------------
function pickFiles() {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.onchange = () => resolve(Array.from(input.files || []));
    input.oncancel = () => resolve([]);
    input.click();
  });
}
async function openFiles(files) {
  const file = files?.[0];
  if (!file) return 0;
  const program = programs.find(entry => entry.accept && new RegExp(entry.accept, 'i').test(file.name));
  if (!program) throw Error('이 파일을 열 편집기를 선택한 뒤 편집 창에서 파일을 열어 주세요.');
  const item = await library.add(file.name, file, {source:{app:'import'}});
  // Picking a file and writing it to storage can use up the click that allows a new tab,
  // so the editor is opened from a second, explicit button.
  const dialog = document.createElement('dialog');
  dialog.className = 'modal';
  const body = document.createElement('div');
  body.className = 'modal-body';
  const name = document.createElement('p');
  name.setAttribute('translate', 'no');
  name.textContent = file.name;
  const launch = document.createElement('button');
  launch.className = 'btn primary';
  launch.textContent = (window.LucidLocale?.t('{0}에서 열기') ?? '{0}에서 열기').replace('{0}', program.name);
  launch.onclick = () => { openProgram(program.id, {libraryIds:[item.id]}); dialog.close(); };
  const close = document.createElement('button');
  close.className = 'btn';
  close.textContent = '닫기';
  close.onclick = () => dialog.close();
  body.append(name, launch, close);
  dialog.append(body);
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), {once:true});
  dialog.showModal();
  return 1;
}

if (current === 'shell') {
  const idle = () => () => {};
  window.studio = {
    web:true,
    programs:async () => programs,
    info:async () => ({version:'1.2.0', platform:'web', arch:'', portable:false, data:'이 브라우저의 저장소', ffmpeg:false}),
    tabs:async () => ({tabs:[], active:null, mode:'window'}),
    open:openProgram, activate:async () => true, closeTab:async () => true, layout:async () => true,
    openFiles:async () => openFiles(await pickFiles()),
    openPaths:openFiles, pathForFile:file => file,
    onTabs:idle, onToast:idle, onCommand:idle, onNeedEngine:idle,
    library,
    settings:{get:async () => getPreferences(), set:async changes => setPreferences(changes)},
    office:{engine:async () => ({installed:true, files:{}, expected:{}}), install:async () => null, auto:async () => null}
  };
}
// Editors that keep Library references in their documents need the stored files ready first.
if (current !== 'shell' && !['writer','calc','impress'].includes(current)) {
  await library.list({}).catch(error => console.warn('라이브러리 연결 오류', error.message));
}
