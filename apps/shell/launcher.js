// Lucid Studio launcher — one source for the desktop window (lucid://shell/) and the web home page.
// The host object `window.studio` comes from the desktop preload or, in a browser, from /studio/host.js.
// Pages: Home, Library, Downloads. Dialogs: item viewer, settings, shortcuts, Office engine.
if (!window.studio) await import('./studio/host.js');
const {icon} = await import('./__studio/icons.js');

const host = window.studio;
const onWeb = !!host.web;
const RELEASES = 'https://github.com/WingedhussarYG/Hyeonjin-Jeong/releases';

// ---- Small DOM helpers ------------------------------------------------------------------------
const $ = selector => document.querySelector(selector);
function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === false || value == null) continue;
    if (key === 'class') node.className = value;
    else if (key === 'html') node.innerHTML = value;           // trusted markup only (icons)
    else if (key === 'style') node.style.cssText = value;
    else if (key === 'data') Object.assign(node.dataset, value);
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== 'list' && key !== 'translate') node[key] = value;
    else node.setAttribute(key, value);
  }
  for (const child of kids(children)) node.append(child);
  return node;
}
// Children may be nested lists and may contain false/null placeholders from conditions.
function kids(list) { return list.flat(Infinity).filter(child => child != null && child !== false); }
function put(node, ...children) { node.replaceChildren(...kids(children)); return node; }
function add(node, ...children) { node.append(...kids(children)); return node; }
// Sentences that carry values: the template is the dictionary key, {0} {1} are filled in afterwards.
const tr = (template, ...values) => (window.LucidLocale?.t(template) ?? template).replace(/\{(\d)\}/g, (_, index) => values[index] ?? '');
const language = () => window.LucidLocale?.current || 'ko';
const glyph = (name, cls) => h('span', {class:'glyph', html:icon(name, cls)});
const button = (label, name, props = {}) => h('button', {type:'button', ...props, class:'btn ' + (props.class || '')}, name && glyph(name), label);

const view = {
  programs:[], tabs:[], active:null, info:{}, settings:{}, engine:{installed:true},
  page:'home', items:[], folders:[], downloads:null,
  filter:{kind:'all', text:'', folder:null, starred:false}, layout:'grid', picking:false, picked:new Set(), covers:0
};
const PROGRAM_ICONS = {pixel:'image', vector:'pen', press:'layout', cut:'scissors', stage:'cube', board:'board', writer:'doc', calc:'sheet', impress:'slides'};
const KIND_ICONS = {image:'image', video:'video', audio:'audio', model:'cube', splat:'world', document:'doc', other:'doc'};
const KIND_FILTERS = [['all','전체'], ['image','이미지'], ['video','영상'], ['audio','오디오'], ['model','3D'], ['document','문서']];
const KIND_NAMES = {image:'이미지 파일', video:'영상 파일', audio:'오디오 파일', model:'3D 모델', splat:'3D 스플랫', document:'문서 파일', other:'기타 파일'};
const SOURCE_NAMES = {import:'가져오기', open:'파일 열기', office:'Office'};
const program = id => view.programs.find(entry => entry.id === id);
const lacksEngine = entry => !!entry.engine && !view.engine.installed;

// ---- Notices ----------------------------------------------------------------------------------
function notify(message, isError = false) {
  const note = h('div', {class:'toast' + (isError ? ' error' : ''), role:'status'}, String(message));
  $('#toasts').append(note);
  setTimeout(() => note.remove(), isError ? 9000 : 4200);
}
const safely = work => async (...args) => {
  try { return await work(...args); } catch (error) { notify(error?.message || String(error), true); }
};

// ---- Desktop tab mode: the active program view is laid over #content ---------------------------
function reportLayout() {
  const box = $('#content').getBoundingClientRect();
  host.layout({x:box.left, y:box.top, width:box.width, height:box.height, overlay:view.covers > 0});
}
function cover(on) { view.covers = Math.max(0, view.covers + (on ? 1 : -1)); reportLayout(); }
new ResizeObserver(reportLayout).observe($('#content'));
addEventListener('resize', reportLayout);

function modal(className, build) {
  const dialog = h('dialog', {class:'modal ' + className});
  dialog.addEventListener('close', () => { dialog.remove(); cover(false); draw(); });
  document.body.append(dialog);
  build(dialog);
  cover(true);
  dialog.showModal();
  return dialog;
}
const modalHead = (dialog, title, extra) => h('div', {class:'modal-head'}, h('h2', {}, title), extra,
  h('button', {class:'btn small icon ghost', type:'button', 'aria-label':'닫기', onclick:() => dialog.close()}, '✕'));

// ---- Opening programs -------------------------------------------------------------------------
// A link in the browser (so the tab opens from a real click) and a button in the desktop window.
function launcherFor(entry, className, content) {
  const props = {class:className, style:'--c:' + entry.color, title:lacksEngine(entry) ? tr('{0} — Office 엔진 필요', tr(entry.desc)) : entry.desc};
  if (onWeb) return h('a', {...props, href:entry.route, target:'_blank', rel:'noopener'}, content);
  return h('button', {...props, type:'button', onclick:safely(() => host.open(entry.id))}, content);
}

