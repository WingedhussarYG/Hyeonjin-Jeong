// Page-level PDF tools for Lucid Writer: organise, extract, split, insert,
// bookmarks, page images, flattening, find-and-redact, attachments and a comment list.
// They are added to PDFEngine so the worker can call them like the built-in operations.

export const pageToolMethods = ['arrange', 'extractPages', 'splitEvery', 'insertPages',
  'outline', 'addBookmark', 'removeBookmark', 'pageImage', 'imagePages', 'clearInfo', 'redactText',
  'attachments', 'attachmentBytes', 'comments'];

const A4 = [595.28, 841.89];
const fixed = value => Number(Number(value).toFixed(4));

export function installPageTools(Engine, mupdf, tagOf) {
  const tools = {
    // ---- helpers ------------------------------------------------------------------------------
    pageNumbers(list, allowEmpty = false) {
      const total = this.doc.countPages();
      if (!Array.isArray(list) || (!list.length && !allowEmpty)) throw Error('페이지를 한 장 이상 지정하세요.');
      for (const index of list) if (!Number.isInteger(index) || index < 0 || index >= total) throw Error('잘못된 페이지 번호가 있습니다.');
      return list;
    },
    // Give the page its own resource dictionary (copying inherited entries) and return a named sub-dictionary.
    pageResources(pageObject, group) {
      const resources = this.doc.newDictionary();
      const inherited = pageObject.getInheritable('Resources');
      if (!inherited.isNull()) inherited.forEach((value, key) => resources.put(key, value));
      const entries = this.doc.newDictionary();
      const existing = resources.get(group);
      if (!existing.isNull()) existing.forEach((value, key) => entries.put(key, value));
      resources.put(group, entries);
      pageObject.put('Resources', resources);
      return {resources, entries};
    },
    contentStreams(pageObject) {
      const list = [];
      const existing = pageObject.get('Contents');
      if (existing.isArray()) existing.forEach(value => list.push(value));
      else if (!existing.isNull()) list.push(existing);
      return list;
    },

    // ---- organise -----------------------------------------------------------------------------
    // order: the pages to keep, in their new sequence. turns: {pageIndex: degrees} applied before reordering.
    arrange({order, turns = {}}) {
      return this.operation('페이지 정리', () => {
        this.pageNumbers(order);
        if (new Set(order).size !== order.length) throw Error('같은 페이지를 두 번 넣을 수 없습니다. 복제는 ‘페이지 넣기’를 사용하세요.');
        for (const [key, degrees] of Object.entries(turns)) {
          const index = Number(key), quarter = ((Math.round(degrees / 90) % 4) + 4) % 4;
          if (!Number.isInteger(index) || index < 0 || index >= this.doc.countPages() || !quarter) continue;
          const pageObject = this.doc.findPage(index);
          pageObject.put('Rotate', (pageObject.getInheritable('Rotate').asNumber() + quarter * 90) % 360);
        }
        this.doc.rearrangePages(order);
        return this.info();
      }, 'assemble');
    },
    extractPages(pages) {
      if (!this.doc.hasPermission('assemble') && !this.doc.hasPermission('copy')) throw Error('이 문서는 페이지 추출을 허용하지 않습니다.');
      this.pageNumbers(pages);
      const output = new mupdf.PDFDocument();
      try {
        const map = output.newGraftMap();
        for (const index of pages) map.graftPage(-1, this.doc, index);
        map.destroy();
        return this.compact(output);
      } finally { output.destroy(); }
    },
    splitEvery(count) {
      const size = Math.floor(Number(count)), total = this.doc.countPages();
      if (!(size >= 1) || size >= total) throw Error('나눌 쪽수는 1 이상, 전체 쪽수 미만이어야 합니다.');
      if (Math.ceil(total / size) > 300) throw Error('한 번에 300개 파일까지만 나눌 수 있습니다.');
      const stem = this.name.replace(/\.pdf$/i, ''), parts = [];
      for (let start = 0; start < total; start += size) {
        const end = Math.min(total, start + size);
        const pages = Array.from({length:end - start}, (_, offset) => start + offset);
        parts.push({name:`${stem}_${String(start + 1).padStart(3, '0')}-${String(end).padStart(3, '0')}.pdf`, bytes:this.extractPages(pages)});
      }
      return parts;
    },
    // Insert pages of another PDF before position `at` (0 = front, pageCount = end). pages: source indexes, default all.
    insertPages(bytes, password = '', {at, pages} = {}) {
      return this.operation('페이지 넣기', () => {
        const source = new mupdf.PDFDocument(bytes);
        try {
          if (source.needsPassword() && !source.authenticatePassword(password)) throw Error('PASSWORD_REQUIRED');
          if (!source.hasPermission('assemble')) throw Error('가져올 문서가 페이지 조립을 허용하지 않습니다.');
          const total = this.doc.countPages(), position = Number.isInteger(at) ? Math.max(0, Math.min(total, at)) : total;
          const wanted = pages?.length ? pages : Array.from({length:source.countPages()}, (_, index) => index);
          for (const index of wanted) if (!Number.isInteger(index) || index < 0 || index >= source.countPages()) throw Error('가져올 문서에 없는 페이지 번호입니다.');
          const map = this.doc.newGraftMap();
          wanted.forEach((index, offset) => map.graftPage(position === total ? -1 : position + offset, source, index));
          map.destroy();
          return {...this.info(), inserted:wanted.length};
        } finally { source.destroy(); }
      }, 'assemble');
    },

    // ---- bookmarks ----------------------------------------------------------------------------
    outline() {
      const simplify = items => (items || []).map(item => {
        let page = Number.isInteger(item.page) ? item.page : null;
        if (page === null && item.uri) { try { const target = this.doc.resolveLink(item.uri); if (Number.isInteger(target)) page = target; } catch {} }
        return {title:String(item.title || ''), page, children:simplify(item.down)};
      });
      return simplify(this.doc.loadOutline());
    },
    addBookmark({title, page}) {
      return this.operation('책갈피 추가', () => {
        const label = String(title || '').trim().slice(0, 200);
        if (!label) throw Error('책갈피 이름을 입력하세요.');
        this.pageNumbers([page]);
        const iterator = this.doc.outlineIterator();
        let position = iterator.item() ? 0 : 1;
        while (position === 0) position = iterator.next();          // move past the last top-level entry
        iterator.insert({title:label, uri:this.doc.formatLinkURI({type:'XYZ', page, x:0, y:0, zoom:0}), open:false});
        return this.info();
      }, 'edit');
    },
    removeBookmark(index) {
      return this.operation('책갈피 삭제', () => {
        const iterator = this.doc.outlineIterator();
        if (!iterator.item()) throw Error('책갈피가 없습니다.');
        for (let step = 0; step < index; step++) if (iterator.next() !== 0) throw Error('책갈피를 찾지 못했습니다.');
        iterator.delete();
        return this.info();
      }, 'edit');
    },

    // ---- images -------------------------------------------------------------------------------
    pageImage(index, scale = 2, format = 'png') {
      const page = this.page(index);
      try {
        const bounds = page.getBounds(), area = (bounds[2] - bounds[0]) * (bounds[3] - bounds[1]);
        const factor = Math.min(Math.max(0.25, Number(scale) || 2), Math.sqrt(36000000 / area));
        const pixmap = page.toPixmap([factor, 0, 0, factor, 0, 0], mupdf.ColorSpace.DeviceRGB, false, true);
        try { return new Uint8Array(format === 'jpeg' ? pixmap.asJPEG(88) : pixmap.asPNG()); } finally { pixmap.destroy(); }
      } finally { page.destroy(); }
    },
    // Append one page per image (PNG or JPEG bytes); large images are scaled down to fit an A4 sheet.
    imagePages(images) {
      return this.operation('이미지 페이지 추가', () => {
        if (!Array.isArray(images) || !images.length || images.length > 200) throw Error('이미지를 1–200개 선택하세요.');
        for (const bytes of images) {
          const image = new mupdf.Image(bytes);
          try {
            let width = image.getWidth() * 0.75, height = image.getHeight() * 0.75;   // 96 dpi pixels to points
            const fit = Math.min(1, A4[0] / width, A4[1] / height);
            width *= fit; height *= fit;
            const reference = this.doc.addImage(image);
            const pageObject = this.doc.addPage([0, 0, fixed(width), fixed(height)], 0, {XObject:{Im0:reference}}, `q ${fixed(width)} 0 0 ${fixed(height)} 0 0 cm /Im0 Do Q\n`);
            this.doc.insertPage(-1, pageObject);
          } finally { image.destroy(); }
        }
        return this.info();
      }, 'assemble');
    },

    // ---- clean-up -----------------------------------------------------------------------------
    clearInfo() {
      return this.operation('문서 정보 지우기', () => {
        for (const key of ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer']) this.doc.setMetaData('info:' + key, '');
        const root = this.doc.getTrailer().get('Root');
        if (!root.get('Metadata').isNull()) root.delete('Metadata');
        return this.info();
      }, 'edit');
    },
    // Permanently remove every occurrence of a phrase (text and the pixels behind it are cleared).
    redactText(query) {
      const phrase = String(query || '');
      if (phrase.trim().length < 2) throw Error('지울 문구를 두 글자 이상 입력하세요.');
      if (!this.doc.hasPermission('copy')) throw Error('이 문서는 텍스트 검색을 허용하지 않습니다.');
      return this.operation('찾아 지우기', () => {
        let hits = 0;
        for (let index = 0; index < this.doc.countPages(); index++) {
          const page = this.page(index);
          try {
            const found = page.search(phrase);
            if (!found.length) continue;
            for (const quads of found) for (const quad of quads) {
              const xs = [quad[0], quad[2], quad[4], quad[6]], ys = [quad[1], quad[3], quad[5], quad[7]];
              const mark = page.createAnnotation('Redact');
              mark.setRect([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
              mark.update();
            }
            hits += found.length;
            page.applyRedactions(true, 2, 2, 0);
          } finally { page.destroy(); }
        }
        if (!hits) throw Error('문서에서 해당 문구를 찾지 못했습니다.');
        return {...this.info(), hits};
      }, 'edit');
    },

    // ---- attachments and comments -------------------------------------------------------------
    attachments() {
      const describe = (reference, name) => {
        let details = {};
        try { details = this.doc.getFilespecParams(reference) || {}; } catch {}
        // The size is read here: the engine binding returns a wrong number for it.
        const size = reference.get('EF')?.isDictionary() ? reference.get('EF', 'F', 'Params', 'Size') : null;
        return {file:details.filename || name, type:details.mimetype || '', size:size?.isNumber() ? size.asNumber() : 0};
      };
      const list = Object.entries(this.doc.getEmbeddedFiles() || {}).map(([name, reference]) => ({name, ...describe(reference, name)}));
      for (let index = 0; index < this.doc.countPages(); index++) {   // files pinned to a page
        const page = this.page(index);
        try { page.getAnnotations().forEach((annotation, id) => { if (annotation.getType() === 'FileAttachment') { const file = annotation.getFileSpec(); if (file) list.push({name:{page:index, id}, page:index, ...describe(file, annotation.getContents() || '첨부 파일')}); } }); } finally { page.destroy(); }
      }
      return list;
    },
    attachmentBytes(name) {
      let reference = null;
      if (typeof name === 'object') { const page = this.page(name.page); try { reference = page.getAnnotations()[name.id]?.getFileSpec(); } finally { page.destroy(); } }
      else reference = (this.doc.getEmbeddedFiles() || {})[name];
      if (!reference) throw Error('첨부 파일을 찾지 못했습니다.');
      const buffer = this.doc.getEmbeddedFileContents(reference);
      if (!buffer) throw Error('첨부 파일 내용을 읽지 못했습니다.');
      return new Uint8Array(buffer.asUint8Array());
    },
    comments() {
      const list = [], generated = new Set(['number', 'running', 'marker']);
      for (let index = 0; index < this.doc.countPages(); index++) {
        const page = this.page(index);
        try {
          page.getAnnotations().forEach((annotation, id) => {
            const tag = tagOf(annotation), type = annotation.getType();
            if (generated.has(tag?.kind) || ['Link', 'Widget', 'Popup'].includes(type)) return;
            let author = '';
            try { author = annotation.getAuthor() || ''; } catch {}
            list.push({page:index, id, type, kind:tag?.kind || '', text:annotation.getContents() || tag?.text || '', author});
          });
        } finally { page.destroy(); }
      }
      return list;
    }
  };
  Object.assign(Engine.prototype, tools);
}
