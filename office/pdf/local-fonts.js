// Fonts for the PDF tools: the fonts installed on this computer (through the browser's Local Font Access),
// font files the user picks, and the bundled Korean fonts for browsers without access to installed fonts.
import {listFaces} from './font-face.js';

const KOREAN = {'Malgun Gothic':'맑은 고딕', 'Gulim':'굴림', 'GulimChe':'굴림체', 'Dotum':'돋움', 'DotumChe':'돋움체', 'Batang':'바탕', 'BatangChe':'바탕체', 'Gungsuh':'궁서', 'GungsuhChe':'궁서체',
  'New Gulim':'새굴림', 'HCR Batang':'함초롬바탕', 'HCR Dotum':'함초롬돋움', 'Apple SD Gothic Neo':'Apple SD 산돌고딕 Neo', 'AppleGothic':'애플고딕', 'AppleMyungjo':'애플명조',
  'NanumGothic':'나눔고딕', 'Nanum Gothic':'나눔고딕', 'NanumMyeongjo':'나눔명조', 'Nanum Myeongjo':'나눔명조', 'NanumBarunGothic':'나눔바른고딕', 'NanumSquare':'나눔스퀘어', 'NanumSquareRound':'나눔스퀘어라운드',
  'NanumGothicCoding':'나눔고딕코딩', 'NanumPen':'나눔손글씨 펜', 'NanumBrush':'나눔손글씨 붓', 'HYGothic-Extra':'HY견고딕', 'HYGothic-Medium':'HY중고딕', 'HYMyeongJo-Extra':'HY견명조', 'HYHeadLine-Medium':'HY헤드라인M', 'HYGraphic-Medium':'HY그래픽M',
  'HYPost-Light':'HY엽서L', 'HYPost-Medium':'HY엽서M', 'HYShortSamul-Medium':'HY얕은샘물M', 'HYSinMun-MyeongJo':'HY신문명조', 'Headline R':'휴먼둥근헤드라인', 'Pyunji R':'휴먼편지체', 'MoeumT R':'휴먼모음T', 'Magic R':'휴먼매직체', 'Ami R':'휴먼아미체', 'Yet R':'휴먼옛체', 'Expo M':'휴먼엑스포'};
const LIMIT = 12;                                                     // font files kept in the PDF engine at once

const bundled = [
  {key:'', label:'나눔고딕 (내장)', family:'NanumGothic'},
  {key:'bundled:NanumMyeongjo', label:'나눔명조 (내장)', family:'NanumMyeongjo', load:async () => { const answer = await fetch('./fonts/NanumMyeongjo.ttf'); if (!answer.ok) throw Error('글꼴을 불러오지 못했습니다.'); return answer.arrayBuffer(); }}
];

export class LocalFonts {
  constructor(call) { this.call = call; this.installed = []; this.files = []; this.ready = []; this.state = 'queryLocalFonts' in window ? 'ask' : 'none'; }
  get entries() { return [...this.installed, ...this.files, ...bundled]; }
  find(key) { return this.entries.find(entry => entry.key === (key || '')); }
  // The font a new dialog starts with: 맑은 고딕 when it is installed, otherwise the bundled Korean font.
  get preferred() { return this.installed.find(entry => /^MalgunGothic(Regular)?$/i.test(entry.postscript))?.key ?? ''; }