// ---- Sidebar and tab bar ----------------------------------------------------------------------
function pageButton(id, label, name, extra) {
  return h('button', {class:'nav' + (view.active === null && view.page === id ? ' on' : ''), type:'button', onclick:() => showPage(id)},
    glyph(name), h('span', {}, label), extra);
}
function drawSidebar() {
  const group = (title, id) => [h('div', {class:'nav-section hud', translate:'no'}, title), view.programs.filter(entry => entry.group === id).map(entry => {
    const running = view.tabs.some(tab => tab.program === entry.id);
    const front = view.tabs.find(tab => tab.id === view.active)?.program === entry.id;
    return launcherFor(entry, 'nav' + (front ? ' on' : ''), [h('span', {class:'mark', translate:'no'}, entry.mark), h('span', {translate:'no'}, entry.name),
      running ? h('span', {class:'dot'}) : lacksEngine(entry) ? h('span', {class:'count'}, '엔진') : null]);
  })];
  put($('#sidebar'), 
    h('div', {class:'brand', translate:'no'}, h('div', {class:'logo'}, 'L'), h('div', {}, h('b', {}, 'Lucid Studio'), h('small', {}, 'STUDIO · OFFICE'))),
    pageButton('home', '홈', 'home'),
    pageButton('library', '라이브러리', 'library', h('span', {class:'count'}, view.items.length || '')),
    pageButton('downloads', '다운로드', 'download'),
    group('Studio', 'studio'), group('Office', 'office'),
    h('div', {class:'side-foot'},
      h('button', {class:'nav', type:'button', onclick:safely(openSettings)}, glyph('settings'), h('span', {}, '설정')),
      h('button', {class:'nav', type:'button', onclick:openShortcuts}, glyph('keyboard'), h('span', {}, '단축키'), h('span', {class:'count'}, 'F1')),
      h('div', {class:'hud', style:'padding:10px 8px 0', translate:'no'}, 'v' + (view.info.version || '') + (view.info.portable ? ' · PORTABLE' : onWeb ? ' · WEB' : ''))));
}
function drawTabs() {
  const titles = {home:'홈', library:'라이브러리', downloads:'다운로드'};
  const tabs = [h('button', {class:'tab' + (view.active === null ? ' on' : ''), type:'button', role:'tab', onclick:safely(() => host.activate(null))},
    glyph('home'), h('span', {class:'t'}, titles[view.page] || '홈'))];
  for (const tab of view.tabs) {
    const entry = program(tab.program) || {};
    tabs.push(h('button', {class:'tab' + (tab.id === view.active ? ' on' : '') + (tab.windowed ? ' windowed' : ''), type:'button', role:'tab',
      style:'--c:' + (entry.color || ''), title:tab.windowed ? tr('{0} — 별도 창 (누르면 앞으로)', tab.title) : tab.title, translate:tab.windowed ? null : 'no',
      onclick:safely(() => host.activate(tab.id)),
      onauxclick:event => { if (event.button === 1) host.closeTab(tab.id); }},
      glyph(PROGRAM_ICONS[tab.program] || 'doc'), h('span', {class:'t', translate:'no'}, tab.title + (tab.dirty ? ' •' : '')),
      tab.windowed && h('span', {class:'win-mark', title:'별도 창'}, glyph('external')),
      h('span', {class:'close', role:'button', 'aria-label':'닫기', onclick:event => { event.stopPropagation(); host.closeTab(tab.id); }}, '✕')));
  }
  put($('#tabs'), tabs);
  put($('#open-files'), glyph('open'), h('span', {}, '열기'));
  $('#page').style.visibility = view.active === null ? 'visible' : 'hidden';
  document.body.classList.toggle('in-program', view.active !== null);
}
$('#open-files').addEventListener('click', safely(() => host.openFiles()));
$('#menu-toggle')?.addEventListener('click', () => document.body.classList.toggle('menu-open'));

function showPage(page) {
  view.page = page;
  document.body.classList.remove('menu-open');
  if (view.active !== null) host.activate(null); else draw();
}
function draw() {
  drawSidebar();
  drawTabs();
  if (view.active !== null) return;
  ({home:drawHome, library:drawLibrary, downloads:drawDownloads}[view.page] || drawHome)();
}

