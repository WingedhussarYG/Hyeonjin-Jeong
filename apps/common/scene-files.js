/* Browser file and media support for Lucid Stage and Board, AGPL-3.0-or-later. */
const library = () => window.lucidStudio.library;

export async function libraryURL(id) {
  await library().get(id);
  return library().url(id);
}

function linkForFile(name, url) {
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  return link;
}

function downloadBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const link = linkForFile(name, url);
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function offerExport(item) {
  // Desktop results stay in the shared Library; only the browser edition offers a download.
  if (window.lucidDesktop) return item;
  const root = document.getElementById('toasts');
  if (!root || !item) return item;
  const row = document.createElement('div');
  row.className = 'toast scene-result';
  const link = linkForFile(item.file || item.name, library().url(item.id));
  link.className = 'btn small';
  link.textContent = '결과 파일 다운로드';
  link.title = item.name;
  const detail = document.createElement('span');
  detail.textContent = item.name;
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '닫기';
  close.className = 'btn small ghost';
  close.addEventListener('click', () => row.remove());
  row.setAttribute('role', 'status');
  row.append(detail, link, close);
  root.prepend(row);
  return item;
}

export function openBoardLink(value) {
  const url = new URL(String(value));
  if (!['https:', 'http:'].includes(url.protocol)) return;
  window.open(url.href, '_blank', 'noopener,noreferrer');
}

// Native project files reference media in the desktop library by ID. Include a
// portable copy of referenced media when downloading a project in a browser.
function mediaIds(project) {
  const ids = new Set();
  if (project.format === 'lucid-board') {
    for (const item of project.items || []) if (item.libraryId) ids.add(item.libraryId);
    for (const shot of project.shots || []) if (shot.image) ids.add(shot.image);
  } else if (project.format === 'lucid-stage') {
    for (const object of project.objects || []) {
      if (object.src?.libraryId) ids.add(object.src.libraryId);
      for (const id of object.animFiles || []) ids.add(id);
    }
    if (project.sky?.startsWith('image:')) ids.add(project.sky.split(':')[1]);
  }
  return ids;
}

function replaceMediaIds(project, ids) {
  const replace = (id) => ids.get(id) ?? id;
  for (const item of project.items || []) if (item.libraryId) item.libraryId = replace(item.libraryId);
  for (const shot of project.shots || []) if (shot.image) shot.image = replace(shot.image);
  for (const object of project.objects || []) {
    if (object.src?.libraryId) object.src.libraryId = replace(object.src.libraryId);
    if (Array.isArray(object.animFiles)) object.animFiles = object.animFiles.map(replace);
  }
  if (project.sky?.startsWith('image:')) {
    const [, id, ...file] = project.sky.split(':');
    project.sky = ['image', replace(id), ...file].join(':');
  }
}

function encodeBytes(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const chunks = [];
  const step = 3 * 16384; // Base64 padding is permitted only in the final chunk.
  for (let offset = 0; offset < bytes.length; offset += step) {
    chunks.push(btoa(String.fromCharCode(...bytes.subarray(offset, offset + step))));
  }
  return new Blob(chunks);
}

function decodeBytes(encoded) {
  const bytes = new Uint8Array(Math.floor(encoded.length * 3 / 4));
  let length = 0;
  for (let offset = 0; offset < encoded.length; offset += 65536) {
    const chunk = atob(encoded.slice(offset, offset + 65536));
    for (let i = 0; i < chunk.length; i++) bytes[length++] = chunk.charCodeAt(i);
  }
  return bytes.subarray(0, length);
}

export async function projectBlob(input, store = library()) {
  const project = JSON.parse(new TextDecoder().decode(input));
  const base = JSON.stringify(project);
  const parts = [base.slice(0, -1), ',"webMedia":['];
  let first = true;
  for (const id of mediaIds(project)) {
    const item = await store.get(id);
    const bytes = await store.read(id);
    const ref = {id, name: item.file || item.name, kind: item.kind};
    parts.push(first ? '' : ',', JSON.stringify(ref).slice(0, -1), ',"base64":"', encodeBytes(bytes), '"}');
    first = false;
  }
  parts.push(']}');
  return new Blob(parts, {type:'application/json'});
}

export async function saveProject(name, input) {
  const desktop = window.lucidDesktop;
  if (desktop?.saveFile) {
    // Native save dialog; media stays referenced by Library id on this computer.
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const job = await desktop.saveFile({action:'begin', name, size:bytes.byteLength});
    if (!job) return false;
    const step = 8 * 1024 * 1024;
    for (let at = 0; at < bytes.byteLength; at += step) {
      await desktop.saveFile({action:'write', id:job.id, bytes:bytes.slice(at, at + step)});
    }
    await desktop.saveFile({action:'commit', id:job.id});
    return true;
  }
  downloadBlob(name, await projectBlob(input));
  return true;
}

export async function readProject(input, format, store = library()) {
  const project = JSON.parse(new TextDecoder().decode(input));
  if (project.format !== format) throw new Error('선택한 파일의 프로젝트 형식이 다릅니다.');
  const remap = new Map();
  if (Array.isArray(project.webMedia)) {
    const refs = mediaIds(project);
    for (const item of project.webMedia) {
      if (!item || !refs.has(item.id) || remap.has(item.id)) continue;
      let existing;
      try { existing = await store.get(item.id); } catch { /* A new browser imports the copy. */ }
      if (existing) continue;
      if (typeof item.base64 !== 'string' || typeof item.name !== 'string') {
        throw new Error('파일에 포함된 미디어를 읽을 수 없습니다.');
      }
      const stored = await store.add(item.name, decodeBytes(item.base64), {source:{app:format.slice(6)}});
      remap.set(item.id, stored.id);
    }
    delete project.webMedia;
    replaceMediaIds(project, remap);
  }
  return project;
}
