// Headers, footers and watermarks for PDF pages, drawn into the page content so every viewer and printer shows them.
// Placement follows ezPDF Editor 3.0: a text box is as tall as the font's own bounding height, box sizes and page
// sizes are taken in whole points, and margins are measured from the visible (cropped, rotated) page edges.
// The marked-content tags and settings are the ones that program uses, so either program can replace the other's work.
import {extractFace} from './font-face.js';

export const markMethods = ['registerFont', 'dropFont', 'bandSettings', 'setBand', 'previewBand', 'watermarkList', 'setWatermark', 'removeWatermarks', 'previewWatermark', 'fontList'];

export const SLOTS = ['left', 'center', 'right'];
const BAND_TAG = {header:'EZPDF_HEADER', footer:'EZPDF_FOOTER'};
const WATERMARK_TAG = 'EZPDF_WATERMARK';
const slotCode = (band, slot) => 'H' + (SLOTS.indexOf(slot) + (band === 'footer' ? 3 : 0));
const fixed = value => Number(Number(value).toFixed(4));
const latin = bytes => { let text = ''; for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192)); return text; };
const binary = text => Uint8Array.from(text, character => character.charCodeAt(0));
const whole = (value, fallback = 0) => Number.isFinite(Number(value)) ? Math.trunc(Number(value)) : fallback;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

// Which pages a range covers, and the page numbering counts from. Page numbers here are zero-based.
export function rangePages({scope = 'all', from, to} = {}, total) {
  if (scope === 'part') {
    const first = whole(from, NaN), last = whole(to, NaN);
    if (!(first >= 1) || !(last >= 1)) throw Error('페이지 범위의 시작과 끝을 지정하세요.');
    if (last < first) throw Error('끝 페이지가 시작 페이지보다 작습니다.\n다시 설정해 주세요.');
    if (last > total) throw Error(`페이지 범위는 1–${total} 안에서 지정하세요.`);
    return {first:first - 1, has:index => index >= first - 1 && index <= last - 1};
  }
  if (scope === 'odd') return {first:0, has:index => index % 2 === 0};
  if (scope === 'even') return {first:1, has:index => index % 2 === 1};
  return {first:0, has:() => true};
}

// First %d = page number, second %d = number of pages from the start of the range to the end of the document.
export function fillText(template, {index, first, total, start = 1, file = ''}) {
  const values = [whole(start, 1) + index - first, total - first];
  let used = 0;
  return String(template ?? '').replace(/[\r\n\t]+/g, ' ').slice(0, 500)
    .replace(/%d/g, match => used < 2 ? values[used++] : match)
    .replaceAll('{page}', values[0]).replaceAll('{pages}', total).replaceAll('{file}', file)
    .replaceAll('{date}', new Date().toLocaleDateString('sv-SE'));
}

// Lower-left corner of the text box, in page coordinates measured from the top-left corner.
export function placeText({band, slot, width, height, pageWidth, pageHeight, margin = {}}) {
  const W = Math.round(pageWidth), H = Math.round(pageHeight), m = side => whole(margin[side]);
  const down = value => Math.floor(value + 0.001);                 // glyph widths are single-precision sums
  const boxWidth = down(width), boxHeight = down(height);
  const left = slot === 'left' ? m('left') : slot === 'right' ? down(W - m('right') - width) : down(W / 2 - width / 2);
  const top = band === 'header' ? m('top') : down(H - m('bottom') - height);
  return {x:left + boxWidth / 2 - width / 2, bottom:top + boxHeight / 2 + height / 2};
}

