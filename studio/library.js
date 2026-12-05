// SPDX-License-Identifier: AGPL-3.0-or-later
// Browser implementation of the Lucid Studio library preload contract.
const DATABASE = 'lucid-studio-library';
const CHANGE_CHANNEL = 'lucid-studio-library-changes-v1';
const MAX_ITEM = 4 * 1024 ** 3;

const KINDS = {
  image: /\.(png|jpe?g|webp|gif|bmp|avif|tiff?|svg)$/i,
  video: /\.(mp4|mov|m4v|webm|mkv|avi)$/i,
  audio: /\.(wav|mp3|m4a|aac|flac|ogg|aiff?)$/i,
  model: /\.(glb|gltf|fbx|obj|stl|ply|usdz)$/i,
  splat: /\.(spz|splat|ksplat)$/i,
  document: /\.(pdf|hwp|hwpx|docx?|odt|rtf|txt|xlsx?|ods|csv|pptx?|odp|lpx|lvx|lpd|lcut|lstage|lboard|psd|ai|idml)$/i
};
const MIME = {
  png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp', gif:'image/gif',
  bmp:'image/bmp', avif:'image/avif', svg:'image/svg+xml', tif:'image/tiff', tiff:'image/tiff',
  mp4:'video/mp4', mov:'video/quicktime', m4v:'video/mp4', webm:'video/webm', mkv:'video/x-matroska',
  wav:'audio/wav', mp3:'audio/mpeg', m4a:'audio/mp4', aac:'audio/aac', flac:'audio/flac', ogg:'audio/ogg',
  glb:'model/gltf-binary', gltf:'model/gltf+json', obj:'model/obj', stl:'model/stl',
  pdf:'application/pdf', json:'application/json', txt:'text/plain', csv:'text/csv'
};
const OPEN_WITH = {
  pixel:/\.(psd|psb|lpx)$/i, vector:/\.(svg|ai|eps|lvx)$/i, press:/\.(lpd|idml|indd)$/i,
  cut:/\.lcut$/i, stage:/\.lstage$/i, board:/\.lboard$/i,
  calc:/\.(xlsx?|xlsm|xlsb|xltx|ods|ots|fods|csv|tsv|numbers)$/i,
  impress:/\.(pptx?|pptm|potx|ppsx|odp|otp|fodp|key)$/i,
  writer:/\.(hwp|hwpx|hml|docx?|docm|dotx?|odt|ott|rtf|txt|html?|fodt|pdf|pages)$/i
};
const DEFAULT_PROGRAM = {image:'pixel', video:'cut', audio:'cut', model:'stage', splat:'stage'};

