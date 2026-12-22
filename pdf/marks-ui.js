// Windows for headers, footers and watermarks. They offer the same choices, defaults and order as ezPDF Editor 3.0.
import {fontPicker} from './local-fonts.js';
import {SLOTS, rangePages} from './marks.js';

const escapeText = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const SLOT_NAME = {left:'왼쪽', center:'가운데', right:'오른쪽'};
const DATES = ['d.m.yy', 'd.m.yyyy', 'd/m/yy', 'd/m/yyyy', 'dd.mm.yy', 'dd.mm.yyyy', 'dd/mm/yy', 'm.d.yy', 'm.d.yyyy', 'm/d', 'm/d/yy', 'm/d/yyyy', 'mm.dd.yy', 'mm.dd.yyyy', 'mm/dd/yy', 'mm/dd/yyyy',
  'yy.m.d', 'yy.mm.dd', 'yy-m-d', 'yy-mm-dd', 'yyyy.m.d', 'yyyy.mm.dd', 'yyyy-m-d', 'yyyy-mm-dd'];
const NUMBERS = [['- 1 -', '- %d -'], ['- 1 page -', '- %d page -'], ['- 1 페이지 -', '- %d 페이지 -'], ['1', '%d'], ['1 page', '%d page'], ['1 페이지', '%d 페이지'], ['1/n', '%d/%d'], ['1/n page', '%d/%d page'], ['1/n 페이지', '%d/%d 페이지']];
const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 26, 28, 36, 48, 72];

export function formatDate(pattern, date = new Date()) {
  const day = date.getDate(), month = date.getMonth() + 1, year = date.getFullYear();
  return pattern.replace(/yyyy|yy|mm|m|dd|d/g, part => ({yyyy:year, yy:String(year).slice(-2), mm:String(month).padStart(2, '0'), m:month, dd:String(day).padStart(2, '0'), d:day})[part]);
}

const STYLE = `#modal:has(.pdf-marks){width:min(980px,96vw);max-width:96vw;max-height:97dvh}#modal:has(.pdf-marks) .modal-heading{padding-top:12px;padding-bottom:12px}#modal:has(.pdf-marks) #modal-content{padding-top:10px;padding-bottom:12px}
.pdf-marks{display:grid;grid-template-columns:minmax(330px,390px) minmax(280px,1fr);gap:7px 14px;font-size:13px}
.pdf-marks fieldset{border:1px solid #cfd5df;border-radius:6px;margin:0;padding:4px 12px 9px;min-width:0}.pdf-marks legend{padding:0 5px;font-size:12px;color:#525b69}
.pdf-marks .wide{grid-column:1/-1}.pdf-marks .stack{display:flex;flex-direction:column;gap:7px}
.pdf-marks input:not([type=radio]):not([type=checkbox]):not([type=color]):not([type=range]),.pdf-marks select,.pdf-marks textarea{font:inherit;font-size:13px;padding:3px 7px;border:1px solid #bdc4ce;border-radius:4px;min-width:0;background:#fff}
.pdf-marks :disabled{background:#f1f2f4!important;color:#9aa1ab}.pdf-marks .slots{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.pdf-marks .slots input{width:100%}.pdf-marks .slots input.current{outline:2px solid #3b6fe0;outline-offset:-1px}
.pdf-marks .line{display:grid;grid-template-columns:104px 1fr auto;gap:6px 8px;align-items:center}.pdf-marks .line+.line{margin-top:6px}.pdf-marks .line button,.pdf-font-note button{border:1px solid #bdc4ce;padding:4px 12px;font-size:12px}
.pdf-marks .combo{display:inline-flex;width:104px}.pdf-marks .combo input{width:100%;border-radius:4px 0 0 4px}.pdf-marks .combo select{appearance:none;width:22px;flex:none;padding:0!important;border-left:0;border-radius:0 4px 4px 0;color:transparent;background:#fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%23525b69' stroke-width='1.5'/%3E%3C/svg%3E") center no-repeat!important}.pdf-marks .combo option{color:#20242d}
.pdf-marks .choices{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-bottom:6px}.pdf-marks .margins{display:grid;grid-template-columns:repeat(3,1fr);gap:4px 8px;justify-items:center}.pdf-marks .margins label{display:flex;align-items:center;gap:5px}.pdf-marks .margins input{width:66px}
.pdf-marks .margins .top,.pdf-marks .margins .bottom{grid-column:1/-1}.pdf-marks .margins .left{grid-column:1}.pdf-marks .margins .right{grid-column:3}
.pdf-marks .preview{display:flex;flex-direction:column}.pdf-marks .preview-bar{display:flex;align-items:center;gap:8px;margin-bottom:8px}.pdf-marks .preview-bar input[type=number]{width:70px}.pdf-marks .preview-bar input[type=range]{flex:1;min-width:60px}
.pdf-marks .preview-area{flex:1;min-height:340px;height:0;background:#c2c2c2;border:1px solid #777;overflow:auto;display:flex;padding:14px}.pdf-marks .preview-area canvas{margin:auto;background:#fff;box-shadow:0 1px 5px #0005;flex:none}
.pdf-marks .notice{font-size:12px;color:#a43819;min-height:16px;white-space:pre-line}.pdf-font-list{width:100%}.pdf-font-note{font-size:11.5px;color:#6a727f;margin-top:4px}.pdf-marks .two{display:grid;grid-template-columns:1fr 1fr;gap:6px 14px}.pdf-marks .two label{display:grid;grid-template-columns:64px 1fr;align-items:center;gap:6px}
.pdf-marks .two input:not([type=checkbox]){width:100%}.pdf-marks .move{display:grid;grid-template-columns:64px 1fr 34px 74px;gap:6px;align-items:center;margin-top:6px}
.pdf-mark-actions{justify-content:center!important;margin-top:10px!important;padding-top:0!important}.pdf-mark-actions button{min-width:88px;border:1px solid #bdc4ce}@media(max-width:760px){.pdf-marks{grid-template-columns:1fr}.pdf-marks .preview-area{height:320px;flex:none}}`;