// ---- Home -------------------------------------------------------------------------------------
function programCard(entry) {
  return launcherFor(entry, 'card', [
    lacksEngine(entry) && h('span', {class:'badge warn'}, '엔진 필요'),
    h('span', {class:'mark', translate:'no'}, entry.mark), h('b', {translate:'no'}, entry.title), h('span', {}, entry.desc)]);
}
function drawHome() {
  const section = (title, hint, id) => [h('div', {class:'section-title'}, h('h2', {translate:'no'}, title), h('span', {class:'hud'}, hint)),
    h('div', {class:'cards'}, view.programs.filter(entry => entry.group === id).map(programCard))];
  const recent = view.items.slice(0, 12);
  put($('#page'), 
    h('div', {class:'hero'}, h('span', {class:'hud'}, onWeb ? 'Lucid Studio · 웹 에디션' : 'Lucid Studio · 무설치 통합 런처'),
      h('h1', {class:'display'}, '무엇을 만들까요?'),
      h('p', {}, '이미지 · 벡터 · 출판 · 영상 · 3D · 보드와 문서 · 스프레드시트 · 프레젠테이션을 하나의 런처에서 엽니다.')),
    onWeb && h('div', {class:'onboard download-cta'}, glyph('download'),
      h('div', {}, h('b', {}, '데스크톱용 Lucid Studio'),
        h('p', {}, 'Windows · macOS · Linux용 무설치 합본입니다. 런처와 모든 프로그램이 한 파일에 들어 있어 인터넷 없이 쓸 수 있습니다.')),
      button('다운로드', 'download', {class:'primary', onclick:() => showPage('downloads')})),
    !view.settings.onboarded && h('div', {class:'onboard'}, glyph('info'),
      h('div', {}, h('b', {}, '처음 오셨나요?'),
        h('p', {}, onWeb ? '프로그램을 선택하면 편집기가 새 탭에서 열립니다. 가져온 파일과 편집 결과는 이 브라우저의 라이브러리에 모입니다.'
          : '모든 프로그램은 인터넷 없이 동작합니다. 파일을 이 창으로 끌어다 놓으면 알맞은 프로그램으로 열리고, 결과물은 라이브러리에 모을 수 있습니다.')),
      button('닫기', null, {class:'small', onclick:safely(async () => { view.settings = await host.settings.set({onboarded:true}); draw(); })})),
    section('Studio', '이미지 · 출판 · 영상 · 3D · 보드', 'studio'),
    section('Office', '문서 · 스프레드시트 · 프레젠테이션', 'office'),
    h('div', {class:'section-title'}, h('h2', {}, '최근 라이브러리'), h('span', {class:'spacer'}),
      button('모두 보기', null, {class:'small ghost', onclick:() => showPage('library')})),
    recent.length ? h('div', {class:'recents'}, recent.map(itemTile))
      : h('div', {class:'empty'}, onWeb ? '가져온 파일과 내보낸 결과가 여기에 모입니다.' : '가져온 파일과 내보낸 결과가 여기에 모입니다. 파일을 이 창으로 끌어다 놓으면 알맞은 프로그램으로 엽니다.'));
}

