// Exercises links, attachments, outline, annotations, forms, privacy and size tools:  node scripts/test-pdf-extras.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import * as mupdf from '../office/vendor/mupdf/mupdf.js';
import {PDFEngine} from '../office/pdf/engine.js';
import {listFaces, extractFace} from '../office/pdf/font-face.js';

const engine = new PDFEngine();
const gothic = new Uint8Array(await fs.readFile(new URL('../office/fonts/NanumGothic.ttf', import.meta.url)));
const myeongjo = new Uint8Array(await fs.readFile(new URL('../office/fonts/NanumMyeongjo.ttf', import.meta.url)));
engine.setFont(gothic);
const open = bytes => new mupdf.PDFDocument(bytes);
const bytesOf = doc => { const buffer = doc.saveToBuffer('compress'), bytes = new Uint8Array(buffer.asUint8Array()); buffer.destroy(); return bytes; };
function sample(lines) {
  const doc = new mupdf.PDFDocument(), font = doc.addSimpleFont(new mupdf.Font('Helvetica'));
  lines.forEach((text, i) => doc.insertPage(-1, doc.addPage([0, 0, 400, 500], 0, {Font:{F1:font}}, `BT /F1 14 Tf 40 430 Td (${text}) Tj ET`)));
  return bytesOf(doc);
}
const words = (bytes, password) => { const doc = open(bytes); if (password !== undefined) assert.ok(doc.authenticatePassword(password)); return Array.from({length:doc.countPages()}, (_, i) => doc.loadPage(i).toStructuredText().asText().trim()); };
const view = index => engine.render(index, 1);
const fresh = (pages = 5) => engine.open(sample(Array.from({length:pages}, (_, i) => `Page ${i + 1}`)), 'sample.pdf');

// fonts: a chosen font is cut down to the used glyphs, and a collection file gives up a single face
assert.equal(listFaces(myeongjo)[0].postscript, 'NanumMyeongjo');
assert.ok(extractFace(myeongjo).metrics.top > 500);

// pages
fresh();
engine.duplicatePages([1, 2]);
assert.deepEqual(words(engine.export()).map(t => t.slice(5)), ['1', '2', '3', '2', '3', '4', '5']);
engine.undo();
engine.rotatePages([0, 1], -90);
assert.equal(engine.doc.findPage(1).get('Rotate').asNumber(), 270);
engine.replacePages(sample(['New A', 'New B', 'New C']), '', {from:1, to:2, pages:[0, 2]});
assert.deepEqual(words(engine.export()), ['Page 1', 'New A', 'New C', 'Page 4', 'Page 5']);
engine.replacePages(sample(['Last']), '', {from:4, to:4});
assert.equal(words(engine.export())[4], 'Last');
engine.deletePages([0, 1]);
assert.equal(engine.info().pages, 3);
assert.throws(() => engine.deletePages([0, 1, 2]), /모든 페이지/);

// text boxes with fonts, alignment, fill; upright on turned pages
fresh(2);
engine.registerFont('m', myeongjo);
engine.rotatePages([1], 90);
for (const page of [0, 1]) {
  engine.add(page, {kind:'text', rect:[50, 60, 250, 120], text:'가운데 글', size:16, color:'#003399', font:'m', align:'center', fill:'#ffff99', border:'#ff0000', opacity:80});
  const line = view(page).lines.find(item => item.text.includes('가운데'));
  assert.ok(line, 'text box is searchable');
  assert.deepEqual([Math.round(line.direction?.[0] ?? 1), Math.round(line.direction?.[1] ?? 0)], [1, 0]);
  assert.ok(Math.abs((line.rect[0] + line.rect[2]) / 2 - 150) < 2 && line.rect[1] > 58 && line.rect[3] < 100, 'text box position ' + line.rect);
}
assert.ok(engine.export().length < 120000, 'only used glyphs are stored');
engine.edit(0, 0, {text:'고침', size:20});
assert.ok(view(0).lines.some(line => line.text === '고침'));
engine.add(0, {kind:'stamp', rect:[250, 300, 380, 350], text:'승인', color:'#c62828'});
assert.ok(view(0).annotations.some(item => item.type === 'Stamp'));