function addStyle() {
  if (document.getElementById('pdf-marks-style')) return;
  const style = document.createElement('style');
  style.id = 'pdf-marks-style'; style.textContent = STYLE;
  document.head.append(style);
}
const comboHTML = (name, values, label) => `<span class="combo"><input data-field="${name}" type="number" min="1" step="any" aria-label="${label}"><select data-combo="${name}" tabindex="-1" aria-label="${label} 목록"><option value=""></option>${values.map(value => `<option>${value}</option>`).join('')}</select></span>`;
function wireCombos(root) {
  for (const list of root.querySelectorAll('[data-combo]')) list.onchange = () => {
    const input = root.querySelector(`[data-field="${list.dataset.combo}"]`);
    if (list.value) { input.value = list.value; input.dispatchEvent(new Event('input', {bubbles:true})); }
    list.value = '';
  };
}
const rangeHTML = total => {
  const pages = Array.from({length:Math.min(total, 2000)}, (_, index) => index + 1);
  return `<fieldset><legend>범위</legend><div class="choices"><label><input type="radio" name="pdf-scope" value="all"> 문서전체</label><label><input type="radio" name="pdf-scope" value="part"> 일부 페이지</label><label><input type="radio" name="pdf-scope" value="odd"> 홀수쪽</label><label><input type="radio" name="pdf-scope" value="even"> 짝수쪽</label></div>
    <div>페이지 설정&nbsp; ${comboHTML('from', pages, '시작 페이지')} ~ ${comboHTML('to', pages, '끝 페이지')}</div></fieldset>`;
};
const previewHTML = (page, total) => `<fieldset class="preview"><legend>미리보기</legend><div class="preview-bar"><label>페이지 <input data-preview="page" type="number" min="1" max="${total}" value="${page}"></label><span>확대</span><input data-preview="zoom" type="range" min="1" max="5" step="0.25" value="1" aria-label="미리보기 확대"></div><div class="preview-area"><canvas></canvas></div><div class="notice" role="status"></div></fieldset>`;