// ---- Library ----------------------------------------------------------------------------------
const sizeText = bytes => bytes > 1e9 ? (bytes / 1e9).toFixed(2) + ' GB' : bytes > 1e6 ? (bytes / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1e3)) + ' KB';
const dateText = time => new Date(time).toLocaleString(language(), {month:'short', day:'numeric', hour:'2-digit', minute:'2-digit'});
function preview(item, large = false) {
  const source = host.library.url(item.id);
  if (item.kind === 'image') return h('img', {src:source, alt:'', loading:large ? 'eager' : 'lazy'});
  if (item.kind === 'video') return large ? h('video', {src:source, controls:true, autoplay:true, loop:true}) : h('video', {src:source + '#t=0.1', muted:true, preload:'metadata'});
  if (item.kind === 'audio' && large) return h('audio', {src:source, controls:true, autoplay:true, style:'width:80%'});
  return h('div', {class:large ? 'empty' : 'ph'}, glyph(KIND_ICONS[item.kind] || 'doc'), large && h('p', {translate:'no'}, item.file));
}
function itemTile(item) {
  return h('div', {class:'item' + (view.picked.has(item.id) ? ' sel' : ''), draggable:true, data:{item:item.id},
    onclick:() => view.picking ? togglePick(item.id) : openViewer(item.id),
    ondragstart:event => event.dataTransfer.setData('text/lucid-library', item.id)},
    preview(item), h('span', {class:'check'}, view.picked.has(item.id) && glyph('check')), item.starred && h('span', {class:'fav'}, glyph('star')),
    h('div', {class:'meta', translate:'no'}, h('b', {}, item.name), h('span', {}, dateText(item.created) + ' · ' + sizeText(item.size))));
}
function matching() {
  const {kind, text, folder, starred} = view.filter;
  const needle = text.trim().toLowerCase();
  return view.items.filter(item => (kind === 'all' || item.kind === kind || (kind === 'model' && item.kind === 'splat'))
    && (!folder || item.folder === folder) && (!starred || item.starred)
    && (!needle || [item.name, item.file, ...(item.tags || [])].join(' ').toLowerCase().includes(needle)));
}
function togglePick(id) { view.picked.has(id) ? view.picked.delete(id) : view.picked.add(id); drawLibrary(); }
function ask(title, label, value = '') {
  return new Promise(resolve => {
    let answer = null;
    const dialog = modal('', box => {
      const input = h('input', {type:'text', value, autofocus:true});
      add(box, h('form', {method:'dialog', onsubmit:() => { answer = input.value.trim(); }},
        h('div', {class:'modal-head'}, h('h2', {}, title)),
        h('div', {class:'modal-body', style:'width:380px'}, h('label', {class:'field'}, h('span', {}, label), input)),
        h('div', {class:'modal-foot'}, button('취소', null, {onclick:() => box.close()}), h('button', {class:'btn primary'}, '확인'))));
    });
    dialog.addEventListener('close', () => resolve(answer || null));
  });
}
function drawLibrary() {
  const list = matching(), filter = view.filter;
  const search = h('input', {type:'search', id:'lib-search', placeholder:'이름 · 태그 검색', value:filter.text});
  search.addEventListener('input', () => {
    filter.text = search.value;
    clearTimeout(search.timer);
    search.timer = setTimeout(() => { const at = search.selectionStart; drawLibrary(); const next = $('#lib-search'); next.focus(); next.setSelectionRange(at, at); }, 160);
  });
  const chip = (label, on, action, name) => h('button', {class:'chip' + (on ? ' on' : ''), type:'button', onclick:action}, name && glyph(name), label);
  const batch = view.picking ? [
    button('내보내기', 'download', {class:'small', onclick:safely(() => withPicked(ids => host.library.export(ids)))}),
    button('Cut으로', 'scissors', {class:'small', onclick:safely(() => withPicked(ids => host.library.send(ids, 'cut')))}),
    button('Board로', 'board', {class:'small', onclick:safely(() => withPicked(ids => host.library.send(ids, 'board')))}),
    h('select', {onchange:safely(async event => { const target = event.target.value; if (!target) return; await withPicked(async ids => { for (const id of ids) await host.library.update(id, {folder:target === '-' ? null : target}); }); await reload(); })},
      h('option', {value:''}, '폴더로 이동…'), h('option', {value:'-'}, '(폴더 없음)'), view.folders.map(folder => h('option', {value:folder.id, translate:'no'}, folder.name))),
    button('삭제', 'trash', {class:'small danger', onclick:safely(async () => { if (await withPicked(ids => host.library.remove(ids))) { view.picked.clear(); await reload(); } })})] : [];
  const folders = h('div', {class:'folders'}, h('div', {class:'hud', style:'margin:4px 8px 6px'}, '폴더'),
    h('button', {class:'nav' + (!filter.folder ? ' on' : ''), type:'button', onclick:() => { filter.folder = null; drawLibrary(); }}, glyph('library'), h('span', {}, '모든 항목'), h('span', {class:'count'}, view.items.length)),
    view.folders.map(folder => h('button', {class:'nav' + (filter.folder === folder.id ? ' on' : ''), type:'button', style:'--c:' + folder.color, onclick:() => { filter.folder = folder.id; drawLibrary(); }},
      h('span', {class:'swatch'}), h('span', {class:'name', translate:'no'}, folder.name), h('span', {class:'count'}, view.items.filter(item => item.folder === folder.id).length))),
    h('div', {class:'row', style:'margin-top:8px;flex-wrap:wrap'},
      button('새 폴더', 'plus', {class:'small ghost', onclick:safely(async () => { const name = await ask('새 폴더', '폴더 이름', '새 폴더'); if (!name) return; const palette = ['#6f8cff', '#4fc79a', '#f0c060', '#ef8a80', '#6fd0ee', '#c08de6']; await host.library.folder('create', {name, color:palette[view.folders.length % palette.length]}); await reload(); })}),
      filter.folder && button('이름', null, {class:'small ghost', onclick:safely(async () => { const folder = view.folders.find(entry => entry.id === filter.folder); const name = await ask('폴더 이름 바꾸기', '폴더 이름', folder?.name); if (name) { await host.library.folder('rename', {id:folder.id, name}); await reload(); } })}),
      filter.folder && button('삭제', null, {class:'small ghost danger', onclick:safely(async () => { await host.library.folder('delete', {id:filter.folder}); filter.folder = null; await reload(); })})));
  const body = !list.length ? h('div', {class:'empty', style:'flex:1'}, view.items.length ? '조건에 맞는 항목이 없습니다.' : '라이브러리가 비어 있습니다. ‘가져오기’로 파일을 추가하세요.')
    : view.layout === 'grid' ? h('div', {class:'masonry' + (view.picking ? ' selecting' : '')}, list.map(itemTile))
    : h('div', {class:'listview' + (view.picking ? ' selecting' : '')}, list.map(item => h('div', {class:'lrow', onclick:() => view.picking ? togglePick(item.id) : openViewer(item.id)},
        item.kind === 'image' ? h('img', {src:host.library.url(item.id), alt:''}) : h('span', {}, glyph(KIND_ICONS[item.kind] || 'doc')),
        h('b', {class:'file-name'}, (view.picked.has(item.id) ? '✓ ' : '') + item.name), h('span', {}, KIND_NAMES[item.kind] || item.kind), h('span', {translate:'no'}, dateText(item.created)), h('span', {translate:'no'}, sizeText(item.size)))));
  put($('#page'), 
    h('div', {class:'hero'}, h('span', {class:'hud'}, 'Library'), h('h1', {class:'display'}, '라이브러리'),
      h('p', {}, '모든 프로그램이 함께 쓰는 자료실입니다. 가져온 파일, 추출한 프레임, 내보낸 사본이 모입니다.')),
    h('div', {class:'lib-toolbar'}, search,
      KIND_FILTERS.map(([kind, label]) => chip(label, filter.kind === kind, () => { filter.kind = kind; drawLibrary(); })),
      chip('즐겨찾기', filter.starred, () => { filter.starred = !filter.starred; drawLibrary(); }, 'star'),
      h('span', {class:'spacer'}),
      button(view.picking ? tr('{0}개 선택됨', view.picked.size) : '선택', 'check', {class:'small' + (view.picking ? ' primary' : ''), onclick:() => { view.picking = !view.picking; view.picked.clear(); drawLibrary(); }}),
      batch,
      button('', 'grid', {class:'small icon' + (view.layout === 'grid' ? ' primary' : ''), title:'격자', onclick:() => { view.layout = 'grid'; drawLibrary(); }}),
      button('', 'layers', {class:'small icon' + (view.layout === 'list' ? ' primary' : ''), title:'목록', onclick:() => { view.layout = 'list'; drawLibrary(); }}),
      button('가져오기', 'upload', {class:'small', onclick:safely(async () => { await host.library.import(); await reload(); })})),
    h('div', {class:'lib-wrap'}, folders, body));
}
async function withPicked(action) {
  const ids = [...view.picked];
  if (!ids.length) { notify('먼저 항목을 선택하세요.'); return false; }
  return action(ids);
}