// highlighters show in their own colour
{
  engine.add(1, {kind:'area', rect:[10, 300, 110, 380], color:'#ffee00'});
  const {pixels, width} = engine.render(1, 1), at = (340 * width + 60) * 4;
  assert.ok(pixels[at] > 250 && pixels[at + 1] > 240 && pixels[at + 2] < 180 && pixels[at + 3] === 255, 'highlight colour ' + pixels.slice(at, at + 4));
}

// marks follow the text between the two points
engine.add(0, {kind:'highlight', rect:[38, 55, 90, 75], points:[[41, 66], [80, 66]], color:'#ffee00'});
engine.add(0, {kind:'rectangle', rect:[20, 200, 120, 260], color:'#ff0000', width:2});
let shape = view(0).annotations.find(item => item.type === 'Square');
engine.edit(0, shape.id, {width:4, dash:true, fill:'#00ff00', opacity:40, author:'검토자'});
shape = view(0).annotations.find(item => item.type === 'Square');
assert.deepEqual([shape.style.width, shape.style.dash, shape.style.fill, shape.style.opacity, shape.style.author], [4, true, '#00ff00', 40, '검토자']);
engine.edit(0, shape.id, {fill:null});
assert.equal(view(0).annotations.find(item => item.type === 'Square').style.fill, null);
engine.add(0, {kind:'line', rect:[20, 300, 120, 340], color:'#0000ff'});
const line = view(0).annotations.find(item => item.type === 'Line');
engine.edit(0, line.id, {ends:['Circle', 'OpenArrow']});
assert.deepEqual(view(0).annotations.find(item => item.type === 'Line').style.ends, ['Circle', 'OpenArrow']);

// align two objects
engine.add(0, {kind:'ellipse', rect:[200, 210, 240, 240], color:'#ff0000'});
let ids = view(0).annotations.filter(item => ['Square', 'Circle'].includes(item.type)).map(item => item.id);
engine.alignAnnotations(0, ids, 'left');
const lefts = view(0).annotations.filter(item => ['Square', 'Circle'].includes(item.type)).map(item => item.rect[0]);
assert.ok(Math.abs(lefts[0] - lefts[1]) < 1, 'aligned ' + lefts);

// annotations to a file and back
const count = engine.comments().length, carried = engine.annotationFile();
assert.ok(!words(carried)[0].includes('Page 1'));
engine.deleteAnnotations({});
assert.equal(engine.comments().length, 0);
assert.equal(engine.importAnnotations(carried).added, count);
assert.equal(engine.comments().length, count);
assert.equal(words(engine.export())[0].includes('Page 1'), true);
engine.deleteAnnotations({group:'draw'});
assert.ok(!view(0).annotations.some(item => item.type === 'Square') && view(0).annotations.some(item => item.type === 'Stamp'));
assert.equal(engine.render(0, 1, {hideAnnotations:true}).annotations.length, 0);

// links
fresh();
engine.addLink(0, [40, 50, 120, 80], {page:3}, {style:'solid', width:2, color:'#ff0000'});
engine.addLink(0, [40, 90, 120, 120], {uri:'example.com/가'.replace('가', 'a')}, {style:'none'});
engine.addLink(0, [40, 130, 120, 160], {file:'부록.pdf'}, {style:'underline'});
let links = view(0).links;
assert.deepEqual(links.map(item => [item.page, item.uri.startsWith('https://example.com'), item.file, item.style]), [[3, false, null, 'solid'], [null, true, null, 'none'], [null, false, '부록.pdf', 'underline']]);
assert.throws(() => engine.addLink(0, [40, 50, 120, 80], {uri:'javascript:alert(1)'}), /주소/);
engine.updateLink(0, links[0].id, links[0].rect, {page:1}, {style:'dashed'});
engine.removeLink(0, view(0).links.find(item => item.external).id);
links = view(0).links;
assert.deepEqual(links.map(item => item.page).sort(), [1, null]);
assert.equal(open(engine.export()).loadPage(0).getLinks().length, 2);

