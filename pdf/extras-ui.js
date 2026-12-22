// Dialogs for the operations in extras.js: pages, links, stamps, attachments, outline, annotations, forms, privacy,
// security, size reduction, printing and reading views. page-tools-ui.js lists them in the menus.
import {fontPicker} from './local-fonts.js';
import {PRIVATE_PATTERNS} from './extras.js';

const escapeText = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const byId = id => document.getElementById(id);
const field = (label, control) => `<label class="field">${label}${control}</label>`;
const check = (id, label, on = false) => `<label class="pdf-check"><input id="${id}" type="checkbox" ${on ? 'checked' : ''}> ${label}</label>`;
const STAMPS = ['승인', '반려', '접수', '검토 완료', '기밀', '대외비', '초안', '최종본', '긴급', '사본', '원본대조필', 'APPROVED', 'CONFIDENTIAL', 'DRAFT'];
const ENDS = [['None', '없음'], ['OpenArrow', '열린 화살표'], ['ClosedArrow', '닫힌 화살표'], ['Circle', '원'], ['Square', '사각형'], ['Diamond', '마름모'], ['Butt', '막대'], ['Slash', '빗금']];
const authorName = () => { try { return localStorage.getItem('lucid-pdf-author') || ''; } catch { return ''; } };

export function addExtraStyle() {
  if (byId('pdf-extras-style')) return;
  const style = document.createElement('style');
  style.id = 'pdf-extras-style';
  style.textContent = `.pdf-check{display:block;margin:7px 0;font-size:13px}.pdf-check input{width:auto;margin-right:4px}.pdf-choice{display:flex;gap:16px;flex-wrap:wrap;margin:8px 0;font-size:13px}.pdf-choice input{width:auto}
.pdf-side{width:172px;min-width:172px;background:#fff;border-right:1px solid var(--line);display:flex;flex-direction:column;font-size:12px}.pdf-side[hidden]{display:none}.pdf-side-tabs{display:flex;border-bottom:1px solid var(--line)}.pdf-side-tabs button{flex:1;border-radius:0;font-size:12px;padding:8px 4px}.pdf-side-tabs .selected{color:#a43819;box-shadow:inset 0 -2px #e3643c}
.pdf-side-list{flex:1;overflow:auto;padding:10px}.pdf-thumb{display:block;width:100%;padding:6px;margin-bottom:8px;border:1px solid transparent;text-align:center;font-size:11px}.pdf-thumb.selected{border-color:#e3643c;background:#fff1e9}.pdf-thumb canvas{display:block;margin:0 auto 4px;max-width:100%;background:#fff;box-shadow:0 1px 4px #0003;min-height:60px}
.pdf-outline-row{display:block;width:100%;text-align:left;white-space:normal;font-size:12px;padding:5px 4px;overflow-wrap:anywhere}.pdf-link-row{display:flex;gap:3px;align-items:flex-start}.pdf-link-row .pdf-link{flex:1;min-width:0}.pdf-link-row button{padding:3px 6px;font-size:11px;border:1px solid #dde1e6}
.pdf-align{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin:8px 0}.pdf-align button{border:1px solid #dde1e6;font-size:11px;padding:5px 2px}.pdf-property-grid select{width:100%;min-width:0;font-size:12px}.pdf-tools input[type=color]{width:30px;height:28px;padding:1px;border:1px solid #dde1e6;border-radius:4px;background:#fff}
.pdf-reader{position:fixed;inset:0;z-index:60;background:#3b3f46;display:flex;flex-direction:column}.pdf-reader-bar{display:flex;gap:8px;align-items:center;padding:7px 14px;background:#20242d;color:#fff;font-size:13px}.pdf-reader-bar button,.pdf-reader-bar select{background:#353b47;color:#fff;border:1px solid #4d5564;border-radius:4px;padding:5px 10px;font-size:12px}
.pdf-reader-area{flex:1;overflow:auto;display:flex;flex-direction:column;align-items:center;gap:14px;padding:14px;outline:0}.pdf-reader-row{display:flex;gap:6px;justify-content:center}.pdf-reader-page{background:#fff;position:relative;overflow:hidden;flex:none}.pdf-reader-page img{position:absolute;left:50%;top:50%}
.pdf-reader[data-mode=slides]{background:#000}.pdf-reader[data-mode=slides] .pdf-reader-area{justify-content:center;overflow:hidden;padding:0;cursor:pointer}
#pdf-print-root{display:none}@media print{body.pdf-printing>*{display:none!important}body.pdf-printing{display:block!important;height:auto!important;background:#fff!important}body.pdf-printing>#pdf-print-root{display:block!important}.pdf-print-sheet{break-after:page;width:100%;height:100vh;display:grid;gap:3mm;place-items:center;overflow:hidden}.pdf-print-sheet:last-child{break-after:auto}.pdf-print-sheet img{max-width:100%;max-height:100%;object-fit:contain;min-width:0;min-height:0}}`;
  document.head.append(style);
}