// ---- Item viewer ------------------------------------------------------------------------------
function sendTargets(item) {
  if (item.kind === 'image') return [['pixel', 'Pixel에서 편집'], ['vector', 'Vector에 배치'], ['press', 'Press에 배치'], ['board', 'Board에 추가'], ['stage', 'Stage 이미지 판'], ['cut', 'Cut에 가져오기']];
  if (item.kind === 'video') return [['cut', 'Cut에서 편집'], ['board', 'Board에 추가']];
  if (item.kind === 'audio') return [['cut', 'Cut에 가져오기']];
  if (item.kind === 'model' || item.kind === 'splat') return [['stage', 'Stage에서 열기']];
  const match = view.programs.find(entry => entry.accept && new RegExp(entry.accept, 'i').test(item.file));
  return match ? [[match.id, tr('{0}에서 열기', match.name)]] : [];
}
function openViewer(id) {
  const list = view.page === 'library' ? matching() : view.items;
  let at = list.findIndex(item => item.id === id);
  if (at < 0) return;
  const step = by => { at = (at + by + list.length) % list.length; paint(); };
  let dialog;
  const save = safely(async patch => Object.assign(list[at], await host.library.update(list[at].id, patch)));
  function paint() {
    const item = list[at];
    const field = (label, control) => h('label', {class:'field'}, h('span', {}, label), control);
    put(dialog, 
      modalHead(dialog, h('span', {translate:'no'}, item.name), h('span', {class:'hud', translate:'no'}, (at + 1) + ' / ' + list.length)),
      h('div', {class:'lb'},
        h('div', {class:'stage'}, preview(item, true),
          button('', 'chevron', {class:'icon nav-arrow', style:'left:10px;transform:translateY(-50%) rotate(180deg)', title:'이전', onclick:() => step(-1)}),
          button('', 'chevron', {class:'icon nav-arrow', style:'right:10px', title:'다음', onclick:() => step(1)})),
        h('aside', {class:'scroll'},
          field('이름', h('input', {type:'text', value:item.name, onchange:event => save({name:event.target.value})})),
          h('div', {class:'row'},
            h('div', {class:'stars'}, [1, 2, 3, 4, 5].map(score => h('button', {type:'button', class:item.rating >= score ? 'on' : '', onclick:async () => { await save({rating:item.rating === score ? 0 : score}); paint(); }}, glyph('star')))),
            h('span', {class:'spacer'}),
            button(item.starred ? '즐겨찾기됨' : '즐겨찾기', 'star', {class:'small' + (item.starred ? ' primary' : ''), onclick:async () => { await save({starred:!item.starred}); paint(); }})),
          h('dl', {}, h('dt', {}, '종류'), h('dd', {}, h('span', {}, KIND_NAMES[item.kind] || item.kind), h('span', {translate:'no'}, ' · ' + item.mime)), h('dt', {}, '크기'), h('dd', {translate:'no'}, sizeText(item.size)),
            h('dt', {}, '만든 곳'), h('dd', {}, SOURCE_NAMES[item.source?.app] || h('span', {translate:'no'}, program(item.source?.app)?.name || item.source?.app || '')), h('dt', {}, '날짜'), h('dd', {translate:'no'}, new Date(item.created).toLocaleString(language())),
            item.width ? [h('dt', {}, '해상도'), h('dd', {translate:'no'}, item.width + ' × ' + item.height)] : null),
          field('태그 (쉼표로 구분)', h('input', {type:'text', value:(item.tags || []).join(', '), onchange:event => save({tags:event.target.value.split(',')})})),
          field('폴더', h('select', {onchange:event => save({folder:event.target.value || null})}, h('option', {value:''}, '(없음)'),
            view.folders.map(folder => h('option', {value:folder.id, selected:item.folder === folder.id, translate:'no'}, folder.name)))),
          h('div', {class:'hud'}, '작업'),
          h('div', {class:'actions'},
            sendTargets(item).map(([target, label]) => button(label, PROGRAM_ICONS[target], {class:'small', onclick:safely(async () => { dialog.close(); await host.library.send([item.id], target); })})),
            item.kind === 'image' && button('복사', 'copy', {class:'small', onclick:safely(async () => { await host.library.copyImage(item.id); notify('클립보드에 복사했습니다.'); })}),
            button('내보내기', 'download', {class:'small', onclick:safely(() => host.library.export([item.id]))}),
            button(onWeb ? '파일 정보' : '폴더에서 보기', 'folder', {class:'small', onclick:safely(() => host.library.reveal(item.id))}),
            button('삭제', 'trash', {class:'small danger', onclick:safely(async () => { if (await host.library.remove([item.id])) { dialog.close(); await reload(); } })})))));
  }
  dialog = modal('lightbox', box => {
    box.addEventListener('keydown', event => {
      if (event.target.matches('input,select,textarea')) return;
      if (event.key === 'ArrowRight') step(1);
      if (event.key === 'ArrowLeft') step(-1);
    });
  });
  paint();
}