// attachments
engine.attachFile('자료.txt', 'text/plain', new TextEncoder().encode('첨부 내용'));
engine.attachFile('자료.txt', 'text/plain', new TextEncoder().encode('둘째'));
engine.attachFile('핀.txt', 'text/plain', new TextEncoder().encode('핀 내용'), {page:0, point:[200, 200]});
const files = engine.attachments();
assert.equal(files.length, 3);
for (const item of files) assert.equal(item.size, engine.attachmentBytes(item.name).length);
assert.deepEqual(files.map(item => new TextDecoder().decode(engine.attachmentBytes(item.name))).sort(), ['둘째', '첨부 내용', '핀 내용'].sort());
engine.removeAttachment(files[0].name);
assert.equal(engine.attachments().length, 2);

// outline
engine.setOutline([{title:'1장', page:0, depth:0}, {title:'1.1 절', page:1, depth:1}, {title:'1.1.1', page:2, depth:2}, {title:'2장', page:3, depth:0}]);
assert.deepEqual(engine.outline().map(item => [item.title, item.page, item.children.length]), [['1장', 0, 1], ['2장', 3, 0]]);
engine.setOutline([{title:'1장', page:0, depth:0}, {title:'새 장', page:4, depth:0}]);
assert.deepEqual(engine.outline().map(item => [item.title, item.page]), [['1장', 0], ['새 장', 4]]);
assert.throws(() => engine.setOutline([{title:'x', page:9, depth:0}]), /페이지 번호/);
engine.addBookmark({title:'덧붙임', page:2});
assert.equal(engine.outline().length, 3);

// personal data
engine.open(sample(['mail hong@example.co.kr tel 010-1234-5678', 'id 900101-1234567 biz 123-45-67890', 'card 4111-1111-1111-1111 and 1234-5678-1234-5678', 'date 2026-12-22 no 20261222']), 'p.pdf');
const kinds = ['email', 'phone', 'resident', 'business', 'card'], hits = engine.findPrivate(kinds);
assert.deepEqual(hits.map(hit => hit.kind), ['email', 'phone', 'resident', 'business', 'card']);
engine.redactAreas(hits);
const left = words(engine.export()).join(' ');
for (const hit of hits) assert.ok(!left.includes(hit.text), 'cleared ' + hit.text);
assert.ok(left.includes('mail') && left.includes('1234-5678-1234-5678') && left.includes('2026-12-22'));

// security: algorithms, permissions, and taking the password away
fresh(2);
for (const method of ['rc4-128', 'aes-128', 'aes-256']) {
  const locked = engine.export({password:'user1', ownerPassword:'owner1', method, permissions:-4 & ~4});
  assert.throws(() => engine.open(locked, 'x.pdf', 'wrong'), /PASSWORD_REQUIRED/);
  engine.open(locked, 'x.pdf', 'user1');
  const info = engine.securityInfo();
  assert.equal(info.method, {'rc4-128':'RC4 128비트', 'aes-128':'AES 128비트', 'aes-256':'AES 256비트'}[method]);
  assert.equal(info.permissions.print, false);
  assert.ok(open(engine.export()).needsPassword(), 'keeps its password');
  assert.throws(() => engine.export({removePassword:true}), /권한 암호/);
  assert.throws(() => engine.unlock('user1'), /맞지 않습니다/);
  engine.unlock('owner1');
  assert.ok(!open(engine.export({removePassword:true})).needsPassword());
  engine.open(locked, 'x.pdf', 'owner1');
  assert.equal(engine.securityInfo().permissions.print, true);
  assert.ok(!open(engine.export({removePassword:true})).needsPassword());
}

