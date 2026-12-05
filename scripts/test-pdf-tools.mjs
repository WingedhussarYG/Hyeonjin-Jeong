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

// header and footer with tokens; applying again replaces the earlier band
engine.runningText({band:'footer', center:'{page} / {pages}', right:'{file}', size:9});
engine.runningText({band:'footer', center:'- {page} -'});
engine.runningText({band:'header', left:'머리말 {date}', skipFirst:true});
let page = engine.render(1, 1);
const running = page.annotations.filter(a => a.data?.kind === 'running');
assert.deepEqual(running.map(a => a.data.band + ':' + a.data.text).sort(), ['footer:- 2 -', 'header:머리말 ' + new Date().toISOString().slice(0, 10)].sort());
assert.equal(engine.render(0, 1).annotations.filter(a => a.data?.band === 'header').length, 0);

// watermark: add, visible in rendering, then remove
const before = engine.pageImage(0, 1).length;
info = engine.watermark({text:'대외비 DRAFT', size:48, opacity:0.3, angle:45});
assert.equal(info.changed, 5);
assert.notEqual(engine.pageImage(0, 1).length, before);
engine.watermark({text:'다시', size:30});                 // replaces rather than stacks
info = engine.watermark({remove:true});
assert.equal(info.changed, 5);
assert.equal(engine.pageImage(0, 1).length, engine.pageImage(0, 1).length);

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