// Redraws the preview shortly after the last change; only the newest answer is shown.
function previewer(root, editor, ask) {
  const page = root.querySelector('[data-preview=page]'), zoom = root.querySelector('[data-preview=zoom]'), area = root.querySelector('.preview-area'), canvas = area.querySelector('canvas'), notice = root.querySelector('.notice');
  let timer = 0, turn = 0, busy = false, again = false;
  const draw = async () => {
    if (busy) { again = true; return; }
    busy = true;
    const mine = ++turn;
    try {
      const index = Math.max(0, Math.min(editor.info.pages - 1, (parseInt(page.value) || 1) - 1));
      const size = editor.previewSizes?.get(index) || {pageWidth:595, pageHeight:842}, room = {width:Math.max(150, area.clientWidth - 30), height:Math.max(200, area.clientHeight - 30)};
      const fit = Math.min(room.width / size.pageWidth, room.height / size.pageHeight), sharp = Math.min(2, window.devicePixelRatio || 1);
      const image = await ask(index, fit * Number(zoom.value) * sharp);
      if (!root.isConnected || mine !== turn) return;
      (editor.previewSizes ||= new Map()).set(index, {pageWidth:image.pageWidth, pageHeight:image.pageHeight});
      if (Math.abs(image.pageWidth - size.pageWidth) + Math.abs(image.pageHeight - size.pageHeight) > 2) again = true;
      canvas.width = image.width; canvas.height = image.height;
      canvas.style.width = image.width / sharp + 'px'; canvas.style.height = image.height / sharp + 'px';
      canvas.getContext('2d').putImageData(new ImageData(image.pixels, image.width, image.height), 0, 0);
      notice.textContent = '';
    } catch (error) { if (root.isConnected) notice.textContent = error.message; }
    finally { busy = false; if (again) { again = false; schedule(); } }
  };
  const schedule = () => { clearTimeout(timer); timer = setTimeout(() => { if (root.isConnected) draw(); }, 120); };
  page.oninput = zoom.oninput = schedule;
  schedule();
  return schedule;
}

// The editor's form window with this dialog's own button row.
function openForm(editor, title, html, read, buttons = []) {
  addStyle();
  const done = editor.host.form(title, html, read), ok = document.getElementById('workspace-ok'), cancel = document.getElementById('workspace-cancel');
  ok.textContent = '적용';
  const extra = buttons.map(([label, run]) => { const button = document.createElement('button'); button.type = 'button'; button.textContent = label; button.onclick = run; return button; });
  ok.parentElement.classList.add('pdf-mark-actions');
  ok.parentElement.replaceChildren(ok, ...extra, cancel);
  return {done, root:document.querySelector('#modal-content .pdf-marks')};
}

const freshSlot = fonts => ({text:'', font:fonts.preferred, fontName:'', size:12, start:1, scope:'all', from:'', to:'', margin:{top:0, left:0, right:0, bottom:0}});