  // Needs a click or key press the first time: the browser asks whether this site may see the installed fonts.
  async loadInstalled() {
    if (this.state === 'ready' || this.state === 'none') return this.state;
    let list;
    try { list = await window.queryLocalFonts(); }
    catch (error) { this.state = error.name === 'NotAllowedError' ? 'denied' : 'ask'; return this.state; }
    if (!list.length) { this.state = 'denied'; return this.state; }
    const seen = new Set();
    this.installed = list.filter(font => !seen.has(font.postscriptName) && seen.add(font.postscriptName)).map(font => {
      const family = KOREAN[font.family] || font.family, plain = /^(regular|normal|book|roman|보통)$/i.test(font.style);
      return {key:'local:' + font.postscriptName, postscript:font.postscriptName, family:font.family, label:plain ? family : `${family} ${font.style}`, load:async () => (await font.blob()).arrayBuffer()};
    }).sort((a, b) => a.label.localeCompare(b.label, 'ko'));
    this.state = 'ready';
    return this.state;
  }
  addFile(name, bytes) {
    const added = listFaces(bytes).map(face => ({key:`file:${name}:${face.postscript || face.index}`, postscript:face.postscript, family:face.family, label:`${face.full} (파일)`, load:async () => bytes}));
    this.files = [...this.files.filter(entry => !added.some(item => item.key === entry.key)), ...added];
    return added[0].key;
  }
  // Hand the font files to the PDF engine before a command uses them.
  async ensure(keys) {
    const wanted = [...new Set(keys)].filter(Boolean);
    for (const key of wanted) {
      const at = this.ready.indexOf(key);
      if (at >= 0) { this.ready.push(...this.ready.splice(at, 1)); continue; }
      const entry = this.find(key);
      if (!entry) throw Error('이 문서에 쓴 글꼴이 이 컴퓨터에 없습니다. 다른 글꼴을 선택하세요.');
      const bytes = new Uint8Array(await entry.load());
      if (!bytes.length) throw Error('글꼴 파일을 읽지 못했습니다: ' + entry.label);
      await this.call('registerFont', key, bytes, entry.postscript || '');
      this.ready.push(key);
      while (this.ready.length > LIMIT && !wanted.includes(this.ready[0])) await this.call('dropFont', this.ready.shift());
    }
  }
}

const escapeText = value => String(value ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'}[c]));

// A font list that fills itself with the installed fonts. Returns {value, set(key), onchange}.
export function fontPicker(holder, fonts, {value = null, onchange = () => {}, onerror = () => {}} = {}) {
  holder.innerHTML = '<select class="pdf-font-list" aria-label="글꼴"></select><div class="pdf-font-note"></div>';
  const select = holder.querySelector('select'), note = holder.querySelector('.pdf-font-note');
  let current = value ?? fonts.preferred, touched = value !== null;
  const draw = () => {
    const group = (label, list) => list.length ? `<optgroup label="${label}">${list.map(entry => `<option translate="no" value="${escapeText(entry.key)}">${escapeText(entry.label)}</option>`).join('')}</optgroup>` : '';
    select.innerHTML = group('이 컴퓨터의 글꼴', fonts.installed) + group('글꼴 파일', fonts.files) + group('내장 글꼴', bundled) + '<option value="+file">글꼴 파일 불러오기…</option>';
    if (!fonts.find(current)) current = fonts.preferred;
    select.value = current;
    note.innerHTML = {ready:`컴퓨터에 설치된 글꼴 ${fonts.installed.length}개`, ask:'<button type="button">컴퓨터에 설치된 글꼴 불러오기</button>',
      denied:'글꼴 접근이 차단되어 있습니다. 주소창의 사이트 설정에서 ‘글꼴’을 허용한 뒤 <button type="button">다시 시도</button>', none:'이 브라우저는 설치된 글꼴 목록을 제공하지 않습니다. Chrome · Edge나 데스크톱판을 쓰거나 글꼴 파일을 불러오세요.'}[fonts.state];
    const button = note.querySelector('button');
    if (button) button.onclick = () => { if (fonts.state === 'denied') fonts.state = 'ask'; load(); };
  };
  const load = async () => {
    await fonts.loadInstalled();
    if (!holder.isConnected) return;
    const before = current;
    if (!touched) current = fonts.preferred;
    draw();
    if (current !== before) onchange(current);
  };
  select.onchange = () => {
    if (select.value !== '+file') { current = select.value; touched = true; onchange(current); return; }
    select.value = current;
    const input = document.createElement('input');
    input.type = 'file'; input.accept = '.ttf,.otf,.ttc';
    input.onchange = async () => {
      try { const file = input.files[0]; if (!file) return; current = fonts.addFile(file.name, new Uint8Array(await file.arrayBuffer())); touched = true; draw(); onchange(current); }
      catch (error) { onerror(error); }
    };
    input.click();
  };
  draw();
  if (fonts.state === 'ask') load();
  return {get value() { return current; }, set(key) { current = key ?? fonts.preferred; touched = key !== null && key !== undefined; draw(); }};
}
