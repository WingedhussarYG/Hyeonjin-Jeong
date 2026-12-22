// Exercises the page-level PDF tools on the real MuPDF engine:  node scripts/test-pdf-tools.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import * as mupdf from '../office/vendor/mupdf/mupdf.js';
import {PDFEngine} from '../office/pdf/engine.js';

const engine = new PDFEngine();
engine.setFont(new Uint8Array(await fs.readFile(new URL('../office/fonts/NanumGothic.ttf', import.meta.url))));

function sample(pages, label = 'Page') {
  const doc = new mupdf.PDFDocument(), font = doc.addSimpleFont(new mupdf.Font('Helvetica'));
  for (let i = 0; i < pages; i++) doc.insertPage(-1, doc.addPage([0, 0, 400, 500], 0, {Font:{F1:font}}, `BT /F1 16 Tf 40 430 Td (${label} ${i + 1} secret code) Tj ET`));
  const buffer = doc.saveToBuffer('compress'), bytes = new Uint8Array(buffer.asUint8Array());
  buffer.destroy(); doc.destroy();
  return bytes;
}
const textOf = bytes => { const doc = new mupdf.PDFDocument(bytes); const out = []; for (let i = 0; i < doc.countPages(); i++) { const page = doc.loadPage(i); out.push(page.toStructuredText().asText().trim()); page.destroy(); } doc.destroy(); return out; };
// Reads the open document through a grafted copy, which leaves the undo journal untouched (saving does not).
const current = () => textOf(engine.extractPages(Array.from({length:engine.info().pages}, (_, i) => i)));

engine.open(sample(5), 'sample.pdf');

// arrange: reorder, drop a page, rotate one
let info = engine.arrange({order:[4, 0, 2, 1], turns:{0:90}});
assert.equal(info.pages, 4);
assert.deepEqual(current().map(t => t.match(/Page (\d)/)[1]), ['5', '1', '3', '2']);
assert.throws(() => engine.arrange({order:[0, 0]}), /두 번/);
engine.undo();
assert.equal(engine.info().pages, 5);

// extract and split
assert.deepEqual(textOf(engine.extractPages([1, 3])).map(t => t.match(/Page (\d)/)[1]), ['2', '4']);
const parts = engine.splitEvery(2);
assert.deepEqual(parts.map(p => p.name), ['sample_001-002.pdf', 'sample_003-004.pdf', 'sample_005-005.pdf']);
assert.equal(textOf(parts[2].bytes).length, 1);

// insert pages of another document at a position
info = engine.insertPages(sample(3, 'Extra'), '', {at:1, pages:[2, 0]});
assert.equal(info.pages, 7);
assert.deepEqual(current().slice(0, 4).map(t => t.slice(0, 7)), ['Page 1 ', 'Extra 3', 'Extra 1', 'Page 2 ']);
engine.undo();

// header and footer: positions, ranges, numbering, replacing and removing
const slot = (text, more = {}) => ({text, font:'', size:12, start:1, scope:'all', from:'', to:'', margin:{top:0, left:0, right:0, bottom:0}, ...more});
const linesOf = index => engine.render(index, 1).lines.map(line => line.text);
engine.setBand({band:'footer', slots:{center:slot('%d/%d page', {start:3}), right:slot('끝', {scope:'odd'})}});
engine.setBand({band:'header', slots:{left:slot('머리말 %d', {scope:'part', from:2, to:4, margin:{top:17, left:23}})}});
assert.deepEqual(linesOf(0).slice(1).sort(), ['3/5 page', '끝']);
assert.deepEqual(linesOf(1).slice(1).sort(), ['4/5 page', '머리말 1']);
assert.throws(() => engine.setBand({band:'header', slots:{left:slot('x', {scope:'part', from:4, to:2})}}), /끝 페이지/);
{
  // box height = size * (yMax + |descent|) of the font; the margin is measured from the page edge to that box
  const line = engine.render(1, 1).lines.find(item => item.text.startsWith('머리말')), origin = line.chars[0].origin;
  assert.ok(Math.abs(origin[0] - 23) < 0.5 && Math.abs(origin[1] - (17 + 12 * engine.fontMetrics.top / 1000)) < 0.6, 'header position ' + origin);
}
engine.setBand({band:'footer', slots:{center:slot('- %d -')}});          // replaces the centre only
assert.deepEqual(linesOf(0).slice(1).sort(), ['- 1 -', '끝']);
engine.setBand({band:'footer', slots:{center:null}});
assert.deepEqual(linesOf(0).slice(1), ['끝']);
assert.equal(engine.bandSettings('header').slots.left.text, '머리말 %d');
assert.equal(engine.search('머리말').length, 3);