export async function bandDialog(editor, band) {
  const word = band === 'header' ? '머리말' : '꼬리말', fonts = editor.fonts, total = editor.info.pages;
  const known = await editor.call('bandSettings', band), state = {}, removed = new Set();
  for (const slot of SLOTS) {
    const saved = known.slots[slot];
    state[slot] = {...freshSlot(fonts), ...saved, margin:{...freshSlot(fonts).margin, ...saved?.margin}, saved:!!saved, touched:!!saved};
  }
  let current = SLOTS.find(slot => state[slot].saved) || 'left';
  const edge = band === 'header' ? 'top' : 'bottom';
  const html = `<div class="pdf-marks"><fieldset class="wide"><legend>${word} 위치</legend><div class="slots">${SLOTS.map(slot => `<input data-slot="${slot}" type="text" maxlength="500" aria-label="${word} ${SLOT_NAME[slot]}" title="%d는 페이지 번호, 두 번째 %d는 전체 페이지 수로 바뀝니다." placeholder="${SLOT_NAME[slot]}${known.present.includes(slot) && !state[slot].saved ? ' (넣어 둔 내용 유지)' : ''}">`).join('')}</div></fieldset>
    <div class="stack"><fieldset><legend>스타일</legend>
      <div class="line"><span>날짜 :</span><select data-pick="date" aria-label="날짜 형식"><option value=""></option>${DATES.map(value => `<option>${value}</option>`).join('')}</select><button type="button" data-add="date">추가</button></div>
      <div class="line"><span>페이지 번호 :</span><select data-pick="number" aria-label="페이지 번호 형식"><option value=""></option>${NUMBERS.map(([label, value]) => `<option translate="no" value="${value}">${label}</option>`).join('')}</select><button type="button" data-add="number">추가</button></div>
      <div class="line"><span>시작 페이지 번호 :</span><input data-field="start" type="number" min="0" step="1" style="width:104px" aria-label="시작 페이지 번호"></div></fieldset>
    <fieldset><legend>글꼴</legend><div class="line" style="grid-template-columns:48px 1fr"><span>폰트 :</span><div data-font></div><span>크기 :</span>${comboHTML('size', SIZES, '글자 크기')}</div></fieldset>
    ${rangeHTML(total)}
    <fieldset><legend>여백 (pt)</legend><div class="margins">${[['top', '위'], ['left', '왼쪽'], ['right', '오른쪽'], ['bottom', '아래']].map(([side, label]) => `<label class="${side}">${label}<input data-margin="${side}" type="number" min="0" step="1" aria-label="${label} 여백"></label>`).join('')}</div></fieldset></div>
    ${previewHTML(editor.page + 1, total)}</div>`;

  const collect = strict => {
    const slots = {};
    for (const slot of SLOTS) {
      const item = state[slot];
      if (item.text.trim()) {
        if (strict) { try { rangePages(item, total); } catch (error) { focus(slot); throw error; } }
        const {saved, touched, ...settings} = item;
        slots[slot] = {...settings, fontName:fonts.find(item.font)?.label || item.fontName, margin:{...item.margin}};
      } else if (removed.has(slot) || item.saved) slots[slot] = null;
    }
    return slots;
  };
  const {done, root} = openForm(editor, `${word} 추가`, html, () => {
    const slots = collect(true);
    if (!Object.keys(slots).length) throw Error(`${word}에 넣을 내용을 입력하세요.`);
    return slots;
  }, [['삭제', () => { state[current].text = ''; removed.add(current); root.querySelector(`[data-slot=${current}]`).value = ''; redraw(); root.querySelector(`[data-slot=${current}]`).focus(); }]]);
  const find = selector => root.querySelector(selector);
  const redraw = previewer(root, editor, async (index, scale) => {
    const slots = collect(false);
    await fonts.ensure(Object.values(slots).map(slot => slot?.font));
    return editor.call('previewBand', {band, slots, index, scale});
  });
  const picker = fontPicker(find('[data-font]'), fonts, {value:state[current].saved ? state[current].font : null, onerror:editor.host.error, onchange:key => {
    // Positions whose font was never chosen follow the default once the installed fonts are known.
    for (const slot of SLOTS) if (slot === current || !state[slot].touched) state[slot].font = slot === current ? key : fonts.preferred;
    redraw();
  }});
  const show = () => {                                               // put the focused position's settings into the controls
    const item = state[current];
    for (const input of root.querySelectorAll('[data-slot]')) input.classList.toggle('current', input.dataset.slot === current);
    for (const name of ['start', 'size', 'from', 'to']) find(`[data-field=${name}]`).value = item[name];
    for (const radio of root.querySelectorAll('[name=pdf-scope]')) radio.checked = radio.value === item.scope;
    for (const name of ['from', 'to']) for (const node of [find(`[data-field=${name}]`), find(`[data-combo=${name}]`)]) node.disabled = item.scope !== 'part';
    for (const side of ['top', 'left', 'right', 'bottom']) {
      const input = find(`[data-margin=${side}]`);
      input.value = item.margin[side];
      input.disabled = side !== edge && side !== current;
    }
    picker.set(item.font);
  };
  const focus = slot => { current = slot; show(); find(`[data-slot=${slot}]`).focus(); };
  for (const input of root.querySelectorAll('[data-slot]')) {
    input.value = state[input.dataset.slot].text;
    input.onfocus = () => { if (current !== input.dataset.slot) { current = input.dataset.slot; show(); redraw(); } };
    input.oninput = () => { state[input.dataset.slot].text = input.value; redraw(); };
  }
  for (const button of root.querySelectorAll('[data-add]')) button.onclick = () => {
    const value = find(`[data-pick=${button.dataset.add}]`).value;
    if (!value) return;
    state[current].text = find(`[data-slot=${current}]`).value = button.dataset.add === 'date' ? formatDate(value) : value;
    redraw();
  };
  for (const name of ['start', 'size', 'from', 'to']) find(`[data-field=${name}]`).oninput = event => { state[current][name] = event.target.value === '' ? '' : Number(event.target.value); state[current].touched ||= name === 'size'; redraw(); };
  for (const radio of root.querySelectorAll('[name=pdf-scope]')) radio.onchange = () => { state[current].scope = radio.value; show(); redraw(); };
  for (const input of root.querySelectorAll('[data-margin]')) input.oninput = () => { state[current].margin[input.dataset.margin] = Number(input.value) || 0; redraw(); };
  find('[data-font] select').addEventListener('change', () => { state[current].touched = true; });
  wireCombos(root);
  if (Object.values(state).some(item => item.saved && item.font && !fonts.find(item.font))) fonts.loadInstalled().then(() => { if (root.isConnected) { show(); redraw(); } });
  focus(current);

  const slots = await done;
  await fonts.ensure(Object.values(slots).map(slot => slot?.font));
  const info = await editor.call('setBand', {band, slots});
  editor.side.changed();
  await editor.refresh();
  editor.host.changed();
  editor.host.toast(Object.values(slots).some(Boolean) ? `${info.changed}쪽에 ${word}을 적용했습니다.` : `${word}을 삭제했습니다.`);
}