// ---- Downloads --------------------------------------------------------------------------------
function thisSystem() {
  const text = (navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || '').toLowerCase();
  if (text.includes('win')) return 'windows';
  if (text.includes('mac')) return 'macos';
  if (text.includes('linux') || text.includes('x11')) return 'linux';
  return '';
}
async function loadDownloads() {
  if (view.downloads) return view.downloads;
  try {
    const response = await fetch(onWeb ? 'studio/downloads.json' : 'downloads.json', {cache:'no-cache'});
    if (!response.ok) throw Error('HTTP ' + response.status);
    view.downloads = await response.json();
  } catch {
    view.downloads = {version:view.info.version, page:RELEASES, desktop:[], unavailable:true};
  }
  return view.downloads;
}
async function drawDownloads() {
  const page = $('#page');
  put(page, h('div', {class:'hero'}, h('span', {class:'hud'}, 'Downloads'), h('h1', {class:'display'}, 'Lucid Studio 다운로드'),
    h('p', {}, '런처와 모든 프로그램(Pixel · Vector · Press · Cut · Stage · Board · Writer · Calc · Impress)이 들어 있는 무설치 합본입니다. 압축을 모두 푼 뒤 실행하세요.')));
  const data = await loadDownloads();
  if (view.page !== 'downloads' || view.active !== null) return;
  const mine = thisSystem();
  const card = file => h('a', {class:'card download' + (file.os === mine ? ' recommended' : ''), href:file.url, download:file.name, rel:'noopener', style:'--c:#6fb3ff'},
    file.os === mine && h('span', {class:'badge'}, '이 컴퓨터'),
    h('span', {class:'mark'}, glyph('download')), h('b', {translate:'no'}, file.label),
    h('span', {}, h('span', {}, file.note), file.size && h('span', {translate:'no'}, ' · ' + sizeText(file.size))),
    h('span', {class:'file-name hud', translate:'no'}, file.name));
  const ordered = [...(data.desktop || [])].sort((a, b) => (b.os === mine) - (a.os === mine));
  add(page, 
    ordered.length ? h('div', {class:'cards downloads'}, ordered.map(card))
      : h('div', {class:'empty'}, '배포 파일 목록을 불러오지 못했습니다. 아래 GitHub 릴리스 페이지에서 받으세요.'),
    h('div', {class:'section-title'}, h('h2', {}, '실행 방법')),
    h('dl', {class:'kv howto'},
      h('dt', {translate:'no'}, 'Windows'), h('dd', {}, 'ZIP을 모두 푼 뒤 Lucid Studio.exe 를 실행합니다. 서명되지 않은 미리보기 빌드이므로 SmartScreen이 뜨면 ‘추가 정보 → 실행’을 선택하세요.'),
      h('dt', {translate:'no'}, 'macOS'), h('dd', {}, 'ZIP을 풀고 Lucid Studio.app 을 응용 프로그램 폴더로 옮긴 뒤, 처음 한 번은 Control-클릭 → 열기로 실행합니다. Apple 공증을 받지 않은 빌드입니다.'),
      h('dt', {translate:'no'}, 'Linux'), h('dd', {}, '압축을 풀고 폴더 안의 lucid-studio 를 실행합니다 (필요하면 chmod +x lucid-studio).')),
    h('div', {class:'row', style:'margin-top:22px;flex-wrap:wrap'},
      h('a', {class:'btn', href:data.page || RELEASES, target:'_blank', rel:'noopener'}, glyph('external'), 'GitHub 릴리스 · 체크섬'),
      data.source && h('a', {class:'btn', href:data.source.url, download:data.source.name, rel:'noopener'}, glyph('download'), tr('통합 소스 ({0})', data.source.name))),
    h('p', {class:'help', style:'margin-top:14px;color:var(--muted)'}, tr('버전 {0} · 다운로드는 이 런처 페이지와 GitHub 릴리스에서만 제공합니다.', data.version || '')));
}