export function installMarks(Engine, mupdf, tagOf) {
  const matrixText = matrix => matrix.map(fixed).join(' ');
  const text = object => object.isNull() ? '' : object.asString();

  const marks = {
    // ---- fonts --------------------------------------------------------------------------------
    // key names a font handed over by local-fonts.js ("local:MalgunGothic"); '' is the built-in Korean font.
    registerFont(key, bytes, postscript = '') {
      const face = extractFace(bytes, postscript);
      if (face.restricted) throw Error('이 글꼴은 제작사가 PDF에 넣는 것을 허용하지 않습니다: ' + face.full);
      this.faces ||= new Map();
      this.faces.get(key)?.font.destroy();
      this.faces.set(key, {key, font:new mupdf.Font(face.postscript || 'LucidFont', face.bytes), metrics:face.metrics});
      return {key, name:face.full};
    },
    dropFont(key) { this.faces?.get(key)?.font.destroy(); this.faces?.delete(key); },
    face(key) {
      if (key && this.faces?.has(key)) return this.faces.get(key);
      if (key) throw Error('선택한 글꼴이 준비되지 않았습니다. 글꼴을 다시 선택하세요.');
      return {key:'', font:this.font, metrics:this.fontMetrics || {top:801, descent:230}};
    },
    // Split text into runs; characters the chosen font lacks are drawn with the built-in Korean font.
    shape(value, size, key, used) {
      const main = this.face(key), spare = this.face(''), runs = [];
      let width = 0, box = 0;                                        // box: advances cut to 1/100 pt, as ezPDF sizes its text box
      for (const character of value) {
        let face = main, glyph = main.font.encodeCharacter(character);
        if (!glyph && character.trim() && face !== spare) { glyph = spare.font.encodeCharacter(character); if (glyph) face = spare; }
        if (!glyph && character.trim()) throw Error('선택한 글꼴에 없는 문자가 있습니다: ' + character);
        const advance = face.font.advanceGlyph(glyph) * size, code = glyph.toString(16).padStart(4, '0');
        let run = runs.at(-1);
        if (!run || run.key !== face.key) runs.push(run = {key:face.key, hex:'', x:width});
        run.hex += code; width += advance; box += Math.floor(advance * 100 + 0.01);
        if (!used.has(face.key)) used.set(face.key, new Map());
        if (!used.get(face.key).has(code)) used.get(face.key).set(code, character);
      }
      return {runs, width, box:box / 100, metrics:main.metrics};
    },
    // Put only the used glyphs into the document: the font is cut down in a scratch document and copied over.
    embedFonts(used, target = this.doc) {
      const references = {};
      for (const [key, codes] of used) {
        const scratch = new mupdf.PDFDocument(), {font} = this.face(key), glyphs = [...codes.keys()].sort();
        try {
          const reference = scratch.addFont(font);
          scratch.insertPage(-1, scratch.addPage([0, 0, 100, 100], 0, {Font:{F0:reference}}, `BT /F0 1 Tf <${glyphs.join('')}> Tj ET`));
          scratch.subsetFonts();
          // Widths and the text map for the used glyphs only; the map keeps the typed characters, so search finds them.
          const widths = scratch.newArray();
          for (const code of glyphs) { widths.push(parseInt(code, 16)); widths.push([fixed(font.advanceGlyph(parseInt(code, 16)) * 1000)]); }
          reference.get('DescendantFonts', 0).put('W', widths);
          reference.put('ToUnicode', scratch.addStream(unicodeMap(codes), {}));
          references[key] = target.graftObject(reference);
        } finally { scratch.destroy(); }
      }
      return references;
    },
    fontResources(runs, references) {
      const names = {};
      for (const {key} of runs) names[key] ??= 'F' + Object.keys(names).length;
      return {names, resources:Object.fromEntries(Object.entries(names).map(([key, name]) => [name, references[key]]))};
    },
    showRuns(runs, names, size, x, y) {
      return runs.map(run => `BT /${names[run.key]} ${fixed(size)} Tf 1 0 0 1 ${fixed(x + run.x)} ${fixed(y)} Tm <${run.hex}> Tj ET\n`).join('');
    },
    // Fonts the open document uses, for the font list.
    fontList() {
      const fonts = new Map();
      const visit = (resources, depth) => {
        if (depth > 4 || resources.isNull()) return;
        const list = resources.get('Font');
        if (list.isDictionary()) list.forEach(font => {
          const base = text2(font.get('BaseFont')), child = font.get('DescendantFonts');
          const descriptor = child.isArray() ? child.get(0).get('FontDescriptor') : font.get('FontDescriptor');
          const embedded = !descriptor.isNull() && ['FontFile', 'FontFile2', 'FontFile3'].some(key => !descriptor.get(key).isNull());
          const name = base.replace(/^[A-Z]{6}\+/, '');
          const type = child.isArray() ? text2(child.get(0).get('Subtype')) : text2(font.get('Subtype'));
          if (name) fonts.set(name + type, {name, type, embedded:embedded || !!fonts.get(name + type)?.embedded, subset:base !== name});
        });
        const objects = resources.get('XObject');
        if (objects.isDictionary()) objects.forEach(object => { if (object.isStream() && !object.get('Resources').isNull()) visit(object.get('Resources'), depth + 1); });
      };
      const text2 = object => object.isName() ? object.asName() : object.isString() ? object.asString() : '';
      for (let index = 0; index < this.doc.countPages(); index++) visit(this.doc.findPage(index).getInheritable('Resources'), 0);
      return [...fonts.values()].sort((a, b) => a.name.localeCompare(b.name));
    },

    // ---- page content -------------------------------------------------------------------------
    // Drop marked blocks written by this app (own streams) or by ezPDF (inside the page's stream).
    // wanted(piece, stream) decides per block; returns how many were removed.
    dropMarks(pageObject, tag, ours, wanted) {
      const kept = this.contentStreams(pageObject);
      let removed = 0;
      const next = [];
      for (const stream of kept) {
        if (ours(stream)) { removed++; continue; }
        if (!stream.get('LucidMark').isNull() || !stream.isStream()) { next.push(stream); continue; }
        const source = latin(stream.readStream().asUint8Array());
        if (!source.includes('/' + tag)) { next.push(stream); continue; }
        const resources = pageObject.getInheritable('Resources'), objects = resources.isNull() ? resources : resources.get('XObject');
        let changed = false;
        const content = source.replace(new RegExp(`/${tag}\\s+BMC\\s*q\\s[^\\n\\r()<>]*?/([^\\s/]+)\\s+Do\\s+Q\\s*EMC\\s*`, 'g'), (block, name) => {
          const form = objects.isNull() ? null : objects.get(name);
          if (!form || form.isNull() || form.get('PieceInfo').isNull() || !wanted(form.get('PieceInfo'))) return block;
          changed = true; removed++;
          return '';
        });
        next.push(changed ? this.doc.addStream(binary(content), {}) : stream);
      }
      if (removed) this.putContents(pageObject, next);
      return removed;
    },
    eachForm(pageObject, visit) {
      const resources = pageObject.getInheritable('Resources');
      if (resources.isNull()) return;
      const objects = resources.get('XObject');
      if (objects.isDictionary()) objects.forEach(form => { if (form.isStream()) visit(form); });
    },
    putContents(pageObject, streams) {
      const list = this.doc.newArray();
      streams.forEach(stream => list.push(stream));
      pageObject.put('Contents', list);
    },
    // Append one marked block. The page's own content is enclosed in q/Q once, so it cannot shift what follows.
    appendMark(pageObject, tag, form, matrix, keys) {
      const streams = this.contentStreams(pageObject);
      if (streams.length && !streams.some(stream => text(stream.get('LucidMark')) === 'open')) {
        streams.unshift(this.doc.addStream('q\n', {LucidMark:'(open)'}));
        streams.push(this.doc.addStream('\nQ\n', {LucidMark:'(close)'}));
      }
      const {entries} = this.pageResources(pageObject, 'XObject');
      let number = 1;
      while (!entries.get('LucidFm' + number).isNull()) number++;
      entries.put('LucidFm' + number, form);
      streams.push(this.doc.addStream(`/${tag} BMC\nq ${matrixText(matrix)} cm /LucidFm${number} Do Q\nEMC\n`, keys));
      this.putContents(pageObject, streams);
    },
    // Page space (origin top-left, y down) to PDF user space for this page's rotation and crop.
    pageFrame(page) {
      const bounds = page.getBounds();
      return {width:bounds[2] - bounds[0], height:bounds[3] - bounds[1], inverse:mupdf.Matrix.invert(page.getTransform())};
    },
    keepSettings(name, value) {
      const root = this.doc.getTrailer().get('Root');
      if (value === null) root.delete(name); else root.put(name, this.doc.newString(JSON.stringify(value)));
    },
    readSettings(name) {
      try { return JSON.parse(this.doc.getTrailer().get('Root').get(name).asString()); } catch { return null; }
    },

    // ---- header and footer --------------------------------------------------------------------
    bandSettings(band) {
      const saved = this.readSettings('LucidBands')?.[band] || {};
      const present = new Set();
      for (let index = 0; index < Math.min(60, this.doc.countPages()); index++) {
        const pageObject = this.doc.findPage(index);
        this.eachForm(pageObject, form => {
          const code = text(form.get('PieceInfo', 'ezPDFReader_HeaderFooter', 'Private', 'HeaderFooterPieceInfo'));
          for (const slot of SLOTS) if (code === slotCode(band, slot)) present.add(slot);
        });
      }
      return {slots:saved, present:[...present]};
    },
    // slots: {left|center|right: {text, font, fontName, size, start, scope, from, to, margin} | null}
    // A slot with settings replaces that position on every page; null removes it; an absent slot is left alone.
    setBand({band, slots}) {
      if (!BAND_TAG[band]) throw Error('머리말 또는 꼬리말을 지정하세요.');
      return this.operation(band === 'header' ? '머리말' : '꼬리말', () => {
        const total = this.doc.countPages(), file = this.name.replace(/\.pdf$/i, '');
        const changed = this.drawBand(band, slots, index => ({logical:index, total, file}));
        const saved = this.readSettings('LucidBands') || {};
        saved[band] = {...saved[band]};
        for (const slot of SLOTS) if (slot in slots) { if (slots[slot]) saved[band][slot] = slots[slot]; else delete saved[band][slot]; }
        this.keepSettings('LucidBands', saved);
        return {...this.info(), changed};
      }, 'edit');
    },
    drawBand(band, slots, context) {
      const used = new Map(), plan = [], pages = this.doc.countPages(), touched = new Set();
      const asked = SLOTS.filter(slot => slot in slots);
      for (const slot of asked) if (slots[slot]) rangePages(slots[slot], context(0).total);     // complain before changing anything
      for (let index = 0; index < pages; index++) {
        const {logical, total, file} = context(index), page = this.page(index);
        try {
          const pageObject = page.getObject();
          for (const slot of asked) {
            const code = slotCode(band, slot);
            if (this.dropMarks(pageObject, BAND_TAG[band], stream => text(stream.get('LucidMark')) === code,
              piece => text(piece.get('ezPDFReader_HeaderFooter', 'Private', 'HeaderFooterPieceInfo')) === code)) touched.add(index);
            for (;;) {                                               // annotation-based bands from version 1.2.0
              const old = page.getAnnotations().find(annotation => { const tag = tagOf(annotation); return tag?.kind === 'running' && tag.band === band && tag.slot === slot; });
              if (!old) break;
              page.deleteAnnotation(old); touched.add(index);
            }
            const wanted = slots[slot];
            if (!wanted) continue;
            const range = rangePages(wanted, total);
            if (!range.has(logical)) continue;
            const value = fillText(wanted.text, {index:logical, first:range.first, total, start:wanted.start, file});
            if (!value.trim()) continue;
            const size = clamp(whole(wanted.size, 12), 1, 1000);
            plan.push({index, slot, code, size, shaped:this.shape(value, size, wanted.font || '', used), margin:wanted.margin});
          }
          page.update();
        } finally { page.destroy(); }
      }
      const references = this.embedFonts(used), forms = new Map();   // equal text on many pages shares one form
      for (const {index, slot, code, size, shaped, margin} of plan) {
        const page = this.page(index);
        try {
          const {runs, box:width, metrics} = shaped, height = size * (metrics.top + metrics.descent) / 1000;
          const frame = this.pageFrame(page), {names, resources} = this.fontResources(runs, references);
          const at = placeText({band, slot, width, height, pageWidth:frame.width, pageHeight:frame.height, margin});
          const same = JSON.stringify([slot, size, runs]);
          if (!forms.has(same)) forms.set(same, this.doc.addStream(`q\n0 0 0 rg\n${this.showRuns(runs, names, size, 0, size * metrics.descent / 1000)}Q\n`, {
            Type:'XObject', Subtype:'Form', BBox:[0, 0, fixed(shaped.width), fixed(height)], Resources:{Font:resources},
            PieceInfo:{ezPDFReader_HeaderFooter:{LastModified:`(${pdfDate()})`, Private:{MC:BAND_TAG[band], HeaderFooterPieceInfo:`(${code})`}}}
          }));
          this.appendMark(page.getObject(), BAND_TAG[band], forms.get(same), mupdf.Matrix.concat([1, 0, 0, -1, at.x, at.bottom], frame.inverse), {LucidMark:`(${code})`});
          page.update(); touched.add(index);
        } finally { page.destroy(); }
      }
      return touched.size;
    },

    // ---- watermark ----------------------------------------------------------------------------
    // Settings: {id, type:'text'|'image', text, font, fontName, size, align, color, page, zoom, rotate, opacity, vertical,
    //            horizontal, moveX, moveY, scope, from, to, view, print}
    watermarkList() {
      const list = [...(this.readSettings('LucidWatermarks') || [])], known = new Set(list.map(item => item.id));
      for (let index = 0; index < this.doc.countPages(); index++) {
        const pageObject = this.doc.findPage(index);
        this.eachForm(pageObject, form => {
          const settings = foreignWatermark(text(form.get('PieceInfo', 'ezPDFReader_Watermark', 'Private', 'WatermarkSettings')));
          if (settings && !known.has(settings.id)) { known.add(settings.id); list.push(settings); }
        });
        if (!known.has('') && this.contentStreams(pageObject).some(stream => !stream.get('LucidWatermark').isNull())) { known.add(''); list.push({id:'', type:'text', text:'워터마크 (이전 버전)', legacy:true}); }
      }
      return list;
    },
    setWatermark(settings, bytes) {
      return this.operation('워터마크', () => {
        const id = settings.id || crypto.randomUUID().replaceAll('-', '').toUpperCase();
        const wanted = {...settings, id}, total = this.doc.countPages();
        const pictures = this.watermarkPictures();
        let picture = null;
        if (wanted.type === 'image') {
          if (bytes) pictures.put('W' + id, this.pictureForm(bytes, whole(wanted.page, 1)));
          picture = pictures.get('W' + id);
          if (picture.isNull()) throw Error('워터마크로 쓸 그림이나 PDF 파일을 선택하세요.');
        }
        this.dropWatermark(id);
        const changed = this.drawWatermark(wanted, picture, index => ({logical:index, total}));
        if (!changed) throw Error('지정한 범위에 해당하는 페이지가 없습니다.');
        const list = (this.readSettings('LucidWatermarks') || []).filter(item => item.id !== id);
        this.keepSettings('LucidWatermarks', [...list, wanted]);
        return {...this.info(), changed, id};
      }, 'edit');
    },
    removeWatermarks(ids) {
      return this.operation('워터마크 삭제', () => {
        const targets = Array.isArray(ids) ? ids : this.watermarkList().map(item => item.id), touched = new Set();
        for (const id of targets) this.dropWatermark(id).forEach(index => touched.add(index));
        const left = (this.readSettings('LucidWatermarks') || []).filter(item => !targets.includes(item.id));
        this.keepSettings('LucidWatermarks', left.length ? left : null);
        const pictures = this.watermarkPictures();
        targets.forEach(id => pictures.delete('W' + id));
        return {...this.info(), changed:touched.size};
      }, 'edit');
    },
    watermarkPictures() {
      const root = this.doc.getTrailer().get('Root');
      if (root.get('LucidPictures').isNull()) root.put('LucidPictures', this.doc.newDictionary());
      return root.get('LucidPictures');
    },
    dropWatermark(id) {
      const touched = [];
      for (let index = 0; index < this.doc.countPages(); index++) {
        const pageObject = this.doc.findPage(index);
        if (this.dropMarks(pageObject, WATERMARK_TAG,
          stream => id ? text(stream.get('LucidMark')) === 'W' + id : !stream.get('LucidWatermark').isNull(),
          piece => !!id && foreignWatermark(text(piece.get('ezPDFReader_Watermark', 'Private', 'WatermarkSettings')))?.id === id)) touched.push(index);
      }
      return touched;
    },
    // A picture or one page of a PDF as a form object whose bounding box starts at 0,0.
    pictureForm(bytes, pageNumber) {
      if (latin(bytes.subarray(0, 1024)).includes('%PDF-')) {
        const source = new mupdf.PDFDocument(bytes);
        try {
          if (source.needsPassword()) throw Error('암호가 있는 PDF는 워터마크로 쓸 수 없습니다.');
          if (pageNumber < 1 || pageNumber > source.countPages()) throw Error(`워터마크 파일의 페이지는 1–${source.countPages()}입니다.`);
          const page = source.loadPage(pageNumber - 1);
          try {
            const pageObject = page.getObject(), bounds = page.getBounds();
            const flip = mupdf.Matrix.concat(page.getTransform(), [1, 0, 0, -1, -bounds[0], bounds[3]]);
            const parts = this.contentStreams(pageObject).map(stream => latin(stream.readStream().asUint8Array()));
            const resources = pageObject.getInheritable('Resources');
            const inner = this.doc.addStream(binary(parts.join('\n')), {Type:'XObject', Subtype:'Form', BBox:this.userBox(pageObject),
              Resources:resources.isNull() ? {} : this.doc.graftObject(resources)});
            return this.doc.addStream(`q ${matrixText(flip)} cm /Fm0 Do Q\n`, {Type:'XObject', Subtype:'Form', BBox:[0, 0, fixed(bounds[2] - bounds[0]), fixed(bounds[3] - bounds[1])], Resources:{XObject:{Fm0:inner}}});
          } finally { page.destroy(); }
        } finally { source.destroy(); }
      }
      const image = new mupdf.Image(bytes);
      try {
        const width = fixed(image.getWidth() * 0.75), height = fixed(image.getHeight() * 0.75);      // 96 dpi pixels to points
        return this.doc.addStream(`q ${width} 0 0 ${height} 0 0 cm /Im0 Do Q\n`, {Type:'XObject', Subtype:'Form', BBox:[0, 0, width, height], Resources:{XObject:{Im0:this.doc.addImage(image)}}});
      } finally { image.destroy(); }
    },
    userBox(pageObject) {
      const crop = pageObject.getInheritable('CropBox'), box = crop.isArray() ? crop : pageObject.getInheritable('MediaBox');
      return Array.from({length:4}, (_, i) => box.get(i).asNumber());
    },
    // One optional-content group per on-screen/print combination; viewers use it to show or hide the mark.
    visibilityGroup(view, print) {
      const root = this.doc.getTrailer().get('Root'), key = `v${+view}p${+print}`;
      let properties = root.get('OCProperties');
      if (properties.isNull()) { root.put('OCProperties', {OCGs:[], D:{ON:[]}}); properties = root.get('OCProperties'); }
      if (properties.get('OCGs').isNull()) properties.put('OCGs', []);
      const groups = properties.get('OCGs');
      for (let i = 0; i < groups.length; i++) if (text(groups.get(i).get('LucidGroup')) === key) return groups.get(i);
      const group = this.spareGroups?.[key] || this.newGroup(view, print);
      this.listGroup(properties, group, view);
      return group;
    },
    newGroup(view, print) {
      const state = on => on ? 'ON' : 'OFF';
      return this.doc.addObject({Type:'OCG', Name:'(Watermark)', LucidGroup:`(v${+view}p${+print})`, Usage:{View:{ViewState:state(view)}, Print:{PrintState:state(print)}, Export:{ExportState:state(view)}}});
    },
    listGroup(properties, group, view) {
      properties.get('OCGs').push(group);
      if (properties.get('D').isNull()) properties.put('D', {});
      const defaults = properties.get('D'), list = view ? 'ON' : 'OFF';
      if (defaults.get(list).isNull()) defaults.put(list, []);
      defaults.get(list).push(group);
      if (defaults.get('AS').isNull()) defaults.put('AS', []);
      for (const event of ['View', 'Print', 'Export']) defaults.get('AS').push({Event:event, Category:[event], OCGs:[group]});
    },
    // MuPDF reads a document's layers once, before the first page is drawn. The groups a watermark may need are made known
    // at that moment and taken off the list again; one that ends up unused is dropped when the file is saved.
    prepareLayers() {
      const root = this.doc.getTrailer().get('Root'), original = root.get('OCProperties'), scratch = this.doc.newDictionary();
      const copy = object => { const next = object.isArray() ? this.doc.newArray() : this.doc.newDictionary(); object.forEach((value, key) => { if (object.isArray()) next.push(value); else next.put(key, value); }); return next; };
      if (original.isDictionary()) {
        original.forEach((value, key) => scratch.put(key, value));
        if (scratch.get('OCGs').isArray()) scratch.put('OCGs', copy(scratch.get('OCGs')));
        if (scratch.get('D').isDictionary()) { scratch.put('D', copy(scratch.get('D'))); for (const key of ['ON', 'OFF', 'AS']) if (scratch.get('D').get(key).isArray()) scratch.get('D').put(key, copy(scratch.get('D').get(key))); }
      }
      if (!scratch.get('OCGs').isArray()) scratch.put('OCGs', []);
      const known = new Set();
      scratch.get('OCGs').forEach(group => known.add(text(group.get('LucidGroup'))));
      this.spareGroups = {};
      for (const [view, print] of [[true, true], [true, false], [false, true]]) {
        const key = `v${+view}p${+print}`;
        if (!known.has(key)) this.listGroup(scratch, this.spareGroups[key] = this.newGroup(view, print), view);
      }
      root.put('OCProperties', scratch);
      this.doc.countLayers();
      if (original.isNull()) root.delete('OCProperties'); else root.put('OCProperties', original);
    },
    drawWatermark(settings, picture, context) {
      const used = new Map(), {view = true, print = true} = settings, isText = settings.type !== 'image';
      if (!view && !print) throw Error('‘문서 배경에 삽입’과 ‘출력물에 삽입’ 중 하나 이상을 선택하세요.');
      const range = rangePages(settings, context(0).total), alpha = fixed(clamp(Number(settings.opacity ?? 50), 0, 100) / 100);
      let width, height, inner, scale = 1;
      if (isText) {
        const value = String(settings.text || '').replace(/\r\n?/g, '\n').slice(0, 2000);
        if (!value.trim()) throw Error('워터마크 문구를 입력하세요.');
        const size = clamp(whole(settings.size, 12), 1, 1000), lines = value.split('\n').map(line => this.shape(line, size, settings.font || '', used));
        const {top, descent} = this.face(settings.font || '').metrics, line = size * (top + descent) / 1000, pitch = line * 1.2;
        width = Math.max(...lines.map(item => item.width)); height = line + pitch * (lines.length - 1);
        const references = this.embedFonts(used), {names, resources} = this.fontResources(lines.flatMap(item => item.runs), references);
        const tint = (/^#[0-9a-f]{6}$/i.test(settings.color || '') ? settings.color : '#000000').slice(1).match(/../g).map(part => fixed(parseInt(part, 16) / 255)).join(' ');
        const content = lines.map((item, at) => this.showRuns(item.runs, names, size,
          settings.align === 'left' ? 0 : settings.align === 'right' ? width - item.width : (width - item.width) / 2,
          size * descent / 1000 + pitch * (lines.length - 1 - at))).join('');
        inner = this.doc.addStream(`q\n${tint} rg\n${content}Q\n`, {Type:'XObject', Subtype:'Form', Group:{S:'Transparency'}, BBox:[0, 0, fixed(width), fixed(height)], Resources:{Font:resources}});
      } else {
        const box = picture.get('BBox');
        width = box.get(2).asNumber(); height = box.get(3).asNumber(); inner = picture;
        scale = clamp(Number(settings.zoom) || 100, 1, 1000) / 100;
      }
      const form = this.doc.addStream('/R0 gs\n/Fm0 Do\n', {
        Type:'XObject', Subtype:'Form', BBox:[0, 0, fixed(width), fixed(height)], OC:this.visibilityGroup(view, print),
        Resources:{ExtGState:{R0:{Type:'ExtGState', CA:alpha, ca:alpha, AIS:false, BM:isText ? 'Multiply' : 'Normal'}}, XObject:{Fm0:inner}}
      });
      const turn = (Number(settings.rotate) || 0) * Math.PI / 180, cos = Math.cos(turn), sin = Math.sin(turn);
      const w = width * scale, h = height * scale, spanX = Math.abs(w * cos) + Math.abs(h * sin), spanY = Math.abs(w * sin) + Math.abs(h * cos);
      const moveX = Number(settings.moveX) || 0, moveY = Number(settings.moveY) || 0;
      let changed = 0;
      for (let index = 0; index < this.doc.countPages(); index++) {
        if (!range.has(context(index).logical)) continue;
        const page = this.page(index);
        try {
          const frame = this.pageFrame(page);
          // Offsets go inwards from an edge; from the centre they go right and up.
          const x = settings.horizontal === 'left' ? moveX + spanX / 2 : settings.horizontal === 'right' ? frame.width - moveX - spanX / 2 : frame.width / 2 + moveX;
          const y = settings.vertical === 'top' ? moveY + spanY / 2 : settings.vertical === 'bottom' ? frame.height - moveY - spanY / 2 : frame.height / 2 - moveY;
          const place = [scale * cos, -scale * sin, -scale * sin, -scale * cos, x - (w * cos - h * sin) / 2, y + (w * sin + h * cos) / 2];
          this.appendMark(page.getObject(), WATERMARK_TAG, form, mupdf.Matrix.concat(place, frame.inverse), {LucidMark:`(W${settings.id || 'preview'})`});
          page.update(); changed++;
        } finally { page.destroy(); }
      }
      return changed;
    },

    // ---- previews -----------------------------------------------------------------------------
    // Draw onto a scratch copy of one page, so the open document and its undo history stay untouched.
    preview(index, scale, draw) {
      const original = this.doc, live = this.page(index), scratch = new mupdf.PDFDocument();
      try {
        scratch.graftPage(-1, original, index);
        this.doc = scratch;
        draw();
        const page = scratch.loadPage(0);
        try {
          const bounds = page.getBounds(), factor = Math.min(scale, Math.sqrt(6000000 / ((bounds[2] - bounds[0]) * (bounds[3] - bounds[1]))));
          const matrix = [factor, 0, 0, factor, 0, 0], pixmap = page.toPixmap(matrix, mupdf.ColorSpace.DeviceRGB, true, true);
          try {
            const device = new mupdf.DrawDevice(mupdf.Matrix.identity, pixmap);
            live.runPageAnnots(device, matrix); live.runPageWidgets(device, matrix); device.close(); device.destroy();
            return {pixels:new Uint8ClampedArray(pixmap.getPixels()), width:pixmap.getWidth(), height:pixmap.getHeight(), pageWidth:bounds[2] - bounds[0], pageHeight:bounds[3] - bounds[1]};
          } finally { pixmap.destroy(); }
        } finally { page.destroy(); }
      } finally { this.doc = original; live.destroy(); scratch.destroy(); }
    },
    previewBand({band, slots, index, scale = 1}) {
      const total = this.doc.countPages(), file = this.name.replace(/\.pdf$/i, '');
      // While the range is still being filled in, that position is simply not drawn.
      const ready = Object.fromEntries(Object.entries(slots).filter(([, slot]) => { if (!slot) return true; try { rangePages(slot, total); return true; } catch { return false; } }));
      return this.preview(index, scale, () => this.drawBand(band, ready, () => ({logical:index, total, file})));
    },
    previewWatermark({settings, bytes, index, scale = 1}) {
      const total = this.doc.countPages(), source = this.doc;
      return this.preview(index, scale, () => {
        if (settings.id) this.dropWatermark(settings.id);
        const empty = settings.type === 'image' ? !bytes && !settings.id : !String(settings.text || '').trim();
        if (empty) return;
        let picture = null;
        if (settings.type === 'image') {
          const saved = source.getTrailer().get('Root', 'LucidPictures', 'W' + settings.id);
          if (!bytes && saved.isNull()) return;
          picture = bytes ? this.pictureForm(bytes, whole(settings.page, 1)) : this.doc.graftObject(saved);
        }
        try { rangePages(settings, total); } catch { return; }
        this.drawWatermark(settings, picture, () => ({logical:index, total}));
      });
    }
  };
  Object.assign(Engine.prototype, marks);
}

function unicodeMap(codes) {
  const rows = [...codes].map(([code, character]) => `<${code}> <${[...Array(character.length).keys()].map(i => character.charCodeAt(i).toString(16).padStart(4, '0')).join('')}>`), parts = [];
  for (let at = 0; at < rows.length; at += 100) parts.push(`${Math.min(100, rows.length - at)} beginbfchar\n${rows.slice(at, at + 100).join('\n')}\nendbfchar`);
  return `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo <</Registry (Adobe) /Ordering (UCS) /Supplement 0>> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <ffff>\nendcodespacerange\n${parts.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n`;
}

function pdfDate(date = new Date()) { return 'D:' + date.toISOString().replace(/[-:T]/g, '').slice(0, 14) + 'Z'; }

// Settings block of a watermark that ezPDF wrote.
function foreignWatermark(xml) {
  if (!xml || !xml.includes('<Watermark')) return null;
  const read = name => new RegExp(`\\s${name}="([^"]*)"`).exec(xml)?.[1] || '', number = (name, fallback = 0) => { const value = read(name); return value === '' ? fallback : Number(value); };
  const decode = value => value.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code)).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const color = read('ColorText').split(',').map(Number), view = number('ViewType', 3);
  return {id:read('Guid'), foreign:true, type:read('Type') === '1' ? 'image' : 'text', text:decode(/<Text>([\s\S]*?)<\/Text>/.exec(xml)?.[1] || '').replace(/\r\n|\r/g, '\n').replace(/\n+/g, '\n'), fontName:read('Font'), font:'',
    size:number('FontSize', 12), align:['left', 'center', 'right'][number('TextAlign', 1)] || 'center', color:'#' + [0, 1, 2].map(i => (color[i] || 0).toString(16).padStart(2, '0')).join(''),
    page:number('Page', 1), zoom:number('Zoom', 100), rotate:number('Rotate'), opacity:number('Alpha', 50), vertical:['top', 'middle', 'bottom'][number('VPos', 1)] || 'middle',
    horizontal:['left', 'center', 'right'][number('HPos', 1)] || 'center', moveX:number('PosX'), moveY:number('PosY'), scope:['all', 'part', 'odd', 'even'][number('ScopeType')] || 'all',
    from:number('ScopeStartPage', 1), to:number('ScopeEndPage', 1), view:!!(view & 1), print:!!(view & 2)};
}