// form data round trip
{
  const doc = new mupdf.PDFDocument();
  doc.insertPage(-1, doc.addPage([0, 0, 400, 500], 0, {}, ''));
  const page = doc.findPage(0), font = doc.addSimpleFont(new mupdf.Font('Helvetica'));
  const on = doc.addStream('0 0 10 10 re f', {Type:'XObject', Subtype:'Form', BBox:[0, 0, 10, 10]}), off = doc.addStream('', {Type:'XObject', Subtype:'Form', BBox:[0, 0, 10, 10]});
  const text = doc.addObject({Type:'Annot', Subtype:'Widget', FT:'Tx', T:'(name)', V:'(old)', DV:'(default)', DA:'(/Helv 12 Tf 0 g)', Rect:[50, 400, 200, 420], F:4, P:page});
  const check = doc.addObject({Type:'Annot', Subtype:'Widget', FT:'Btn', T:'(agree)', V:'Off', AS:'Off', AP:{N:{Agree:on, Off:off}}, Rect:[50, 350, 62, 362], F:4, P:page});
  page.put('Annots', [text, check]);
  doc.getTrailer().get('Root').put('AcroForm', {Fields:[text, check], DA:'(/Helv 12 Tf 0 g)', DR:{Font:{Helv:font}}});
  engine.open(bytesOf(doc), 'form.pdf');
}
assert.deepEqual(engine.formData(), [{name:'name', value:'old'}, {name:'agree', value:'Off'}]);
assert.equal(view(0).fields.length, 2);
engine.importFormData([{name:'name', value:'Hong'}, {name:'agree', value:'Agree'}, {name:'none', value:'x'}]);
assert.deepEqual(engine.formData(), [{name:'name', value:'Hong'}, {name:'agree', value:'Agree'}]);
engine.resetForms();
assert.equal(engine.formData()[0].value, 'default');
engine.add(0, {kind:'comment', rect:[10, 10, 30, 30], text:'메모', color:'#ffcc00'});
engine.flatten({annotations:false});
assert.throws(() => engine.formData(), /입력란이 없습니다/);
assert.equal(engine.comments().length, 1);

// size reduction, page areas, HTML, print image
{
  const pixels = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, 1600, 1200], false), data = pixels.getPixels();
  for (let i = 0, seed = 1; i < data.length; i++) { seed = (seed * 48271) % 2147483647; data[i] = seed & 255; }
  const doc = new mupdf.PDFDocument(), picture = doc.addImage(new mupdf.Image(pixels.asPNG()));
  doc.insertPage(-1, doc.addPage([0, 0, 400, 300], 0, {XObject:{Im0:picture}}, 'q 400 0 0 300 0 0 cm /Im0 Do Q'));
  engine.open(bytesOf(doc), 'big.pdf');
  const result = engine.reduce({dpi:96, quality:60});
  assert.ok(result.pictures === 1 && result.after < result.before / 4, JSON.stringify([result.before, result.after]));
  assert.equal(open(result.bytes).countPages(), 1);
}
fresh(2);
assert.deepEqual([...engine.areaImage(0, [30, 40, 130, 90], 2).slice(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
assert.ok(engine.html().includes('Page 2'));
assert.deepEqual([...engine.printImage(0).bytes.slice(0, 2)], [0xff, 0xd8]);
engine.setWatermark({type:'text', text:'층', font:'', size:40, align:'center', color:'#000000', rotate:0, opacity:50, vertical:'middle', horizontal:'center', moveX:0, moveY:0, scope:'all', view:true, print:true});
assert.equal(engine.layers().length, 1);
engine.setLayer(0, false);
assert.equal(engine.layers()[0].visible, false);
console.log('PDF extras: all checks passed');