// ---- Settings ---------------------------------------------------------------------------------
async function openSettings() {
  view.settings = await host.settings.get();
  const engine = onWeb ? null : await host.office.engine();
  let pane = 'general';
  const panes = [['general', '일반'], ['library', '라이브러리'], !onWeb && ['office', 'Office 엔진'], ['about', '정보']].filter(Boolean);
  const change = safely(async patch => { view.settings = await host.settings.set(patch); });
  const toggle = (key, label) => h('label', {class:'toggle'}, h('input', {type:'checkbox', checked:!!view.settings[key], onchange:event => change({[key]:event.target.checked})}), ' ' + label);
  const choice = (value, title, text) => h('label', {class:'choice'},
    h('input', {type:'radio', name:'openMode', value, checked:(view.settings.openMode === 'tab' ? 'tab' : 'window') === value, onchange:() => change({openMode:value})}),
    h('span', {}, h('b', {}, title), h('small', {}, text)));
  const content = () => ({
    general:[h('h3', {}, '일반'),
      !onWeb && [h('div', {class:'hud', style:'margin:6px 0 8px'}, '프로그램 열기 방식'),
        choice('window', '별도 창 (기본)', '각 프로그램이 자기 창에서 열립니다. 이 런처는 홈 · 라이브러리 · 설정 창으로 남고 위쪽 막대에 열린 창이 표시됩니다.'),
        choice('tab', '런처 안 탭', '한 창 안에서 탭으로 엽니다. 프로그램 화면에서는 사이드 메뉴가 숨고 ‘홈’ 탭을 누르면 다시 나타납니다.'),
        h('p', {class:'help', style:'margin:6px 0 18px'}, '다음에 여는 프로그램부터 적용됩니다. Ctrl+Alt+0 은 런처, Ctrl+Alt+1…9 와 Ctrl+Tab 은 열린 프로그램으로 이동합니다.')],
      toggle('sounds', '알림음 사용')],
    library:[h('h3', {}, '라이브러리'), h('p', {class:'help'}, '모든 프로그램이 함께 쓰는 자료실입니다.'),
      toggle('copyExportsToLibrary', '각 프로그램에서 내보낸 파일의 사본을 라이브러리에도 저장')],
    office:engine && [h('h3', {}, 'Office 엔진 (LibreOffice WASM)'),
      h('p', {class:'help'}, 'Calc · Impress, 그리고 Writer의 DOCX/ODT/RTF 편집에 쓰입니다. HWP/HWPX와 PDF는 엔진 없이 동작합니다.'),
      h('dl', {class:'kv'}, h('dt', {}, '상태'), h('dd', {}, h('b', {style:'color:var(--' + (engine.installed ? 'ok' : 'bad') + ')'}, engine.installed ? '설치됨' : '설치 안 됨')),
        ['soffice.wasm', 'soffice.data'].map(name => [h('dt', {translate:'no'}, name), h('dd', {}, h('span', {}, engine.files?.[name] ? '있음' : '없음'), engine.expected?.[name] && h('span', {translate:'no'}, ' · ' + engine.expected[name].size + ' bytes'))])),
      !engine.installed && engineHelp(async how => { const result = await installEngine(how); if (result) { Object.assign(engine, result.status); repaint(); } })],
    about:[h('h3', {}, 'Lucid Studio'),
      h('dl', {class:'kv'}, h('dt', {}, '버전'), h('dd', {translate:'no'}, (view.info.version || '') + (view.info.electron ? ' · Electron ' + view.info.electron : '')),
        h('dt', {}, '플랫폼'), h('dd', {translate:'no'}, [view.info.platform, view.info.arch].filter(Boolean).join('-')),
        h('dt', {}, '데이터'), h('dd', {}, h('span', onWeb ? {} : {translate:'no'}, view.info.data || ''), view.info.portable && h('span', {}, ' (무설치 · 실행 파일 옆)')),
        !onWeb && [h('dt', {translate:'no'}, 'FFmpeg'), h('dd', {}, view.info.ffmpeg ? '포함됨' : '없음 — Cut 렌더를 쓸 수 없습니다')]),
      h('p', {class:'help', style:'margin-top:16px'}, 'Studio 편집기 6종과 Office 3종을 묶은 통합본입니다. 오픈소스 구성 요소의 라이선스 고지는 licenses 폴더에 있습니다.'),
      h('a', {class:'btn small', href:RELEASES, target:'_blank', rel:'noopener'}, glyph('external'), '새 버전 · 다른 운영체제용 받기')]
  })[pane];
  let dialog;
  function repaint() {
    put(dialog, modalHead(dialog, '설정'),
      h('div', {class:'settings'},
        h('nav', {}, panes.map(([id, label]) => h('button', {class:'nav' + (pane === id ? ' on' : ''), type:'button', onclick:() => { pane = id; repaint(); }}, label))),
        h('div', {class:'pane scroll'}, content())));
  }
  dialog = modal('', () => {});
  repaint();
}

// ---- Shortcuts --------------------------------------------------------------------------------
const SHORTCUTS = {
  '어디서나 (Lucid Studio)':[['단축키 안내', 'F1'], ['다음 / 이전 프로그램', 'Ctrl+Tab / Ctrl+Shift+Tab'], ['런처(홈)', 'Ctrl+Alt+0'], ['N번째 프로그램', 'Ctrl+Alt+1…9'], ['라이브러리', 'Ctrl+Alt+L'], ['현재 프로그램 닫기', 'Ctrl+Shift+W']],
  'Pixel':[['이동 / 선택 윤곽', 'V / M'], ['올가미 계열', 'L / Shift+L'], ['빠른 선택 · 자동 선택', 'W / Shift+W'], ['브러시 / 지우개', 'B / E'], ['자르기', 'C'], ['자유 변형', 'Ctrl+T'], ['새 레이어', 'Ctrl+Shift+N'], ['라이브러리 서랍', 'Ctrl+Alt+B']],
  'Cut':[['재생 / 정지', 'Space'], ['인 / 아웃', 'I / O'], ['편집점 추가', 'Ctrl+K'], ['삽입 / 덮어쓰기', ', / .'], ['프레임 이동', '← / →'], ['플레이헤드까지 리플 트림', 'Q / W'], ['프레임 내보내기', 'Ctrl+Shift+E']],
  'Stage (3D)':[['이동 / 회전 / 크기', 'W / E / R'], ['로컬 · 월드 전환', 'Q'], ['스냅', 'N'], ['선택 객체로 초점', 'F'], ['키프레임 추가', 'I'], ['재생', 'Space'], ['카메라 뷰', 'C'], ['포즈 모드', 'K'], ['복제 / 삭제', 'Ctrl+D / Del']],
  'Board':[['선택 / 올가미 / 텍스트', 'V / L / T'], ['샷 이동 · 재생', '← / → · Space'], ['그룹 / 해제', 'Ctrl+G / Ctrl+Shift+G'], ['화면 맞춤', 'Shift+1'], ['평점', '0…5'], ['발표 모드', 'P']],
  'Writer':[['메모 삽입 (HWP)', 'Ctrl+Alt+M'], ['저장', 'Ctrl+S']]
};
function openShortcuts() {
  if ($('dialog.shortcuts')) return;
  modal('shortcuts', dialog => add(dialog, modalHead(dialog, '단축키'),
    h('div', {class:'modal-body', style:'width:min(960px,90vw)'},
      h('div', {class:'short-grid'}, Object.entries(SHORTCUTS).map(([title, rows]) => h('div', {}, h('h4', title.includes('Lucid Studio') ? {} : {translate:'no'}, title),
        h('table', {}, rows.map(([what, keys]) => h('tr', {}, h('td', {}, what), h('td', {}, h('kbd', {translate:'no'}, keys)))))))),
      h('p', {class:'help', style:'margin-top:14px;color:var(--muted)'}, 'macOS에서는 Ctrl 대신 Command를 씁니다.'))));
}