export const extraTools = (editor, {apply, stem, total, withPassword, parsePages}) => {
  const {host} = editor, form = (...args) => host.form(...args);
  const pagesOf = text => parsePages(text, total());
  const readFile = async accept => { const file = await editor.pick(accept); return file ? {name:file.name, type:file.type, bytes:new Uint8Array(await file.arrayBuffer())} : null; };
  const save = (data, suffix, type = 'application/pdf') => host.download(data, stem() + suffix, type);
  let clipboard = null;

  async function linkForm(title, link) {
    const kind = link.file ? 'file' : link.page !== null && link.page !== undefined ? 'page' : 'uri';
    const done = form(title, `<div class="pdf-choice">${[['page', '이 문서의 페이지'], ['uri', '웹 · 메일 주소'], ['file', '다른 PDF 파일']].map(([value, label]) => `<label><input type="radio" name="pdf-link-kind" value="${value}" ${value === kind ? 'checked' : ''}> ${label}</label>`).join('')}</div>
      <div data-kind="page">${field(`이동할 쪽 (1–${total()})`, `<input id="pdf-link-page" type="number" min="1" max="${total()}" value="${(link.page ?? editor.page) + 1}">`)}</div>
      <div data-kind="uri">${field('주소', `<input id="pdf-link-uri" type="text" placeholder="https://… 또는 name@example.com" value="${escapeText(kind === 'uri' ? link.uri || '' : '')}">`)}</div>
      <div data-kind="file">${field('파일 이름 또는 상대 경로', `<input id="pdf-link-file" type="text" placeholder="부록.pdf" value="${escapeText(link.file || '')}">`)}<p class="muted">이 PDF와 같은 폴더를 기준으로 연결합니다. 데스크톱 PDF 프로그램에서 열립니다.</p></div>
      <div class="pdf-property-grid"><label>테두리<select id="pdf-link-style">${[['none', '없음'], ['solid', '실선'], ['dashed', '점선'], ['underline', '밑줄']].map(([value, label]) => `<option value="${value}" ${value === (link.style || 'none') ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      <label>두께<input id="pdf-link-width" type="number" min="0.5" max="12" step="0.5" value="${link.width || 1}"></label><label>색상<input id="pdf-link-color" type="color" value="${link.color || '#2563eb'}"></label></div>`, () => {
      const chosen = document.querySelector('[name=pdf-link-kind]:checked').value;
      const target = chosen === 'page' ? {page:Number(byId('pdf-link-page').value) - 1} : chosen === 'uri' ? {uri:byId('pdf-link-uri').value} : {file:byId('pdf-link-file').value};
      return {target, look:{style:byId('pdf-link-style').value, width:Number(byId('pdf-link-width').value), color:byId('pdf-link-color').value}};
    });
    const show = () => { const value = document.querySelector('[name=pdf-link-kind]:checked')?.value; for (const part of document.querySelectorAll('#modal-content [data-kind]')) part.hidden = part.dataset.kind !== value; };
    for (const radio of document.querySelectorAll('[name=pdf-link-kind]')) radio.onchange = show;
    show();
    return done;
  }

  return {
    // ---- pages --------------------------------------------------------------------------------
    'rotate-left'() { return editor.mutate('pageAction', editor.page, 'rotate-left'); },
    async duplicate() {
      const text = await form('페이지 복제', field(`복제할 쪽 (예: 1-3, 7) · 전체 ${total()}쪽`, `<input id="pdf-tool-range" type="text" value="${editor.page + 1}">`) + '<p class="muted">복제한 쪽은 지정한 마지막 쪽 바로 뒤에 들어갑니다.</p>', () => byId('pdf-tool-range').value);
      const info = await apply('duplicatePages', pagesOf(text));
      host.toast(`${info.inserted}쪽을 복제했습니다.`);
    },
    async 'delete-range'() {
      const text = await form('여러 쪽 삭제', field(`삭제할 쪽 (예: 2, 5-7) · 전체 ${total()}쪽`, `<input id="pdf-tool-range" type="text" value="${editor.page + 1}">`), () => byId('pdf-tool-range').value);
      await apply('deletePages', pagesOf(text));
      host.toast('페이지를 삭제했습니다.');
    },
    async 'rotate-range'() {
      const choice = await form('여러 쪽 회전', field(`회전할 쪽 · 전체 ${total()}쪽`, `<input id="pdf-tool-range" type="text" value="1-${total()}">`) + field('방향', '<select id="pdf-tool-turn"><option value="90">오른쪽으로 90°</option><option value="-90">왼쪽으로 90°</option><option value="180">180°</option></select>'), () => ({range:byId('pdf-tool-range').value, turn:Number(byId('pdf-tool-turn').value)}));
      await apply('rotatePages', pagesOf(choice.range), choice.turn);
      host.toast('페이지를 회전했습니다.');
    },
    async 'page-copy'() { clipboard = await editor.call('extractPages', [editor.page]); host.toast(`${editor.page + 1}쪽을 복사했습니다. ‘페이지 붙여넣기’로 다른 위치나 다른 문서에 넣을 수 있습니다.`); },
    async 'page-cut'() { if (total() === 1) throw Error('마지막 페이지는 잘라낼 수 없습니다.'); clipboard = await editor.call('extractPages', [editor.page]); await apply('deletePages', [editor.page]); host.toast('페이지를 잘라냈습니다.'); },
    async 'page-paste'() {
      if (!clipboard) throw Error('먼저 페이지를 복사하거나 잘라내세요.');
      await editor.call('insertPages', clipboard, '', {at:editor.page + 1});
      editor.page += 1; editor.side.changed(); await editor.refresh(); host.changed();
    },
    async replace() {
      const file = await readFile('.pdf');
      if (!file) return;
      const choice = await form('페이지 바꾸기', `<p class="muted" translate="no">${escapeText(file.name)}</p>` + field('바꿀 쪽: 처음', `<input id="pdf-tool-from" type="number" min="1" max="${total()}" value="${editor.page + 1}">`) + field('바꿀 쪽: 끝', `<input id="pdf-tool-to" type="number" min="1" max="${total()}" value="${editor.page + 1}">`) + field('가져올 쪽 (비우면 전체, 예: 2-5)', '<input id="pdf-tool-range" type="text" placeholder="전체">'),
        () => ({from:Number(byId('pdf-tool-from').value) - 1, to:Number(byId('pdf-tool-to').value) - 1, range:byId('pdf-tool-range').value.trim()}));
      const info = await withPassword(password => apply('replacePages', file.bytes, password, {from:choice.from, to:choice.to, pages:choice.range ? parsePages(choice.range, 100000) : undefined}));
      host.toast(`${choice.to - choice.from + 1}쪽을 새 ${info.inserted}쪽으로 바꿨습니다.`);
    },

    // ---- links, stamps, files -----------------------------------------------------------------
    link() { editor.setTool('link'); },
    async 'link-new'(rect) {
      const {target, look} = await linkForm('링크 추가', {});
      await editor.mutate('addLink', editor.page, rect, target, look);
      host.toast('링크를 추가했습니다.');
    },
    async 'link-edit'(link) {
      const {target, look} = await linkForm('링크 수정', link);
      await editor.mutate('updateLink', editor.page, link.id, link.rect, target, look);
    },
    async stamp() {
      let picker;
      const last = editor.stamp || {text:'승인', color:'#c62828', font:'', date:false};
      const done = form('스탬프', field('문구', `<input id="pdf-stamp-text" type="text" maxlength="60" list="pdf-stamp-list" value="${escapeText(last.text)}"><datalist id="pdf-stamp-list">${STAMPS.map(item => `<option value="${item}">`).join('')}</datalist>`) +
        `<div class="pdf-choice">${STAMPS.slice(0, 11).map(item => `<button type="button" data-stamp="${item}" style="border:1px solid #ccd2da;padding:4px 9px">${item}</button>`).join('')}</div><div class="field">글꼴<div id="pdf-stamp-font"></div></div>` +
        field('색상', `<input id="pdf-stamp-color" type="color" value="${last.color}">`) + check('pdf-stamp-date', '오늘 날짜를 아래 줄에 넣기', last.date) + '<p class="muted">확인을 누른 뒤 페이지에서 넣을 자리를 드래그하거나 클릭하세요.</p>',
        () => ({text:byId('pdf-stamp-text').value.trim(), color:byId('pdf-stamp-color').value, font:picker.value, date:byId('pdf-stamp-date').checked}));
      picker = fontPicker(byId('pdf-stamp-font'), editor.fonts, {value:last.font || null, onerror:host.error});
      for (const button of document.querySelectorAll('[data-stamp]')) button.onclick = () => { byId('pdf-stamp-text').value = button.dataset.stamp; };
      const stamp = await done;
      if (!stamp.text) throw Error('스탬프 문구를 입력하세요.');
      await editor.fonts.ensure([stamp.font]);
      editor.stamp = stamp;
      editor.setTool('stamp');
    },
    async 'attach-add'() {
      const file = await readFile('');
      if (!file) return;
      await apply('attachFile', file.name, file.type, file.bytes);
      host.toast(`${file.name}을(를) 문서에 첨부했습니다.`);
    },
    async 'attach-pin'(point) {
      const file = await readFile('');
      if (!file) return;
      await editor.mutate('attachFile', file.name, file.type, file.bytes, {page:editor.page, point});
      host.toast('페이지에 파일을 첨부했습니다.');
    },
    async outline() {
      const lines = [], walk = (items, depth) => { for (const item of items) { lines.push('\t'.repeat(depth) + item.title + ' ' + (item.page === null ? '-' : item.page + 1)); walk(item.children, depth + 1); } };
      walk(await editor.call('outline'), 0);
      const done = form('목차 편집', `<p class="muted">한 줄에 하나씩 <strong>이름 쪽번호</strong>로 적습니다. 줄 앞에 탭이나 공백 두 칸을 넣으면 하위 목차가 됩니다. 쪽 연결이 없는 항목은 번호 자리에 -를 적습니다.</p><textarea id="pdf-outline-text" rows="16" spellcheck="false" style="width:min(620px,80vw);font-family:monospace;tab-size:4" placeholder="1장 서론 1&#10;&#9;1.1 배경 2&#10;2장 본론 5">${escapeText(lines.join('\n'))}</textarea>`, () => {
        return byId('pdf-outline-text').value.split('\n').filter(line => line.trim()).map(line => {
          const [, indent, title, page] = /^(\s*)(.*?)(?:\s+(\d+|-))?\s*$/.exec(line);
          return {title:title || page, page:/^\d+$/.test(page || '') && title ? Number(page) - 1 : null, depth:Math.floor(indent.replace(/\t/g, '  ').length / 2)};
        });
      });
      byId('pdf-outline-text').onkeydown = event => { if (event.key === 'Tab') { event.preventDefault(); const box = event.target; box.setRangeText('\t', box.selectionStart, box.selectionEnd, 'end'); } };
      await apply('setOutline', await done);
      host.toast('목차를 저장했습니다.');
    },

    // ---- annotations --------------------------------------------------------------------------
    async 'annotations-out'() { save(await editor.call('annotationFile'), '_주석.pdf'); host.toast('주석만 담은 PDF를 저장했습니다. ‘주석 가져오기’로 같은 쪽 구성의 문서에 넣을 수 있습니다.'); },
    async 'annotations-in'() {
      const file = await readFile('.pdf');
      if (!file) return;
      const info = await withPassword(password => apply('importAnnotations', file.bytes, password));
      host.toast(`주석 ${info.added}개를 가져왔습니다.`);
    },
    async 'annotations-clear'() {
      const choice = await form('주석 모두 삭제', field('종류', '<select id="pdf-tool-group"><option value="all">모든 주석</option><option value="mark">형광펜 · 밑줄 · 취소선</option><option value="comment">메모</option><option value="draw">도형 · 펜</option><option value="text">텍스트 상자</option><option value="stamp">스탬프 · 그림</option></select>') + field('쪽 (비우면 전체)', '<input id="pdf-tool-range" type="text" placeholder="전체">'), () => ({group:byId('pdf-tool-group').value, range:byId('pdf-tool-range').value.trim()}));
      const info = await apply('deleteAnnotations', {group:choice.group, pages:choice.range ? pagesOf(choice.range) : undefined});
      host.toast(`주석 ${info.removed}개를 삭제했습니다.`);
    },
    async author() {
      const name = await form('주석 작성자', field('새로 추가하는 주석에 기록할 이름', `<input id="pdf-author" type="text" maxlength="60" value="${escapeText(authorName())}">`) + '<p class="muted">이 이름은 이 브라우저에만 저장되며, 주석을 추가하면 PDF 파일에 함께 기록됩니다.</p>', () => byId('pdf-author').value.trim());
      try { localStorage.setItem('lucid-pdf-author', name); } catch {}
    },
    async 'flatten-annotations'() { if (!confirm('주석을 본문에 합칩니다. 합친 뒤에는 따로 고칠 수 없습니다. 계속할까요?')) return; await apply('flatten', {widgets:false}); host.toast('주석을 본문에 병합했습니다.'); },
    async 'flatten-forms'() { if (!confirm('양식 입력란을 본문에 합칩니다. 합친 뒤에는 입력할 수 없습니다. 계속할까요?')) return; await apply('flatten', {annotations:false}); host.toast('양식을 본문에 병합했습니다.'); },

    // ---- forms --------------------------------------------------------------------------------
    async 'forms-out'() {
      const tree = new Map();
      for (const {name, value} of await editor.call('formData')) {
        let level = tree;
        name.split('.').forEach((part, at, parts) => { if (!level.has(part)) level.set(part, {value:null, children:new Map()}); const entry = level.get(part); if (at === parts.length - 1) entry.value = value; level = entry.children; });
      }
      const write = level => [...level].map(([name, entry]) => `<field name="${escapeText(name)}">${entry.value === null ? '' : `<value>${escapeText(entry.value)}</value>`}${write(entry.children)}</field>`).join('\n');
      save(`<?xml version="1.0" encoding="UTF-8"?>\n<xfdf xmlns="http://ns.adobe.com/xfdf/" xml:space="preserve"><fields>\n${write(tree)}\n</fields></xfdf>\n`, '_양식.xfdf', 'application/vnd.adobe.xfdf');
    },
    async 'forms-in'() {
      const file = await readFile('.xfdf,.xml');
      if (!file) return;
      const xml = new DOMParser().parseFromString(new TextDecoder().decode(file.bytes), 'application/xml'), values = [];
      if (xml.querySelector('parsererror')) throw Error('XFDF 양식 데이터 파일이 아닙니다.');
      const walk = (node, prefix) => { for (const child of node.children) if (child.localName === 'field') { const name = prefix + child.getAttribute('name'), value = [...child.children].find(item => item.localName === 'value'); if (value) values.push({name, value:value.textContent}); walk(child, name + '.'); } };
      for (const fields of xml.getElementsByTagNameNS('*', 'fields')) walk(fields, '');
      if (!values.length) throw Error('이 파일에는 양식 값이 없습니다.');
      const info = await apply('importFormData', values);
      host.toast(`양식 ${info.filled}개 항목을 채웠습니다.`);
    },
    async 'forms-reset'() { if (!confirm('모든 양식 입력값을 처음 상태로 되돌릴까요?')) return; await apply('resetForms'); host.toast('양식을 초기화했습니다.'); },

    // ---- privacy and security -----------------------------------------------------------------
    async privacy() {
      const choice = await form('개인정보 찾아 지우기', `<p class="muted">본문에서 개인정보 형식을 찾습니다. 다음 화면에서 지울 항목을 고릅니다.</p>${Object.entries(PRIVATE_PATTERNS).map(([key, rule]) => check('pdf-private-' + key, rule.label, true)).join('')}` + field('쪽 (비우면 전체, 예: 1, 3, 5-7)', '<input id="pdf-tool-range" type="text" placeholder="전체">'),
        () => ({kinds:Object.keys(PRIVATE_PATTERNS).filter(key => byId('pdf-private-' + key).checked), range:byId('pdf-tool-range').value.trim()}));
      if (!choice.kinds.length) throw Error('찾을 종류를 하나 이상 선택하세요.');
      const hits = await editor.call('findPrivate', choice.kinds, choice.range ? pagesOf(choice.range) : undefined);
      if (!hits.length) return host.toast('해당하는 개인정보를 찾지 못했습니다. 그림으로 된 글자나 줄이 나뉜 번호는 찾을 수 없으니 직접 확인하세요.');
      const chosen = await form(`찾은 개인정보 ${hits.length}건`, `<div class="pdf-tool-list"><table><tr><th><input id="pdf-private-all" type="checkbox" checked aria-label="모두 선택"></th><th>쪽</th><th>종류</th><th>내용</th></tr>${hits.map((hit, at) => `<tr><td><input type="checkbox" data-hit="${at}" checked aria-label="선택"></td><td>${hit.page + 1}</td><td>${hit.label}</td><td translate="no">${escapeText(hit.text)}</td></tr>`).join('')}</table></div>${check('pdf-private-black', '지운 자리를 검게 표시', true)}<p class="muted">확인을 누르면 선택한 내용이 본문에서 삭제됩니다. 저장 전에는 되돌릴 수 있습니다. 그림 속 글자나 두 줄로 나뉜 번호는 찾지 못합니다.</p>`,
        () => ({areas:[...document.querySelectorAll('[data-hit]:checked')].map(box => hits[Number(box.dataset.hit)]), black:byId('pdf-private-black').checked}));
      if (!chosen.areas.length) return;
      const info = await apply('redactAreas', chosen.areas, chosen.black);
      host.toast(`${info.cleared}곳을 지웠습니다. PDF 사본을 저장하세요.`);
    },
    async 'redact-area'(rect) {
      const choice = await form('영역 삭제', `<p>선택한 영역의 글자·그림·도형을 실제로 삭제합니다.</p>` + field(`적용할 쪽 (예: 1, 3, 5-7) · 전체 ${total()}쪽`, `<input id="pdf-tool-range" type="text" value="${editor.page + 1}">`) + check('pdf-redact-black', '지운 자리를 검게 표시', true) + '<p class="muted">같은 위치를 지정한 모든 쪽에서 지웁니다. 저장 전에는 되돌릴 수 있습니다.</p>', () => ({range:byId('pdf-tool-range').value, black:byId('pdf-redact-black').checked}));
      const pages = [...new Set(pagesOf(choice.range))];
      await apply('redactAreas', pages.map(page => ({page, rect})), choice.black);
      host.toast(`${pages.length}쪽에서 영역을 지웠습니다.`);
    },
    async security() {
      const info = await editor.call('securityInfo');
      if (info.encrypted && !info.owner) {
        const password = await form('권한 암호 확인', '<p>이 문서의 보안을 바꾸려면 권한 암호가 필요합니다.</p>' + field('권한 암호', '<input id="pdf-owner-password" type="password" autocomplete="off">'), () => byId('pdf-owner-password').value);
        await editor.call('unlock', password); await editor.refresh();
      }
      const done = form('문서 보안', `<p>현재 보안: <strong>${info.encrypted ? `암호 문서 (${info.method})` : '없음'}</strong></p><div class="pdf-choice">${[['set', '암호 설정'], ['keep', '그대로 두기'], ...(info.encrypted ? [['none', '암호 제거']] : [])].map(([value, label], at) => `<label><input type="radio" name="pdf-security" value="${value}" ${at ? '' : 'checked'}> ${label}</label>`).join('')}</div>
        <div id="pdf-security-set">${field('문서 열기 암호 (비우면 암호 없이 열림)', '<input id="pdf-sec-open" type="password" autocomplete="new-password">')}${field('열기 암호 확인', '<input id="pdf-sec-open2" type="password" autocomplete="new-password">')}${field('권한 암호 (편집·제한 해제용)', '<input id="pdf-sec-owner" type="password" autocomplete="new-password">')}${field('권한 암호 확인', '<input id="pdf-sec-owner2" type="password" autocomplete="new-password">')}
        ${field('암호화 방식', '<select id="pdf-sec-method"><option value="aes-256">AES 256비트 (권장)</option><option value="aes-128">AES 128비트</option><option value="rc4-128">RC4 128비트 (오래된 프로그램용)</option></select>')}
        ${check('pdf-sec-print', '인쇄 금지')}${check('pdf-sec-copy', '내용 복사 금지')}${check('pdf-sec-note', '주석 추가 금지')}${check('pdf-sec-edit', '문서 편집 금지')}<p class="muted">암호는 5자 이상으로 정하세요. 금지 항목은 권한 암호로 문서를 열면 풀립니다. ‘사본 저장’을 눌러야 적용되며, 암호는 문서를 닫으면 잊어버립니다.</p></div>`, () => {
        const mode = document.querySelector('[name=pdf-security]:checked').value;
        if (mode === 'keep') return {};
        if (mode === 'none') return {removePassword:true};
        const open = byId('pdf-sec-open').value, owner = byId('pdf-sec-owner').value;
        if (open !== byId('pdf-sec-open2').value) throw Error('열기 암호가 일치하지 않습니다.');
        if (owner !== byId('pdf-sec-owner2').value) throw Error('권한 암호가 일치하지 않습니다.');
        if (!open && !owner) throw Error('열기 암호나 권한 암호를 입력하세요.');
        for (const value of [open, owner]) if (value && value.length < 5) throw Error('암호는 5자 이상이어야 합니다.');
        const limits = {print:4 | 2048, copy:16, note:32 | 256, edit:8 | 1024}, chosen = Object.keys(limits).filter(key => byId('pdf-sec-' + key).checked);
        if (chosen.length && !owner) throw Error('금지 항목을 쓰려면 권한 암호가 필요합니다.');
        if (chosen.length && owner === open) throw Error('열기 암호와 권한 암호를 서로 다르게 정하세요.');
        return {password:open, ownerPassword:owner, method:byId('pdf-sec-method').value, permissions:chosen.reduce((bits, key) => bits & ~limits[key], -4)};
      });
      for (const radio of document.querySelectorAll('[name=pdf-security]')) radio.onchange = () => { byId('pdf-security-set').hidden = document.querySelector('[name=pdf-security]:checked').value !== 'set'; };
      const security = await done;
      host.setSecurity(security);
      if (security.removePassword) host.toast('다음 저장부터 암호를 제거합니다. ‘사본 저장’을 누르세요.');
      else if (security.method) host.toast('다음 저장에 암호를 적용합니다. ‘사본 저장’을 누르세요.');
    },

    // ---- document -----------------------------------------------------------------------------
    async reduce() {
      const choice = await form('파일 크기 줄이기', field('그림 해상도', '<select id="pdf-tool-dpi"><option value="96">96 dpi · 화면용 (가장 작음)</option><option value="150" selected>150 dpi · 일반 문서</option><option value="200">200 dpi · 사무용 인쇄</option><option value="300">300 dpi · 고품질 인쇄</option></select>') + field('그림 품질', '<select id="pdf-tool-quality"><option value="55">낮음</option><option value="75" selected>보통</option><option value="90">높음</option></select>') + check('pdf-tool-gray', '그림을 흑백으로 변환') + '<p class="muted">줄인 사본을 따로 저장합니다. 열려 있는 문서는 바뀌지 않습니다.</p>', () => ({dpi:Number(byId('pdf-tool-dpi').value), quality:Number(byId('pdf-tool-quality').value), gray:byId('pdf-tool-gray').checked}));
      const result = await editor.call('reduce', choice), size = value => value > 1048576 ? (value / 1048576).toFixed(1) + 'MB' : Math.ceil(value / 1024) + 'KB';
      if (result.after >= result.before * 0.99) return host.toast(`이미 충분히 작은 문서입니다 (${size(result.before)}). 줄일 그림이 없습니다.`);
      save(result.bytes, '_압축.pdf');
      host.toast(`${size(result.before)} → ${size(result.after)} (그림 ${result.pictures}개를 줄였습니다)`);
    },
    async html() { save(await editor.call('html'), '.html', 'text/html;charset=utf-8'); },
    async fonts() {
      const list = await editor.call('fontList');
      await form('문서에 쓰인 글꼴', `<div class="pdf-tool-list"><table><tr><th>글꼴</th><th>종류</th><th>포함 여부</th></tr>${list.map(item => `<tr><td translate="no">${escapeText(item.name)}</td><td translate="no">${escapeText(item.type)}</td><td>${item.embedded ? item.subset ? '일부 글자 포함' : '전체 포함' : '포함 안 됨'}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">글꼴이 없습니다.</td></tr>'}</table></div>`, () => true);
    },
    async layers() {
      const list = await editor.call('layers');
      if (!list.length) return host.toast('이 문서에는 레이어가 없습니다.');
      const wanted = await form('레이어', `<p class="muted">화면에서 볼 레이어를 선택합니다. 문서에는 저장되지 않습니다.</p>${list.map(item => check('pdf-layer-' + item.id, `<span translate="no">${escapeText(item.name)}</span>`, item.visible)).join('')}`, () => list.map(item => [item.id, byId('pdf-layer-' + item.id).checked]));
      for (const [id, visible] of wanted) await editor.call('setLayer', id, visible);
      await editor.refresh();
    },
    async print() {
      if (!editor.info.permissions.print) throw Error('이 문서는 인쇄를 허용하지 않습니다.');
      const choice = await form('인쇄', field(`인쇄할 쪽 (예: 1-3, 7) · 전체 ${total()}쪽`, `<input id="pdf-tool-range" type="text" value="1-${total()}">`) + field('쪽 선택', '<select id="pdf-print-side"><option value="all">모두</option><option value="odd">홀수쪽만</option><option value="even">짝수쪽만</option></select>') + field('용지 한 장에', '<select id="pdf-print-up"><option value="1">1쪽</option><option value="2">2쪽</option><option value="4">4쪽</option></select>') + field('인쇄 품질', '<select id="pdf-print-dpi"><option value="150">보통 (150 dpi)</option><option value="220" selected>높음 (220 dpi)</option></select>') + check('pdf-print-notes', '주석과 양식도 인쇄', true) + '<p class="muted">프린터·매수·용지는 다음에 열리는 인쇄 창에서 고릅니다.</p>',
        () => ({range:byId('pdf-tool-range').value, side:byId('pdf-print-side').value, up:Number(byId('pdf-print-up').value), dpi:Number(byId('pdf-print-dpi').value), notes:byId('pdf-print-notes').checked}));
      const pages = pagesOf(choice.range).filter(page => choice.side === 'all' || (page % 2 === 0) === (choice.side === 'odd'));
      if (!pages.length) throw Error('인쇄할 쪽이 없습니다.');
      if (pages.length > 300) throw Error('한 번에 300쪽까지 인쇄할 수 있습니다.');
      byId('pdf-print-root')?.remove();
      const root = document.createElement('div'), urls = [], images = [];
      root.id = 'pdf-print-root';
      let sheet, wide = false;
      for (const [at, page] of pages.entries()) {
        editor.hint(`인쇄 준비 중 · ${at + 1}/${pages.length}`);
        const image = await editor.call('printImage', page, choice.dpi / 72, choice.notes), url = URL.createObjectURL(new Blob([image.bytes], {type:'image/jpeg'})), node = new Image();
        if (at === 0) wide = image.width > image.height;
        urls.push(url); node.src = url; images.push(node.decode());
        if (at % choice.up === 0) { sheet = document.createElement('div'); sheet.className = 'pdf-print-sheet'; root.append(sheet); }
        sheet.append(node);
      }
      const across = choice.up === 2 ? !wide : wide, columns = choice.up === 4 || (choice.up === 2 && across) ? 2 : 1, rows = choice.up / columns;
      for (const node of root.children) node.style.gridTemplate = `repeat(${rows},minmax(0,1fr)) / repeat(${columns},minmax(0,1fr))`;
      const style = document.createElement('style');
      style.textContent = `@page{size:${across ? 'landscape' : 'portrait'};margin:0}`;
      root.append(style); document.body.append(root);
      await Promise.all(images);
      document.body.classList.add('pdf-printing');
      const clean = () => { document.body.classList.remove('pdf-printing'); root.remove(); urls.forEach(url => URL.revokeObjectURL(url)); editor.hint(); };
      window.addEventListener('afterprint', clean, {once:true});
      window.print();
    },

    // ---- views --------------------------------------------------------------------------------
    'fit-width'() { return editor.fit('width'); },
    'fit-page'() { return editor.fit('page'); },
    'fit-height'() { return editor.fit('height'); },
    side() { editor.side.toggle(); },
    async 'toggle-annotations'() { editor.hideAnnotations = !editor.hideAnnotations; await editor.refresh(); host.toast(editor.hideAnnotations ? '주석을 숨겼습니다.' : '주석을 표시합니다.'); },
    async 'toggle-fields'() { editor.markFields = !editor.markFields; editor.drawOverlay(); host.toast(editor.markFields ? '양식 입력란을 강조합니다.' : '양식 강조를 껐습니다.'); },
    continuous() { return openReader(editor, 'continuous'); },
    double() { return openReader(editor, 'double'); },
    slides() { return openReader(editor, 'slides'); }
  };
};

// ---- the panel on the right: properties of the selected annotation -----------------------------------------------------
const TEXT_KINDS = ['text', 'stamp', 'footnote', 'endnote', 'marker', 'number'];
export function showProperties(editor, annotation) {
  const box = editor.q('properties'), {rect, style = {}, data} = annotation, textual = TEXT_KINDS.includes(data?.kind), stamp = data?.kind === 'stamp', disabled = annotation.readonly ? 'disabled' : '';
  const input = (id, label, value, more = 'type="number" step="1"') => `<label>${label}<input id="pdf-prop-${id}" ${more} value="${escapeText(value)}"></label>`;
  const select = (id, label, options, value) => `<label>${label}<select id="pdf-prop-${id}">${options.map(([key, text]) => `<option value="${key}" ${key === value ? 'selected' : ''}>${text}</option>`).join('')}</select></label>`;
  const colour = (textual ? data.color : style.color) || '#172333', filled = textual ? data.fill : style.fill, canFill = (textual && !stamp) || 'fill' in style;
  box.innerHTML = `<label class="field">내용<textarea id="pdf-prop-text" rows="4">${escapeText(annotation.text)}</textarea></label>${textual ? '<div class="field">글꼴<div id="pdf-prop-font"></div></div>' : ''}
    <div class="pdf-property-grid">${input('x', '왼쪽', Math.round(rect[0]))}${input('y', '위쪽', Math.round(rect[1]))}${input('w', '너비', Math.round(rect[2] - rect[0]))}${input('h', '높이', Math.round(rect[3] - rect[1]))}
    ${textual && !stamp ? input('size', '글자 크기', data.size || 12, 'type="number" min="5" max="400" step="0.5"') + select('align', '정렬', [['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽']], data.align || 'left') + select('spacing', '줄 간격', [['1', '1.0'], ['1.15', '1.15'], ['1.3', '1.3'], ['1.5', '1.5'], ['2', '2.0']], String(data.spacing || 1.3)) : ''}
    ${input('color', '색상', colour, 'type="color"')}
    ${canFill ? `<label>채우기<span style="display:flex;gap:4px"><input id="pdf-prop-filled" type="checkbox" style="width:auto" ${filled ? 'checked' : ''} aria-label="채우기 사용"><input id="pdf-prop-fill" type="color" value="${filled || '#ffffff'}"></span></label>` : ''}
    ${!textual && 'width' in style ? input('width', '선 굵기', style.width, 'type="number" min="0" max="40" step="0.5"') + select('dash', '선 모양', [['', '실선'], ['1', '점선']], style.dash ? '1' : '') : ''}
    ${style.ends ? select('start', '시작 모양', ENDS, style.ends[0]) + select('end', '끝 모양', ENDS, style.ends[1]) : ''}
    ${!stamp ? input('opacity', '불투명도(%)', textual ? data.opacity || 100 : style.opacity ?? 100, 'type="number" min="5" max="100"') : ''}${!textual && 'author' in style ? input('author', '작성자', style.author || '', 'type="text"') : ''}</div>
    <button id="pdf-prop-apply" class="action" ${disabled}>변경 적용</button><button id="pdf-prop-delete" ${disabled}>개체 삭제</button>`;
  const get = id => editor.q('prop-' + id);
  const picker = textual ? fontPicker(get('font'), editor.fonts, {value:data.font || '', onerror:editor.host.error}) : null;
  get('apply').onclick = editor.action(async () => {
    const [x, y, w, h] = ['x', 'y', 'w', 'h'].map(id => Number(get(id).value));
    if (!(w > 0 && h > 0)) throw Error('너비와 높이는 0보다 커야 합니다.');
    const next = [x, y, x + w, y + h], changes = {text:get('text').value};
    if (next.some((value, at) => Math.abs(value - [Math.round(rect[0]), Math.round(rect[1]), Math.round(rect[0]) + Math.round(rect[2] - rect[0]), Math.round(rect[1]) + Math.round(rect[3] - rect[1])][at]) > 0.01)) changes.rect = next;
    if (get('color').value !== colour) changes.color = get('color').value;
    if (canFill) { const value = get('filled').checked ? get('fill').value : null; if (value !== (filled || null)) changes.fill = value; }
    if (picker) { changes.font = picker.value; await editor.fonts.ensure([picker.value]); }
    if (get('size')) { changes.size = Number(get('size').value); changes.align = get('align').value; changes.spacing = Number(get('spacing').value); }
    if (get('width')) { changes.width = Number(get('width').value); changes.dash = !!get('dash').value; }
    if (get('start')) changes.ends = [get('start').value, get('end').value];
    if (get('opacity')) changes.opacity = Number(get('opacity').value);
    if (get('author')) changes.author = get('author').value;
    await editor.mutate('edit', editor.page, annotation.id, changes);
  });
  get('delete').onclick = editor.action(() => editor.mutate('delete', editor.page, annotation.id));
}
export function showGroup(editor) {
  editor.q('properties').innerHTML = `<p>개체 ${editor.group.length}개 선택</p><div class="pdf-align">${[['left', '왼쪽 맞춤'], ['center', '가로 가운데'], ['right', '오른쪽 맞춤'], ['top', '위쪽 맞춤'], ['middle', '세로 가운데'], ['bottom', '아래쪽 맞춤'], ['width', '너비 같게'], ['height', '높이 같게'], ['size', '크기 같게']].map(([mode, label]) => `<button data-align="${mode}">${label}</button>`).join('')}</div><button id="pdf-prop-delete">선택한 개체 삭제</button><p class="muted">크기는 먼저 선택한 개체를 기준으로 맞춥니다.</p>`;
  for (const button of editor.q('properties').querySelectorAll('[data-align]')) button.onclick = editor.action(() => editor.mutate('alignAnnotations', editor.page, editor.group.map(item => item.id), button.dataset.align));
  editor.q('prop-delete').onclick = editor.action(() => deleteSelected(editor));
}
export async function deleteSelected(editor) {
  const ids = (editor.group.length ? editor.group : [editor.selected]).filter(item => item?.id !== undefined && !item.readonly).map(item => item.id).sort((a, b) => b - a);
  if (!ids.length) return;
  for (const id of ids) await editor.call('delete', editor.page, id);
  editor.side.changed(); await editor.refresh(); editor.host.changed();
}
// Settings for a new text box: words, font, size, alignment and colours.
export async function textForm(editor, title, last = {}) {
  let picker;
  const done = editor.host.form(title, `<label class="field">내용<textarea id="pdf-edit-text" rows="5" maxlength="8000"></textarea></label><div class="field">글꼴<div id="pdf-text-font"></div></div><div class="pdf-property-grid"><label>글자 크기<input id="pdf-text-size" type="number" min="5" max="400" step="0.5" value="${last.size || 12}"></label><label>정렬<select id="pdf-text-align"><option value="left">왼쪽</option><option value="center">가운데</option><option value="right">오른쪽</option></select></label><label>글자 색<input id="pdf-text-color" type="color" value="${last.color || '#172333'}"></label><label>배경<span style="display:flex;gap:4px"><input id="pdf-text-filled" type="checkbox" style="width:auto" ${last.fill ? 'checked' : ''}><input id="pdf-text-fill" type="color" value="${last.fill || '#fff8c5'}"></span></label></div>`,
    () => ({text:byId('pdf-edit-text').value, font:picker.value, size:Number(byId('pdf-text-size').value) || 12, align:byId('pdf-text-align').value, color:byId('pdf-text-color').value, fill:byId('pdf-text-filled').checked ? byId('pdf-text-fill').value : null}));
  picker = fontPicker(byId('pdf-text-font'), editor.fonts, {value:last.font ?? null, onerror:editor.host.error});
  byId('pdf-text-align').value = last.align || 'left';
  byId('pdf-edit-text').focus();
  const answer = await done;
  await editor.fonts.ensure([answer.font]);
  return answer;
}
export {authorName};

// ---- the panel on the left: page pictures and the outline --------------------------------------------------------------
export class SidePanel {
  constructor(editor, root) {
    this.editor = editor; this.root = root; this.tab = 'pages'; this.version = 0; this.done = new Map();
    root.innerHTML = '<div class="pdf-side-tabs"><button data-tab="pages" class="selected">쪽</button><button data-tab="outline">목차</button></div><div class="pdf-side-list"></div>';
    this.list = root.querySelector('.pdf-side-list');
    for (const button of root.querySelectorAll('[data-tab]')) button.onclick = () => { this.tab = button.dataset.tab; for (const other of root.querySelectorAll('[data-tab]')) other.classList.toggle('selected', other === button); this.draw(); };
    this.watcher = new IntersectionObserver(entries => { for (const entry of entries) entry.target.seen = entry.isIntersecting; this.fill(); }, {root:this.list, rootMargin:'200px'});
    let open = null;
    try { open = localStorage.getItem('lucid-pdf-side'); } catch {}
    root.hidden = open === null ? window.innerWidth < 1180 : open !== '1';
  }
  toggle() { this.root.hidden = !this.root.hidden; try { localStorage.setItem('lucid-pdf-side', this.root.hidden ? '0' : '1'); } catch {} this.draw(); this.editor.refit(); }
  changed() { this.version++; }                                      // pictures are redrawn as they come into view
  draw() {
    if (this.root.hidden || !this.editor.info) return;
    if (this.tab === 'outline') return this.drawOutline();
    const total = this.editor.info.pages;
    if (this.list.dataset.kind !== 'pages' || this.list.children.length !== total) {
      this.watcher.disconnect(); this.done.clear(); this.list.dataset.kind = 'pages';
      this.list.replaceChildren(...Array.from({length:total}, (_, index) => {
        const button = document.createElement('button');
        button.className = 'pdf-thumb'; button.innerHTML = `<canvas width="100" height="140"></canvas>${index + 1}`;
        button.onclick = this.editor.action(() => this.editor.navigate(index));
        return button;
      }));
      for (const button of this.list.children) this.watcher.observe(button);
    }
    [...this.list.children].forEach((button, index) => button.classList.toggle('selected', index === this.editor.page));
    this.list.children[this.editor.page]?.scrollIntoView({block:'nearest'});
    this.fill();
  }
  async fill() {
    if (this.filling || this.tab !== 'pages') return;
    this.filling = true;
    try {
      for (;;) {
        const index = [...this.list.children].findIndex((button, at) => button.seen && this.done.get(at) !== this.version);
        if (index < 0 || this.root.hidden || this.list.dataset.kind !== 'pages') break;
        const version = this.version, image = await this.editor.call('render', index, 0.2).catch(() => null), canvas = this.list.children[index]?.querySelector('canvas');
        this.done.set(index, version);
        if (!image || !canvas) continue;
        canvas.width = image.width; canvas.height = image.height; canvas.style.minHeight = '0';
        canvas.getContext('2d').putImageData(new ImageData(image.pixels, image.width, image.height), 0, 0);
      }
    } finally { this.filling = false; }
  }
  async drawOutline() {
    this.watcher.disconnect(); this.list.dataset.kind = 'outline';
    const items = await this.editor.call('outline').catch(() => []), rows = [];
    if (this.tab !== 'outline') return;
    const walk = (list, depth) => { for (const item of list) { const row = document.createElement('button'); row.className = 'pdf-outline-row'; row.translate = false; row.style.paddingLeft = 4 + depth * 12 + 'px'; row.textContent = item.title; row.disabled = item.page === null; row.onclick = this.editor.action(() => this.editor.navigate(item.page)); rows.push(row); walk(item.children, depth + 1); } };
    walk(items, 0);
    if (!rows.length) { const empty = document.createElement('p'); empty.className = 'muted'; empty.textContent = '목차가 없습니다. ‘삽입 → 목차 편집’에서 만들 수 있습니다.'; rows.push(empty); }
    this.list.replaceChildren(...rows);
  }
}

// ---- full-window reading: continuous, two pages side by side, slide show -----------------------------------------------
export async function openReader(editor, mode) {
  const sizes = await editor.call('pageSizes'), root = document.createElement('div');
  root.className = 'pdf-reader';
  root.innerHTML = `<div class="pdf-reader-bar"><select aria-label="보기 방식"><option value="continuous">연속 보기</option><option value="double">두 쪽 보기</option><option value="slides">슬라이드 쇼</option></select><button data-do="out" aria-label="축소">−</button><button data-do="in" aria-label="확대">＋</button><button data-do="turn">보기 회전</button><label data-slides>자동 넘김 <select data-auto aria-label="자동 넘김"><option value="0">끔</option><option value="3">3초</option><option value="5">5초</option><option value="10">10초</option></select></label><span data-status style="flex:1"></span><button data-do="full">전체 화면</button><button data-do="close">닫기 (Esc)</button></div><div class="pdf-reader-area" tabindex="0"></div>`;
  document.body.append(root);
  const area = root.querySelector('.pdf-reader-area'), choose = root.querySelector('select'), status = root.querySelector('[data-status]'), urls = new Map();
  let page = editor.page, zoom = 1, turn = 0, timer = 0, watcher, closed = false, queue = [], busy = false;
  const wide = index => { const {width, height} = sizes[index]; return turn % 180 ? {width:height, height:width} : {width, height}; };
  const picture = async holder => {
    const index = Number(holder.dataset.page), scale = Math.min(4, holder.scale * Math.min(2, window.devicePixelRatio || 1)), key = index + '@' + scale.toFixed(2);
    if (holder.key === key) return;
    if (!urls.has(key)) urls.set(key, URL.createObjectURL(new Blob([await editor.call('pageImage', index, scale, 'png')], {type:'image/png'})));
    if (closed || !holder.isConnected) return;
    const image = new Image(); image.alt = `${index + 1}쪽`; image.src = urls.get(key);
    image.style.width = sizes[index].width * holder.scale + 'px'; image.style.transform = `translate(-50%,-50%) rotate(${turn}deg)`;
    holder.key = key; holder.replaceChildren(image);
  };
  const work = async () => { if (busy) return; busy = true; try { while (queue.length && !closed) await picture(queue.shift()).catch(() => {}); } finally { busy = false; } };
  const make = (index, scale) => { const holder = document.createElement('div'), size = wide(index); holder.className = 'pdf-reader-page'; holder.dataset.page = index; holder.scale = scale; holder.style.width = size.width * scale + 'px'; holder.style.height = size.height * scale + 'px'; return holder; };
  const draw = () => {
    root.dataset.mode = mode; choose.value = mode; watcher?.disconnect(); queue = [];
    root.querySelector('[data-slides]').hidden = mode !== 'slides';
    const room = {width:area.clientWidth, height:area.clientHeight};
    if (mode === 'slides') {
      const size = wide(page), holder = make(page, Math.min(room.width / size.width, room.height / size.height));
      area.replaceChildren(holder); queue.push(holder); work();
    } else {
      const step = mode === 'double' ? 2 : 1, rows = [];
      watcher = new IntersectionObserver(entries => { for (const entry of entries) if (entry.isIntersecting) queue.push(entry.target); work(); }, {root:area, rootMargin:'600px'});
      for (let index = 0; index < sizes.length; index += step) {
        const row = document.createElement('div'), group = [index, ...(step === 2 && index + 1 < sizes.length ? [index + 1] : [])], width = group.reduce((sum, at) => sum + wide(at).width, 0) * (step === 2 && group.length === 1 ? 2 : 1);
        row.className = 'pdf-reader-row';
        const scale = (mode === 'double' ? Math.min((room.width - 50) / width, (room.height - 30) / Math.max(...group.map(at => wide(at).height))) : Math.min(1.6, (room.width - 40) / width)) * zoom;
        for (const at of group) row.append(make(at, scale));
        rows.push(row);
      }
      area.replaceChildren(...rows);
      for (const holder of area.querySelectorAll('.pdf-reader-page')) watcher.observe(holder);
      area.querySelector(`[data-page="${page}"]`)?.scrollIntoView({block:'start'});
    }
    status.textContent = `${page + 1} / ${sizes.length}쪽`; area.focus();
  };
  const go = next => { if (next < 0 || next >= sizes.length) return false; page = next; if (mode === 'slides') draw(); else { area.querySelector(`[data-page="${page}"]`)?.scrollIntoView({block:'start'}); status.textContent = `${page + 1} / ${sizes.length}쪽`; } return true; };
  const auto = () => { clearInterval(timer); const seconds = Number(root.querySelector('[data-auto]').value); if (mode === 'slides' && seconds) timer = setInterval(() => { if (!go(page + 1)) clearInterval(timer); }, seconds * 1000); };
  const close = () => {
    if (closed) return;
    closed = true; clearInterval(timer); watcher?.disconnect(); window.removeEventListener('keydown', key, true); window.removeEventListener('resize', draw);
    if (document.fullscreenElement === root) document.exitFullscreen().catch(() => {});
    root.remove(); urls.forEach(url => URL.revokeObjectURL(url));
    editor.action(() => editor.navigate(page))();
  };
  const key = event => {
    const step = mode === 'double' ? 2 : 1;
    if (event.key === 'Escape') close();
    else if (['ArrowRight', 'PageDown'].includes(event.key) || (event.key === ' ' && mode === 'slides')) go(page + step);
    else if (['ArrowLeft', 'PageUp'].includes(event.key)) go(page - step);
    else if (event.key === 'Home') go(0); else if (event.key === 'End') go(sizes.length - 1); else return;
    event.preventDefault(); event.stopPropagation();
  };
  area.onscroll = () => { if (mode === 'slides') return; const top = area.getBoundingClientRect().top, first = [...area.querySelectorAll('.pdf-reader-page')].find(holder => holder.getBoundingClientRect().bottom > top + 60); if (first) { page = Number(first.dataset.page); status.textContent = `${page + 1} / ${sizes.length}쪽`; } };
  area.onclick = () => { if (mode === 'slides') go(page + 1); };
  choose.onchange = () => { mode = choose.value; draw(); auto(); };
  root.querySelector('[data-auto]').onchange = auto;
  root.querySelector('.pdf-reader-bar').addEventListener('click', event => {
    const action = event.target.dataset?.do;
    if (action === 'close') close();
    else if (action === 'full') { if (document.fullscreenElement) document.exitFullscreen(); else root.requestFullscreen?.().catch(() => {}); }
    else if (action === 'turn') { turn = (turn + 90) % 360; draw(); }
    else if (action === 'in' || action === 'out') { zoom = Math.max(0.4, Math.min(4, zoom * (action === 'in' ? 1.2 : 1 / 1.2))); draw(); }
  });
  window.addEventListener('keydown', key, true); window.addEventListener('resize', draw);
  if (mode === 'slides') await root.requestFullscreen?.().catch(() => {});
  draw();
}
