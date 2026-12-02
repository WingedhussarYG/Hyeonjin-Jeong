// Writer PDF page tools: menu entries and dialogs for the operations in page-tools.js.
// installPageToolsUI(editor) adds them to the "페이지 관리" menu and returns the handler for those entries.
const escapeText = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const byId = id => document.getElementById(id);

const MENU = [
  ['organize', '페이지 정리 (순서·회전·삭제)…'],
  ['extract', '페이지 추출…'],
  ['split', '여러 파일로 나누기…'],
  ['insert', '다른 PDF에서 페이지 넣기…'],
  ['images-in', '이미지를 페이지로 추가…'],
  ['images-out', '페이지를 이미지로 저장…'],
  ['running', '머리말 · 꼬리말…'],
  ['watermark', '워터마크…'],
  ['bookmarks', '책갈피…'],
  ['find-redact', '문구 찾아 지우기…'],
  ['comments', '주석 목록…'],
  ['attachments', '첨부 파일…'],
  ['flatten', '주석 · 양식을 본문에 병합'],
  ['clear-info', '문서 정보 지우기']
];

// "1-3, 7, 10-" -> zero-based page indexes (in the order written).
export function parsePages(text, total) {
  const pages = [];
  for (const part of String(text).split(',').map(piece => piece.trim()).filter(Boolean)) {
    const match = /^(\d+)?\s*(-)?\s*(\d+)?$/.exec(part);
    if (!match || (!match[1] && !match[3])) throw Error('페이지 범위를 확인하세요: ' + part);
    const first = match[1] ? Number(match[1]) : 1;
    const last = match[2] ? (match[3] ? Number(match[3]) : total) : first;
    if (first < 1 || last > total || first > last) throw Error(`페이지 범위는 1–${total} 안에서 지정하세요: ` + part);
    for (let page = first; page <= last; page++) pages.push(page - 1);
  }
  if (!pages.length) throw Error('페이지 범위를 입력하세요.');
  return pages;
}

// Minimal ZIP writer (stored entries) for handing over several generated files at once.
const crcTable = Uint32Array.from({length:256}, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(bytes) { let crc = 0xffffffff; for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0; }
export function zipFiles(files) {
  const encoder = new TextEncoder(), chunks = [], directory = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name), crc = crc32(file.bytes), size = file.bytes.length;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);
    local.setUint32(14, crc, true); local.setUint32(18, size, true); local.setUint32(22, size, true); local.setUint16(26, name.length, true);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true); central.setUint16(4, 20, true); central.setUint16(6, 20, true); central.setUint16(8, 0x0800, true);
    central.setUint32(16, crc, true); central.setUint32(20, size, true); central.setUint32(24, size, true); central.setUint16(28, name.length, true); central.setUint32(42, offset, true);
    chunks.push(new Uint8Array(local.buffer), name, file.bytes);
    directory.push(new Uint8Array(central.buffer), name);
    offset += 30 + name.length + size;
  }
  const directorySize = directory.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true); end.setUint32(16, offset, true);
  return new Blob([...chunks, ...directory, new Uint8Array(end.buffer)], {type:'application/zip'});
}