// ---- watermark ------------------------------------------------------------------------------------------------------
const freshWatermark = fonts => ({type:'text', text:'', font:fonts.preferred, size:12, align:'center', color:'#000000', page:1, zoom:100, rotate:0, opacity:50, vertical:'middle', horizontal:'center', moveX:0, moveY:0, diagonal:false, scope:'all', from:'', to:'', view:true, print:true});
const nameOf = (item, at) => `${item.type === 'image' ? 'IMAGE' : 'TEXT'}(${at + 1})${item.type === 'image' ? '' : ' ' + String(item.text).split('\n')[0].slice(0, 16)}`;

export async function watermarkDialog(editor, editing = false) {
  const fonts = editor.fonts, total = editor.info.pages, list = editing ? (await editor.call('watermarkList')).filter(item => !item.legacy) : [];
  if (editing && !list.length) throw Error('편집할 워터마크가 없습니다. 먼저 워터마크를 삽입하세요.');
  let state = {...freshWatermark(fonts), ...list[0]}, bytes = null, fileName = '';
  const select = (name, options, label) => `<select data-set="${name}" aria-label="${label}">${options.map(([value, text]) => `<option value="${value}">${text}</option>`).join('')}</select>`;
  const html = `<div class="pdf-marks"><div class="wide" style="display:flex;gap:18px;align-items:center;flex-wrap:wrap"><label>워터마크 : <select id="pdf-wm-list" ${editing ? '' : 'disabled'}>${list.map((item, at) => `<option translate="no" value="${at}">${escapeText(nameOf(item, at))}</option>`).join('')}</select></label>
      <label title="화면으로 볼 때 워터마크를 표시합니다."><input data-check="view" type="checkbox"> 문서 배경에 삽입</label><label title="인쇄할 때 워터마크를 함께 출력합니다."><input data-check="print" type="checkbox"> 출력물에 삽입</label></div>
    <div class="stack"><fieldset><legend>선택</legend><div class="choices"><label><input type="radio" name="pdf-wm-type" value="text"> 텍스트</label><label><input type="radio" name="pdf-wm-type" value="image"> 이미지</label></div>
      <textarea data-set="text" rows="3" maxlength="2000" aria-label="워터마크 문구" style="width:100%;margin-bottom:8px"></textarea>
      <div class="line" style="grid-template-columns:48px 1fr"><span>폰트 :</span><div data-font></div></div>
      <div class="two" style="margin-top:6px"><label>크기 : ${comboHTML('size', SIZES, '글자 크기')}</label><label>정렬 : ${select('align', [['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽']], '정렬')}</label><label>색상 : <input data-set="color" type="color" aria-label="색상"></label></div>
      <div class="line" style="grid-template-columns:48px 1fr auto;margin-top:8px"><span>파일 :</span><input id="pdf-wm-file" type="text" readonly aria-label="워터마크 파일"><button type="button" id="pdf-wm-pick">찾기</button></div>
      <div class="two" style="margin-top:6px"><label>페이지 : <input data-number="page" type="number" min="1" aria-label="파일의 페이지"></label><label>크기(%) : <input data-number="zoom" type="number" min="1" max="1000" aria-label="그림 크기"></label></div></fieldset>
    <fieldset><legend>설정</legend><div class="two"><label>회전(°) : <input data-number="rotate" type="number" min="-360" max="360" aria-label="회전"></label><label>불투명(%) <input data-number="opacity" type="number" min="0" max="100" aria-label="불투명도"></label></div>
      <div class="move"><span>수직위치</span>${select('vertical', [['top', '위쪽'], ['middle', '가운데'], ['bottom', '아래쪽']], '수직 위치')}<span>이동</span><input data-number="moveY" type="number" aria-label="수직 이동"></div>
      <div class="move"><span>수평위치</span>${select('horizontal', [['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽']], '수평 위치')}<span>이동</span><input data-number="moveX" type="number" aria-label="수평 이동"></div>
      <label style="display:block;margin-top:8px"><input data-check="diagonal" type="checkbox"> 대각선</label></fieldset>${rangeHTML(total)}</div>
    ${previewHTML(editor.page + 1, total)}</div>`;
  const {done, root} = openForm(editor, editing ? '워터마크 편집' : '워터마크', html, () => {
    if (!state.view && !state.print) throw Error('‘문서 배경에 삽입’과 ‘출력물에 삽입’ 중 하나 이상을 선택하세요.');
    if (state.type === 'text' && !state.text.trim()) throw Error('워터마크 문구를 입력하세요.');
    if (state.type === 'image' && !bytes && !state.id) throw Error('워터마크로 쓸 그림이나 PDF 파일을 선택하세요.');
    if (state.foreign && state.type === 'image' && !bytes) throw Error('다른 프로그램에서 넣은 그림 워터마크를 고치려면 그림 파일을 다시 선택하세요.');
    rangePages(state, total);
    return state;
  });
  const find = selector => root.querySelector(selector);
  const redraw = previewer(root, editor, async (index, scale) => {
    if (state.type === 'text') await fonts.ensure([state.font]);
    return editor.call('previewWatermark', {settings:state, bytes, index, scale});
  });
  const picker = fontPicker(find('[data-font]'), fonts, {value:editing ? state.font : null, onerror:editor.host.error, onchange:key => { state.font = key; redraw(); }});
  const show = () => {
    for (const node of root.querySelectorAll('[data-set]')) node.value = state[node.dataset.set];
    for (const node of root.querySelectorAll('[data-number]')) node.value = state[node.dataset.number];
    for (const node of root.querySelectorAll('[data-check]')) node.checked = !!state[node.dataset.check];
    for (const name of ['size', 'from', 'to']) find(`[data-field=${name}]`).value = state[name];
    for (const radio of root.querySelectorAll('[name=pdf-scope]')) radio.checked = radio.value === state.scope;
    for (const radio of root.querySelectorAll('[name=pdf-wm-type]')) { radio.checked = radio.value === state.type; radio.disabled = editing; }
    for (const name of ['from', 'to']) for (const node of [find(`[data-field=${name}]`), find(`[data-combo=${name}]`)]) node.disabled = state.scope !== 'part';
    const image = state.type === 'image';
    for (const node of [find('[data-set=text]'), find('[data-font] select'), find('[data-field=size]'), find('[data-combo=size]'), find('[data-set=align]'), find('[data-set=color]')]) node.disabled = image;
    for (const node of [find('#pdf-wm-file'), find('#pdf-wm-pick'), find('[data-number=page]'), find('[data-number=zoom]')]) node.disabled = !image;
    find('#pdf-wm-file').value = fileName || (image && state.id ? state.fileName || '넣어 둔 그림' : '');
    picker.set(state.font);
  };
  const change = (name, value) => { state[name] = value; redraw(); };
  for (const node of root.querySelectorAll('[data-set]')) node.oninput = () => change(node.dataset.set, node.value);
  for (const node of root.querySelectorAll('[data-number]')) node.oninput = () => { if (node.dataset.number === 'rotate') { state.diagonal = false; find('[data-check=diagonal]').checked = false; } change(node.dataset.number, Number(node.value) || 0); };
  for (const name of ['size', 'from', 'to']) find(`[data-field=${name}]`).oninput = event => change(name, event.target.value === '' ? '' : Number(event.target.value));
  for (const node of root.querySelectorAll('[data-check]')) node.onchange = () => {
    if (node.dataset.check === 'diagonal') {                         // along the diagonal of the page shown in the preview
      const size = editor.previewSizes?.get((parseInt(find('[data-preview=page]').value) || 1) - 1) || {pageWidth:595, pageHeight:842};
      state.rotate = node.checked ? Math.round(Math.atan2(size.pageHeight, size.pageWidth) * 180 / Math.PI) : 0;
      find('[data-number=rotate]').value = state.rotate;
    }
    change(node.dataset.check, node.checked);
  };
  for (const radio of root.querySelectorAll('[name=pdf-scope]')) radio.onchange = () => { state.scope = radio.value; show(); redraw(); };
  for (const radio of root.querySelectorAll('[name=pdf-wm-type]')) radio.onchange = () => { state.type = radio.value; show(); redraw(); };
  find('#pdf-wm-pick').onclick = async () => {
    const file = await editor.pick('image/png,image/jpeg,image/bmp,image/gif,image/tiff,.pdf');
    if (!file || !root.isConnected) return;
    bytes = new Uint8Array(await file.arrayBuffer()); state.fileName = fileName = file.name;
    show(); redraw();
  };
  find('#pdf-wm-list').onchange = event => { state = {...freshWatermark(fonts), ...list[Number(event.target.value)]}; bytes = null; fileName = ''; show(); redraw(); };
  wireCombos(root);
  if (editing && state.font && !fonts.find(state.font)) fonts.loadInstalled().then(() => { if (root.isConnected) { show(); redraw(); } });
  show();
  find('[data-set=text]').focus();

  const settings = await done;
  const {foreign, ...wanted} = settings;
  if (wanted.type === 'text') await fonts.ensure([wanted.font]);
  const info = await editor.call('setWatermark', {...wanted, fontName:fonts.find(wanted.font)?.label || ''}, bytes);
  editor.side.changed();
  await editor.refresh();
  editor.host.changed();
  editor.host.toast(`${info.changed}쪽에 워터마크를 ${editing ? '고쳤습니다' : '넣었습니다'}.`);
}

export async function removeWatermarks(editor) {
  const list = await editor.call('watermarkList');
  if (!list.length) throw Error('삭제할 워터마크가 없습니다.');
  const choice = list.length === 1 ? 'all' : await editor.host.form('워터마크 삭제', `<label class="field">삭제할 워터마크<select id="pdf-wm-drop"><option value="all">모든 워터마크</option>${list.map((item, at) => `<option translate="no" value="${at}">${escapeText(nameOf(item, at))}</option>`).join('')}</select></label>`, () => document.getElementById('pdf-wm-drop').value);
  if (choice === 'all' && !confirm('모든 워터마크를 삭제하시겠습니까?')) return;
  const info = await editor.call('removeWatermarks', choice === 'all' ? null : [list[Number(choice)].id]);
  editor.side.changed();
  await editor.refresh();
  editor.host.changed();
  editor.host.toast(`${info.changed}쪽에서 워터마크를 지웠습니다.`);
}