// saving must leave the open document and its history intact
{
  const saved = engine.export();
  assert.equal(textOf(saved).length, 5);
  engine.arrange({order:[0, 1]}); engine.export(); engine.undo();
  assert.equal(current().length, 5);
  assert.ok(current().every((text, index) => text.includes(`Page ${index + 1} `)));
  assert.ok(textOf(engine.export())[1].includes('머리말 1'));
}

// watermark: add, edit in place, remove
const watermark = {type:'text', text:'대외비\nDRAFT', font:'', size:48, align:'center', color:'#ff0000', rotate:45, opacity:50, vertical:'middle', horizontal:'center', moveX:0, moveY:0, scope:'all', view:true, print:true};
const before = engine.pageImage(0, 1);
// Glyph caching may shift a pixel by one level, so pictures are compared pixel by pixel.
const looksLike = png => { const [a, b] = [png, before].map(bytes => new mupdf.Image(bytes).toPixmap().getPixels().slice()); let worst = 0; a.forEach((value, i) => { worst = Math.max(worst, Math.abs(value - b[i])); }); if (process.env.DEBUG) console.log('worst', worst, a.length, b.length); return a.length === b.length && worst <= 1; };
info = engine.setWatermark(watermark);
assert.equal(info.changed, 5);
assert.ok(!looksLike(engine.pageImage(0, 1)));
engine.setWatermark({...watermark, id:info.id, text:'다시', scope:'even'});
assert.equal(engine.watermarkList().length, 1);
assert.ok(looksLike(engine.pageImage(0, 1)));
engine.setWatermark({...watermark, id:info.id, view:false});                // print only
assert.ok(looksLike(engine.pageImage(0, 1)));
engine.removeWatermarks();
assert.equal(engine.watermarkList().length, 0);
assert.ok(looksLike(engine.pageImage(0, 1)));

// bookmarks
engine.addBookmark({title:'첫 장', page:0});
engine.addBookmark({title:'셋째 장', page:2});
assert.deepEqual(engine.outline().map(o => [o.title, o.page]), [['첫 장', 0], ['셋째 장', 2]]);
engine.removeBookmark(0);
assert.deepEqual(engine.outline().map(o => o.title), ['셋째 장']);

// images: page to PNG and PNG to page
const png = engine.pageImage(0, 1);
assert.deepEqual([...png.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
info = engine.imagePages([png]);
assert.equal(info.pages, 6);

// find and redact
info = engine.redactText('secret code');
assert.equal(info.hits, 5);
assert.ok(current().slice(0, 5).every(t => !t.includes('secret')));
assert.throws(() => engine.redactText('zz-not-there'), /찾지 못했습니다/);

// comments list, flatten, clear info
engine.add(0, {kind:'comment', rect:[50, 50, 70, 70], text:'검토 메모', color:'#ffcc00'});
assert.ok(engine.comments().some(c => c.text === '검토 메모' && c.page === 0));
assert.ok(!engine.comments().some(c => c.kind === 'running'));
engine.flattenAll();
assert.equal(engine.comments().length, 0);
engine.setMetadata({Title:'비밀 제목', Author:'누군가'});
engine.clearInfo();
assert.equal(engine.metadata().Title, '');
assert.deepEqual(engine.attachments(), []);

// the edited document still saves and reopens
const saved = engine.export();
assert.equal(textOf(saved).length, 6);
console.log('PDF page tools: all checks passed');