// ---- Office engine (desktop) ------------------------------------------------------------------
function engineHelp(run) {
  return [h('p', {class:'help', style:'margin-top:14px'}, '이 배포본에 엔진이 빠져 있다면 soffice.wasm 과 soffice.data 가 든 폴더나 ZIP을 고르세요. 파일은 SHA-256으로 확인한 뒤 설치합니다.'),
    h('div', {class:'row', style:'flex-wrap:wrap'},
      button('자동으로 찾기', 'search', {class:'primary', onclick:safely(() => run('auto'))}),
      button('ZIP · 엔진 파일 선택…', 'upload', {onclick:safely(() => run('files'))}),
      button('폴더 선택…', 'folder', {onclick:safely(() => run('folder'))}))];
}
async function installEngine(how) {
  const result = how === 'auto' ? await host.office.auto() : await host.office.install(how);
  if (!result) { if (how === 'auto') notify('자동으로 찾지 못했습니다. 엔진 ZIP이나 폴더를 직접 고르세요.', true); return null; }
  view.engine = result.status;
  draw();
  notify(result.status.installed ? 'Office 엔진을 설치했습니다.' : '일부만 설치했습니다. 나머지 파일도 고르세요.', !result.status.installed);
  return result;
}
function openEngineDialog(id) {
  if ($('dialog.engine')) return;
  const entry = program(id);
  modal('engine', dialog => add(dialog, modalHead(dialog, tr('{0}: Office 엔진이 필요합니다', entry?.title || 'Lucid Office')),
    h('div', {class:'modal-body', style:'width:min(640px,90vw)'},
      h('p', {style:'margin:0'}, tr('{0}: LibreOffice 엔진으로 동작하는 프로그램입니다. 한 번 설치하면 Calc · Impress · Writer(DOCX/ODT)에서 함께 씁니다.', entry?.name || 'Office')),
      engineHelp(async how => { const result = await installEngine(how); if (result?.status.installed) { dialog.close(); if (id) await host.open(id); } }))));
}
host.onNeedEngine(({program:id}) => openEngineDialog(id));

// ---- Files dropped from the operating system --------------------------------------------------
let dragDepth = 0, dropHint = null;
const carriesFiles = event => [...event.dataTransfer.types].includes('Files');
addEventListener('dragenter', event => {
  if (!carriesFiles(event)) return;
  dragDepth++;
  dropHint ??= document.body.appendChild(h('div', {class:'drop-hint'}, view.page === 'library' ? '라이브러리에 추가' : '알맞은 프로그램으로 열기 (Shift: 라이브러리에 추가)'));
});
addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; dropHint?.remove(); dropHint = null; } });
addEventListener('dragover', event => { if (carriesFiles(event)) event.preventDefault(); });
addEventListener('drop', safely(async event => {
  event.preventDefault();
  dragDepth = 0; dropHint?.remove(); dropHint = null;
  const files = [...event.dataTransfer.files].map(file => host.pathForFile(file)).filter(Boolean);
  if (!files.length) return;
  if (view.page === 'library' || event.shiftKey) {
    if (onWeb) for (const file of files) await host.library.add(file.name, file, {source:{app:'import'}});
    else await host.library.importPaths(files);
    await reload();
    notify(tr('{0}개 항목을 라이브러리에 추가했습니다.', files.length));
  } else await host.openPaths(files);
}));

// ---- Live updates -----------------------------------------------------------------------------
async function reload() {
  const listing = await host.library.list({});
  view.items = listing.items; view.folders = listing.folders || [];
  draw();
}
let reloadTimer;
host.library.onChange?.(() => { clearTimeout(reloadTimer); reloadTimer = setTimeout(() => reload().catch(() => {}), 150); });
host.onTabs(async ({tabs, active}) => {
  view.tabs = tabs; view.active = active;
  if (!view.engine.installed) view.engine = await host.office.engine();
  draw(); reportLayout();
});
host.onToast(({message, error}) => notify(message, error));
host.onCommand(command => {
  if (command === 'shortcuts') openShortcuts();
  if (command === 'settings') openSettings();
  if (command === 'library') showPage('library');
});
addEventListener('keydown', event => { if (event.key === 'F1') { event.preventDefault(); openShortcuts(); } });

// ---- Start ------------------------------------------------------------------------------------
await window.LucidLocale?.ready?.catch(() => {});
document.addEventListener('lucid-language-change', () => draw());
[view.programs, view.info, view.settings, view.engine] = await Promise.all([host.programs(), host.info(), host.settings.get(), host.office.engine()]);
const opened = await host.tabs();
view.tabs = opened.tabs; view.active = opened.active;
if (new URLSearchParams(location.search).get('page') === 'downloads' || location.hash === '#downloads') view.page = 'downloads';
await reload().catch(error => { console.warn(error); draw(); });
reportLayout();
document.body.dataset.ready = '1';