function safeName(name) {
  return String(name || 'Untitled').split(/[\\/]/).pop().replace(/[:*?"<>|\u0000-\u001f]/g, '_').slice(0, 180) || 'Untitled';
}
function tagsOf(tags) {
  return Array.isArray(tags) ? [...new Set(tags.map(value => String(value).trim()).filter(Boolean))].slice(0, 32) : [];
}
function idsOf(ids) {
  return [...new Set([ids].flat().filter(Boolean).map(String))];
}
function programFor(item) {
  return Object.keys(OPEN_WITH).find(key => OPEN_WITH[key].test(item.file)) || DEFAULT_PROGRAM[item.kind];
}
function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function requireItem(item) {
  if (!item) throw new Error('라이브러리에서 이 항목을 찾을 수 없습니다.');
  return item;
}
function selectFiles() {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.hidden = true;
    let timer;
    const cleanup = () => {
      clearTimeout(timer);
      window.removeEventListener('focus', onFocus);
      input.remove();
    };
    const finish = result => { cleanup(); resolve(result); };
    const onFocus = () => { timer = setTimeout(() => finish([...input.files]), 500); };
    input.addEventListener('change', () => finish([...input.files]), {once:true});
    input.addEventListener('cancel', () => finish([]), {once:true});
    if (!('oncancel' in input)) window.addEventListener('focus', onFocus, {once:true});
    document.body.append(input);
    try { input.click(); } catch (error) { cleanup(); reject(error); }
  });
}
function downloadLink(item, url) {
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName(item.file);
  link.setAttribute('translate', 'no');
  link.textContent = item.name;
  return link;
}
function itemDialog(title, children) {
  const dialog = document.createElement('dialog');
  dialog.className = 'modal';
  const heading = document.createElement('h2');
  heading.textContent = title;
  const body = document.createElement('div');
  body.className = 'modal-body';
  body.append(heading, ...children);
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn';
  close.textContent = '닫기';
  close.onclick = () => dialog.close();
  body.append(close);
  dialog.append(body);
  dialog.addEventListener('close', () => dialog.remove(), {once:true});
  document.body.append(dialog);
  dialog.showModal();
}
async function pngBlob(blob) {
  if (blob.type === 'image/png') return blob;
  const image = new Image();
  const url = URL.createObjectURL(blob);
  try {
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext('2d').drawImage(image, 0, 0);
    return await new Promise((resolve, reject) => canvas.toBlob(result => {
      if (result) resolve(result);
      else reject(new Error('이 이미지를 PNG로 변환할 수 없습니다.'));
    }, 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}

export function createLibrary({open, program = 'shell'} = {}) {
  let connection, channel;
  const urls = new Map();
  const listeners = new Set();
  const metadata = new Map();
  let unavailable;

  function database() {
    if (connection) return connection;
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore('items', {keyPath:'id'}).createIndex('folder', 'folder');
        db.createObjectStore('blobs');
        db.createObjectStore('folders', {keyPath:'id'});
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); connection = null; };
        db.onclose = () => { connection = null; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => {
      connection = null;
      unavailable = new Error('이 브라우저의 루시드 라이브러리 저장소를 열 수 없습니다.', {cause:error});
      throw unavailable;
    });
    return connection;
  }

  async function transaction(stores, mode, work) {
    const db = await database();
    const tx = db.transaction(stores, mode);
    const completion = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || new Error('라이브러리 저장이 중단됐습니다.'));
    });
    // Either a request or the enclosing transaction can fail first.
    completion.catch(() => {});
    try {
      const value = await work(tx);
      await completion;
      return value;
    } catch (error) {
      try { tx.abort(); } catch {}
      await completion.catch(() => {});
      throw error;
    }
  }

  function remember(item, blob) {
    requireItem(item);
    if (!urls.has(item.id)) {
      if (!(blob instanceof Blob)) throw new Error('라이브러리의 파일 내용을 읽을 수 없습니다.');
      urls.set(item.id, URL.createObjectURL(blob));
    }
    metadata.set(item.id, item);
    return item;
  }
  function forget(id) {
    const url = urls.get(id);
    if (url) URL.revokeObjectURL(url);
    urls.delete(id);
    metadata.delete(id);
  }

  function invalidate(change) {
    if (!change || change.type !== 'library-change') return;
    for (const id of change.removed || []) forget(id);
    for (const callback of listeners) {
      try { callback(); } catch (error) { console.error(error); }
    }
  }
  const storageChanged = event => {
    if (event.key !== CHANGE_CHANNEL || !event.newValue) return;
    try { invalidate(JSON.parse(event.newValue)); } catch {}
  };
  try { channel = new BroadcastChannel(CHANGE_CHANNEL); channel.onmessage = event => invalidate(event.data); } catch {}
  globalThis.addEventListener?.('storage', storageChanged);
  function changed(removed = []) {
    const message = {type:'library-change', removed};
    invalidate(message);
    if (channel) channel.postMessage(message);
    else {
      try { localStorage.setItem(CHANGE_CHANNEL, JSON.stringify({...message, tick:crypto.randomUUID()})); } catch {}
    }
  }

  async function list(filters = {}) {
    try {
      return await transaction(['items','folders','blobs'], 'readonly', async tx => {
        const [items, folders] = await Promise.all(['items', 'folders'].map(store => requestResult(tx.objectStore(store).getAll())));
        const {kind, folder, starred, search} = filters || {};
        const query = String(search || '').toLowerCase();
        const result = items.filter(item => {
          if ((kind && kind !== 'all' && item.kind !== kind) || (folder && item.folder !== folder) || (starred && !item.starred)) return false;
          return !query || [item.name, item.source?.prompt, item.source?.model, ...(item.tags || [])].join(' ').toLowerCase().includes(query);
        });
        const blobs = tx.objectStore('blobs');
        await Promise.all(result.map(async item => {
          // IndexedDB returns file-backed Blob handles. Only read() materializes the bytes.
          remember(item, urls.has(item.id) ? null : await requestResult(blobs.get(item.id)));
        }));
        return {items:result.sort((a,b) => b.created - a.created), folders};
      });
    } catch (error) {
      if (error === unavailable) return {items:[], folders:[], unavailable:error.message};
      throw error;
    }
  }
  async function get(id) {
    id = String(id);
    return transaction(['items','blobs'], 'readonly', async tx => {
      const [item, blob] = await Promise.all([
        requestResult(tx.objectStore('items').get(id)),
        urls.has(id) ? null : requestResult(tx.objectStore('blobs').get(id))
      ]);
      return remember(item, blob);
    });
  }
  async function fileBlob(id) {
    const blob = await transaction(['blobs'], 'readonly', tx => requestResult(tx.objectStore('blobs').get(String(id))));
    if (!(blob instanceof Blob)) throw new Error('라이브러리의 파일 내용을 찾을 수 없습니다.');
    return blob;
  }
  function record(name, bytes, meta = {}, allowEmpty = false) {
    const file = safeName(name);
    if (Array.isArray(bytes)) bytes = Uint8Array.from(bytes);
    if (!(bytes instanceof Blob || bytes instanceof ArrayBuffer || ArrayBuffer.isView(bytes))) {
      throw new TypeError('라이브러리에 추가할 파일 데이터가 필요합니다.');
    }
    const sourceBlob = bytes instanceof Blob ? bytes : new Blob([bytes]);
    if (!sourceBlob.size && !allowEmpty) throw new Error('빈 파일입니다.');
    if (sourceBlob.size > MAX_ITEM) throw new Error('파일이 라이브러리 항목 크기 한도를 넘습니다.');
    const ext = file.split('.').pop().toLowerCase();
    const mime = MIME[ext] || sourceBlob.type || 'application/octet-stream';
    const inferred = Object.keys(KINDS).find(kind => KINDS[kind].test(file)) || ['image','video','audio','model'].find(kind => mime.startsWith(kind + '/')) || 'other';
    const blob = sourceBlob.type === mime ? sourceBlob : sourceBlob.slice(0, sourceBlob.size, mime);
    const item = {
      id:crypto.randomUUID(), name:String(meta.title || file).slice(0,200), file,
      kind:meta.kind || inferred, mime, size:blob.size, created:Date.now(),
      source:{app:program === 'shell' ? 'import' : program, ...meta.source}, tags:tagsOf(meta.tags),
      folder:meta.folder || null, starred:false, rating:0,
      width:Number(meta.width) || 0, height:Number(meta.height) || 0, duration:Number(meta.duration) || 0
    };
    return {item, blob};
  }

  async function storeEntries(entries) {
    if (!entries.length) return [];
    await transaction(['items','blobs','folders'], 'readwrite', async tx => {
      const folders = tx.objectStore('folders');
      await Promise.all(entries.map(async ({item, blob}) => {
        if (item.folder && !await requestResult(folders.getKey(item.folder))) item.folder = null;
        await Promise.all([
          requestResult(tx.objectStore('items').add(item)),
          requestResult(tx.objectStore('blobs').add(blob, item.id))
        ]);
      }));
    });
    const items = entries.map(({item, blob}) => remember(item, blob));
    changed();
    return items;
  }
  async function importFiles(files) {
    const picked = files == null ? await selectFiles() : files instanceof Blob ? [files] : [...files];
    return storeEntries(picked.map(file => {
      if (!(file instanceof Blob)) throw new Error('브라우저의 파일 선택기에서 파일을 선택해 주세요.');
      return record(file.name, file, {source:{app:'import'}}, true);
    }));
  }
  async function update(id, patch = {}) {
    const item = await transaction(['items','folders'], 'readwrite', async tx => {
      const items = tx.objectStore('items');
      const item = requireItem(await requestResult(items.get(String(id))));
      if (typeof patch.name === 'string') item.name = patch.name.slice(0,200) || item.name;
      if (Array.isArray(patch.tags)) item.tags = tagsOf(patch.tags);
      if ('folder' in patch) item.folder = patch.folder && await requestResult(tx.objectStore('folders').getKey(patch.folder)) ? patch.folder : null;
      if ('starred' in patch) item.starred = !!patch.starred;
      if ('rating' in patch) item.rating = Math.max(0, Math.min(5, Math.round(Number(patch.rating) || 0)));
      for (const key of ['width','height','duration']) if (Number.isFinite(patch[key])) item[key] = patch[key];
      await requestResult(items.put(item));
      return item;
    });
    metadata.set(item.id, item);
    changed();
    return item;
  }

  async function remove(selection) {
    const ids = idsOf(selection);
    if (!ids.length || !confirm((window.LucidLocale?.t('선택한 항목 {0}개를 이 브라우저의 라이브러리에서 삭제할까요?') ?? '선택한 항목 {0}개를 이 브라우저의 라이브러리에서 삭제할까요?').replace('{0}', ids.length))) return false;
    await transaction(['items','blobs'], 'readwrite', tx => Promise.all(ids.flatMap(id =>
      ['items','blobs'].map(store => requestResult(tx.objectStore(store).delete(id)))
    )));
    changed(ids);
    return true;
  }
  async function folder(action, {id, name, color} = {}) {
    const validColor = /^#[0-9a-f]{6}$/i.test(color);
    const result = await transaction(['folders','items'], 'readwrite', async tx => {
      const folders = tx.objectStore('folders');
      if (action === 'create') {
        const newFolder = {id:crypto.randomUUID(), name:String(name || '새 폴더').slice(0,80), color:validColor ? color : '#7c8cff'};
        await requestResult(folders.add(newFolder));
        return newFolder;
      }
      const found = await requestResult(folders.get(String(id)));
      if (!found) throw new Error('폴더를 찾을 수 없습니다.');
      if (action === 'rename') {
        found.name = String(name || found.name).slice(0,80);
        if (validColor) found.color = color;
        await requestResult(folders.put(found));
      } else if (action === 'delete') {
        const items = tx.objectStore('items');
        const affected = await requestResult(items.index('folder').getAll(found.id));
        await Promise.all([requestResult(folders.delete(found.id)), ...affected.map(item => requestResult(items.put({...item, folder:null})))]);
      } else throw new Error('알 수 없는 폴더 작업입니다.');
      return found;
    });
    changed();
    return result;
  }

  async function exportFiles(selection) {
    const items = await Promise.all(idsOf(selection).map(get));
    if (!items.length) return false;
    const links = items.map(item => downloadLink(item, urls.get(item.id)));
    if (links.length === 1) {
      document.body.append(links[0]);
      links[0].click();
      links[0].remove();
    } else {
      const list = document.createElement('ul');
      for (const link of links) {
        const row = document.createElement('li');
        row.append(link);
        list.append(row);
      }
      itemDialog('파일 내보내기', [list]);
    }
    return true;
  }
  function send(selection, target) {
    const ids = idsOf(selection);
    if (!ids.length) return false;
    if (typeof open !== 'function') throw new Error('편집기 열기를 사용할 수 없습니다.');
    if (target) return open(target, {libraryIds:ids});
    const dispatch = item => {
      const app = programFor(item);
      if (!app) throw new Error('이 파일을 열 수 있는 프로그램을 찾을 수 없습니다.');
      return open(app, {libraryIds:ids});
    };
    return metadata.has(ids[0]) ? dispatch(metadata.get(ids[0])) : get(ids[0]).then(dispatch);
  }
  function dispose() {
    for (const id of urls.keys()) forget(id);
    listeners.clear();
    channel?.close();
    globalThis.removeEventListener?.('storage', storageChanged);
    connection?.then(db => db.close(), () => {});
  }
  return {
    list, get, update, remove, folder, send, import:importFiles, importFiles, importPaths:importFiles, export:exportFiles,
    add:async (name, bytes, meta) => (await storeEntries([record(name, bytes, meta)]))[0],
    read:async id => new Uint8Array(await (await fileBlob(id)).arrayBuffer()),
    blob:fileBlob,
    url:id => urls.get(String(id)) || '',
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    copyImage(id) {
      if (!globalThis.ClipboardItem || !navigator.clipboard?.write) throw new Error('이 브라우저에서 이미지 복사를 지원하지 않습니다.');
      return navigator.clipboard.write([new ClipboardItem({'image/png':fileBlob(id).then(pngBlob)})]);
    },
    async reveal(id) {
      const item = await get(id);
      const description = document.createElement('p');
      description.setAttribute('translate', 'no');
      description.textContent = item.file + ' · ' + item.mime + ' · ' + item.size.toLocaleString() + ' bytes';
      itemDialog('라이브러리 파일 정보', [description, downloadLink(item, urls.get(item.id))]);
      return item;
    },
    dispose
  };
}