export function installPageToolsUI(editor) {
  const menu = editor.q('pages');
  const group = document.createElement('optgroup');
  group.label = '페이지 도구';
  for (const [value, label] of MENU) group.append(new Option(label, 'tool:' + value));
  menu.append(group);
  if (!document.getElementById('pdf-page-tools-style')) {
    const style = document.createElement('style');
    style.id = 'pdf-page-tools-style';
    style.textContent = `.pdf-organize{display:grid;grid-template-columns:repeat(auto-fill,minmax(128px,1fr));gap:10px;max-height:56vh;overflow:auto;padding:4px;min-width:min(720px,80vw)}
.pdf-organize figure{margin:0;padding:6px;border:1px solid #cfd5df;border-radius:6px;background:#fff;text-align:center;cursor:grab}
.pdf-organize figure.dropped{opacity:.35}.pdf-organize figure.over{outline:2px solid #3b6fe0}
.pdf-organize canvas{max-width:100%;height:120px;object-fit:contain;background:#f4f5f7;transition:transform .15s}
.pdf-organize figcaption{font-size:12px;margin:4px 0}.pdf-organize .row{display:flex;gap:3px;justify-content:center}
.pdf-organize button{padding:2px 6px;font-size:12px}.pdf-tool-list{max-height:50vh;overflow:auto;min-width:min(560px,80vw)}
.pdf-tool-list table{width:100%;border-collapse:collapse;font-size:13px}.pdf-tool-list td,.pdf-tool-list th{padding:5px 6px;border-bottom:1px solid #dde1e8;text-align:left;vertical-align:top}`;
    document.head.append(style);
  }
  const stem = () => (editor.info?.name || 'document.pdf').replace(/\.pdf$/i, '');
  const total = () => editor.info.pages;
  const all = () => `1-${total()}`;
  const field = (label, control) => `<label class="field">${label}${control}</label>`;

  // Like editor.mutate, but hands back the operation's own result (counts and so on) after the view refresh.
  async function apply(method, ...args) {
    const result = await editor.call(method, ...args);
    await editor.refresh();
    editor.host.changed();
    return result;
  }
  async function withPassword(run) {
    try { return await run(''); }
    catch (error) { if (error.message !== 'PASSWORD_REQUIRED') throw error; return run(await editor.askPassword()); }
  }
  function pickMany(accept) {
    return new Promise(resolve => {
      const input = document.createElement('input');
      input.type = 'file'; input.accept = accept; input.multiple = true;
      input.onchange = () => resolve([...input.files]);
      input.oncancel = () => resolve([]);
      input.click();
    });
  }

  const tools = {
    async organize() {
      const count = total();
      if (count > 300) throw Error('페이지 정리 화면은 300쪽 이하 문서에서 사용할 수 있습니다. 추출·나누기를 이용하세요.');
      const state = Array.from({length:count}, (_, index) => ({index, turn:0, removed:false}));
      const done = editor.host.form('페이지 정리', '<p class="muted">끌어서 순서를 바꾸고, 각 쪽을 돌리거나 뺄 수 있습니다. 확인을 누르면 한 번에 적용됩니다.</p><div id="pdf-organize" class="pdf-organize"></div>',
        () => ({order:state.filter(item => !item.removed).map(item => item.index), turns:Object.fromEntries(state.filter(item => item.turn).map(item => [item.index, item.turn]))}));
      const grid = byId('pdf-organize'), thumbs = new Map();
      let dragged = null;
      const draw = () => {
        grid.replaceChildren(...state.map((item, position) => {
          const tile = document.createElement('figure');
          tile.draggable = true;
          tile.className = item.removed ? 'dropped' : '';
          const canvas = thumbs.get(item.index) || document.createElement('canvas');
          canvas.style.transform = `rotate(${item.turn}deg)`;
          const caption = document.createElement('figcaption');
          caption.textContent = `${position + 1}번째 · 원래 ${item.index + 1}쪽`;
          const row = document.createElement('div');
          row.className = 'row';
          const add = (label, title, run) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.title = title; b.onclick = () => { run(); draw(); }; row.append(b); };
          add('◀', '앞으로', () => { if (position > 0) [state[position - 1], state[position]] = [state[position], state[position - 1]]; });
          add('▶', '뒤로', () => { if (position < state.length - 1) [state[position + 1], state[position]] = [state[position], state[position + 1]]; });
          add('⟳', '오른쪽으로 90° 회전', () => { item.turn = (item.turn + 90) % 360; });
          add(item.removed ? '되살리기' : '빼기', '이 쪽을 결과에서 제외', () => { item.removed = !item.removed; });
          tile.ondragstart = () => { dragged = position; };
          tile.ondragover = event => { event.preventDefault(); tile.classList.add('over'); };
          tile.ondragleave = () => tile.classList.remove('over');
          tile.ondrop = event => { event.preventDefault(); if (dragged === null || dragged === position) return; const [moved] = state.splice(dragged, 1); state.splice(position, 0, moved); dragged = null; draw(); };
          tile.append(canvas, caption, row);
          return tile;
        }));
      };
      draw();
      (async () => {                                              // thumbnails arrive while the dialog is open
        for (let index = 0; index < count && grid.isConnected; index++) {
          const image = await editor.call('render', index, 0.22).catch(() => null);
          if (!image) continue;
          const canvas = document.createElement('canvas');
          canvas.width = image.width; canvas.height = image.height;
          canvas.getContext('2d').putImageData(new ImageData(image.pixels, image.width, image.height), 0, 0);
          thumbs.set(index, canvas);
          if (grid.isConnected) draw();
        }
      })();
      const plan = await done;
      if (!plan.order.length) throw Error('모든 쪽을 뺄 수는 없습니다.');
      editor.page = 0;
      await apply('arrange', plan);
      editor.host.toast(`페이지를 정리했습니다 (${plan.order.length}쪽).`);
    },
    async extract() {
      const text = await editor.host.form('페이지 추출', field(`추출할 쪽 (예: 1-3, 7) · 전체 ${total()}쪽`, `<input id="pdf-tool-range" type="text" value="${editor.page + 1}">`) + '<p class="muted">지정한 쪽만 담은 새 PDF를 저장합니다. 열려 있는 문서는 바뀌지 않습니다.</p>', () => byId('pdf-tool-range').value);
      const pages = parsePages(text, total());
      editor.host.download(await editor.call('extractPages', pages), `${stem()}_추출.pdf`, 'application/pdf');
    },
    async split() {
      const size = await editor.host.form('여러 파일로 나누기', field('한 파일에 담을 쪽수', `<input id="pdf-tool-size" type="number" min="1" max="${Math.max(1, total() - 1)}" value="1">`) + '<p class="muted">나눈 PDF들을 ZIP 하나로 저장합니다.</p>', () => Number(byId('pdf-tool-size').value));
      const parts = await editor.call('splitEvery', size);
      editor.host.download(zipFiles(parts), `${stem()}_나누기.zip`, 'application/zip');
      editor.host.toast(`${parts.length}개 파일로 나눴습니다.`);
    },
    async insert() {
      const file = await editor.pick('.pdf');
      if (!file) return;
      const bytes = new Uint8Array(await file.arrayBuffer());
      const choice = await editor.host.form('다른 PDF에서 페이지 넣기', `<p class="muted">${escapeText(file.name)}</p>` +
        field('가져올 쪽 (비우면 전체, 예: 2-5)', '<input id="pdf-tool-range" type="text" placeholder="전체">') +
        field(`넣을 위치: 이 쪽 번호 앞 (1–${total() + 1}, ${total() + 1} = 맨 뒤)`, `<input id="pdf-tool-at" type="number" min="1" max="${total() + 1}" value="${editor.page + 2}">`),
        () => ({range:byId('pdf-tool-range').value.trim(), at:Number(byId('pdf-tool-at').value)}));
      if (!Number.isInteger(choice.at) || choice.at < 1 || choice.at > total() + 1) throw Error('넣을 위치를 확인하세요.');
      // Source page numbers are checked by the engine, which knows the other file's length.
      const pages = choice.range ? parsePages(choice.range, 100000) : undefined;
      const info = await withPassword(password => apply('insertPages', bytes, password, {at:choice.at - 1, pages}));
      editor.host.toast(`${info.inserted}쪽을 넣었습니다.`);
    },
    async 'images-in'() {
      const files = await pickMany('image/png,image/jpeg');
      if (!files.length) return;
      const images = [];
      for (const file of files) images.push(new Uint8Array(await file.arrayBuffer()));
      await apply('imagePages', images);
      editor.host.toast(`이미지 ${images.length}장을 문서 끝에 추가했습니다.`);
    },
    async 'images-out'() {
      const choice = await editor.host.form('페이지를 이미지로 저장', field(`저장할 쪽 · 전체 ${total()}쪽`, `<input id="pdf-tool-range" type="text" value="${editor.page + 1}">`) +
        field('형식', '<select id="pdf-tool-format"><option value="png">PNG</option><option value="jpeg">JPEG</option></select>') +
        field('배율', '<select id="pdf-tool-scale"><option value="1">1× (72 dpi)</option><option value="2" selected>2× (144 dpi)</option><option value="3">3× (216 dpi)</option></select>'),
        () => ({range:byId('pdf-tool-range').value, format:byId('pdf-tool-format').value, scale:Number(byId('pdf-tool-scale').value)}));
      const pages = parsePages(choice.range, total());
      if (pages.length > 200) throw Error('한 번에 200쪽까지 저장할 수 있습니다.');
      const extension = choice.format === 'jpeg' ? 'jpg' : 'png', files = [];
      for (const page of pages) files.push({name:`${stem()}_${String(page + 1).padStart(3, '0')}.${extension}`, bytes:await editor.call('pageImage', page, choice.scale, choice.format)});
      if (files.length === 1) editor.host.download(files[0].bytes, files[0].name, 'image/' + choice.format);
      else editor.host.download(zipFiles(files), `${stem()}_이미지.zip`, 'application/zip');
    },
    async running() {
      const slots = band => ['left', 'center', 'right'].map((slot, at) => field(['왼쪽', '가운데', '오른쪽'][at], `<input id="pdf-run-${band}-${slot}" type="text">`)).join('');
      const choice = await editor.host.form('머리말 · 꼬리말', '<p class="muted">쓸 수 있는 기호: {page} 쪽 번호 · {pages} 전체 쪽수 · {date} 오늘 날짜 · {file} 파일 이름. 비워 둔 칸은 넣지 않으며, 이 프로그램으로 넣었던 같은 줄은 교체됩니다.</p>' +
        '<strong>머리말</strong>' + slots('header') + '<strong>꼬리말</strong>' + slots('footer') +
        field('글자 크기 (pt)', '<input id="pdf-run-size" type="number" min="6" max="36" value="10">') +
        field(`적용할 쪽 (예: 2-${total()})`, `<input id="pdf-tool-range" type="text" value="${all()}">`) +
        '<label class="field"><span><input id="pdf-run-skip" type="checkbox"> 범위의 첫 쪽은 건너뛰기</span></label>',
        () => ({bands:Object.fromEntries(['header', 'footer'].map(band => [band, Object.fromEntries(['left', 'center', 'right'].map(slot => [slot, byId(`pdf-run-${band}-${slot}`).value]))])),
          size:Number(byId('pdf-run-size').value), range:byId('pdf-tool-range').value, skipFirst:byId('pdf-run-skip').checked}));
      const pages = parsePages(choice.range, total());
      const from = Math.min(...pages), to = Math.max(...pages);
      let applied = 0;
      for (const band of ['header', 'footer']) {
        const texts = choice.bands[band];
        if (!Object.values(texts).some(text => text.trim())) continue;
        await apply('runningText', {band, ...texts, size:choice.size, from, to, skipFirst:choice.skipFirst});
        applied++;
      }
      if (!applied) throw Error('머리말이나 꼬리말에 넣을 내용을 입력하세요.');
    },
    async watermark() {
      const choice = await editor.host.form('워터마크', field('문구', '<input id="pdf-wm-text" type="text" value="대외비" maxlength="80">') +
        field('글자 크기 (pt)', '<input id="pdf-wm-size" type="number" min="8" max="300" value="64">') +
        field('기울기 (도)', '<input id="pdf-wm-angle" type="number" min="-90" max="90" value="45">') +
        field('불투명도 (%)', '<input id="pdf-wm-opacity" type="number" min="2" max="100" value="18">') +
        field('색', '<input id="pdf-wm-color" type="color" value="#808080">') +
        field('적용할 쪽', `<input id="pdf-tool-range" type="text" value="${all()}">`) +
        '<label class="field"><span><input id="pdf-wm-remove" type="checkbox"> 이 프로그램으로 넣은 워터마크 지우기</span></label>',
        () => ({text:byId('pdf-wm-text').value, size:Number(byId('pdf-wm-size').value), angle:Number(byId('pdf-wm-angle').value), opacity:Number(byId('pdf-wm-opacity').value) / 100,
          color:byId('pdf-wm-color').value, range:byId('pdf-tool-range').value, remove:byId('pdf-wm-remove').checked}));
      const pages = parsePages(choice.range, total());
      const info = await apply('watermark', {...choice, from:Math.min(...pages), to:Math.max(...pages)});
      editor.host.toast(choice.remove ? `${info.changed}쪽에서 워터마크를 지웠습니다.` : `${info.changed}쪽에 워터마크를 넣었습니다.`);
    },
    async bookmarks() {
      const outline = await editor.call('outline');
      const rows = (items, depth, top) => items.map((item, index) => `<tr><td style="padding-left:${6 + depth * 16}px">${escapeText(item.title)}</td><td>${item.page === null ? '' : item.page + 1}</td><td>` +
        (item.page === null ? '' : `<button type="button" data-go="${item.page}">이동</button>`) + (top ? ` <button type="button" data-drop="${index}">삭제</button>` : '') + '</td></tr>' + rows(item.children, depth + 1, false)).join('');
      const done = editor.host.form('책갈피', `<div class="pdf-tool-list" id="pdf-bookmarks"><table><tr><th>이름</th><th>쪽</th><th></th></tr>${rows(outline, 0, true) || '<tr><td colspan="3" class="muted">책갈피가 없습니다.</td></tr>'}</table></div>` +
        field(`새 책갈피 이름 (현재 ${editor.page + 1}쪽으로 연결)`, '<input id="pdf-bookmark-title" type="text">'), () => ({title:byId('pdf-bookmark-title').value.trim()}));
      let followUp = null;
      byId('pdf-bookmarks').onclick = event => {
        const button = event.target.closest('button');
        if (!button) return;
        followUp = button.dataset.go !== undefined ? {go:Number(button.dataset.go)} : {drop:Number(button.dataset.drop)};
        byId('workspace-ok')?.click();
      };
      const answer = await done;
      if (followUp?.go !== undefined) return editor.navigate(followUp.go);
      if (followUp?.drop !== undefined) { await apply('removeBookmark', followUp.drop); return editor.host.toast('책갈피를 삭제했습니다.'); }
      if (answer.title) { await apply('addBookmark', {title:answer.title, page:editor.page}); editor.host.toast('책갈피를 추가했습니다.'); }
    },
    async 'find-redact'() {
      const phrase = await editor.host.form('문구 찾아 지우기', field('지울 문구', `<input id="pdf-tool-phrase" type="text" value="${escapeText(editor.q('search').value)}">`) +
        '<p class="muted">문서 전체에서 이 문구가 있는 자리를 본문에서 완전히 제거합니다(가림 처리가 아니라 삭제). 저장 전까지는 실행 취소할 수 있습니다.</p>', () => byId('pdf-tool-phrase').value);
      const info = await apply('redactText', phrase);
      editor.host.toast(`${info.hits}곳을 지웠습니다.`);
    },
    async comments() {
      const list = await editor.call('comments');
      const done = editor.host.form('주석 목록', `<div class="pdf-tool-list" id="pdf-comment-list"><table><tr><th>쪽</th><th>종류</th><th>내용</th><th>작성자</th></tr>` +
        (list.map(item => `<tr data-page="${item.page}" style="cursor:pointer"><td>${item.page + 1}</td><td>${escapeText(item.kind || item.type)}</td><td>${escapeText(item.text).slice(0, 300)}</td><td>${escapeText(item.author)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">주석이 없습니다.</td></tr>') +
        '</table></div><label class="field"><span><input id="pdf-comment-save" type="checkbox"> 확인을 누르면 목록을 CSV로 저장</span></label>', () => ({save:byId('pdf-comment-save').checked}));
      let target = null;
      byId('pdf-comment-list').onclick = event => { const row = event.target.closest('tr[data-page]'); if (row) { target = Number(row.dataset.page); byId('workspace-ok')?.click(); } };
      const answer = await done;
      if (target !== null) return editor.navigate(target);
      if (answer.save) {
        const cell = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
        const csv = ['쪽,종류,내용,작성자', ...list.map(item => [item.page + 1, cell(item.kind || item.type), cell(item.text), cell(item.author)].join(','))].join('\r\n');
        editor.host.download('﻿' + csv, `${stem()}_주석.csv`, 'text/csv;charset=utf-8');
      }
    },
    async attachments() {
      const list = await editor.call('attachments');
      const done = editor.host.form('첨부 파일', `<div class="pdf-tool-list" id="pdf-attachment-list"><table><tr><th>이름</th><th>크기</th><th></th></tr>` +
        (list.map((item, index) => `<tr><td>${escapeText(item.file)}</td><td>${item.size ? Math.ceil(item.size / 1024) + ' KB' : ''}</td><td><button type="button" data-save="${index}">저장</button></td></tr>`).join('') || '<tr><td colspan="3" class="muted">이 PDF에는 첨부 파일이 없습니다.</td></tr>') + '</table></div>', () => true);
      let chosen = null;
      byId('pdf-attachment-list').onclick = event => { const button = event.target.closest('button[data-save]'); if (button) { chosen = list[Number(button.dataset.save)]; byId('workspace-ok')?.click(); } };
      await done;
      if (chosen) editor.host.download(await editor.call('attachmentBytes', chosen.name), chosen.file.replace(/[\\/:*?"<>|]/g, '_'), chosen.type || 'application/octet-stream');
    },
    async flatten() {
      if (!confirm('주석과 양식 입력란을 본문에 합칩니다. 합친 뒤에는 개별 수정이 안 됩니다. 계속할까요?')) return;
      await apply('flattenAll');
      editor.host.toast('주석과 양식을 본문에 병합했습니다.');
    },
    async 'clear-info'() {
      if (!confirm('제목 · 작성자 · 주제 · 키워드 · 작성 프로그램 정보와 XMP 메타데이터를 지웁니다. 계속할까요?')) return;
      await apply('clearInfo');
      editor.host.toast('문서 정보를 지웠습니다. PDF 사본을 저장하세요.');
    }
  };

  // Called by PDFEditor.pageMenu; returns true when the value belonged to this module.
  return async value => {
    if (!value.startsWith('tool:')) return false;
    const run = tools[value.slice(5)];
    if (run) await run();
    return true;
  };
}
