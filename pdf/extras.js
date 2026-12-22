// Further PDF operations for Lucid Writer: page copies, links, attachments, outline editing, annotation tools,
// form data, privacy search, size reduction, layers and page areas. Added to PDFEngine like page-tools.js.

export const extraMethods = ['duplicatePages', 'deletePages', 'rotatePages', 'replacePages', 'securityInfo',
  'addLink', 'updateLink', 'removeLink', 'attachFile', 'removeAttachment', 'setOutline',
  'annotationFile', 'importAnnotations', 'deleteAnnotations', 'alignAnnotations', 'flatten',
  'formData', 'importFormData', 'resetForms', 'findPrivate', 'redactAreas', 'reduce', 'html', 'areaImage', 'printImage', 'layers', 'setLayer', 'pageSizes', 'unlock'];

const MARKUP_SKIP = new Set(['Link', 'Widget', 'Popup']);
const GROUPS = {mark:['Highlight', 'Underline', 'StrikeOut', 'Squiggly'], comment:['Text'], draw:['Square', 'Circle', 'Line', 'Ink', 'Polygon', 'PolyLine'], text:['FreeText'], stamp:['Stamp']};
const fixed = value => Number(Number(value).toFixed(4));
const box = quads => [Math.min(...quads.flatMap(q => [q[0], q[2], q[4], q[6]])), Math.min(...quads.flatMap(q => [q[1], q[3], q[5], q[7]])), Math.max(...quads.flatMap(q => [q[0], q[2], q[4], q[6]])), Math.max(...quads.flatMap(q => [q[1], q[3], q[5], q[7]]))];
const colour = value => (String(value || '#000000').replace('#', '').match(/../g) || []).slice(0, 3).map(part => parseInt(part, 16) / 255);

function luhn(text) {
  const digits = text.replace(/\D/g, '');
  let sum = 0;
  [...digits].reverse().forEach((digit, at) => { let n = Number(digit); if (at % 2) { n *= 2; if (n > 9) n -= 9; } sum += n; });
  return digits.length >= 14 && sum % 10 === 0;
}
export const PRIVATE_PATTERNS = {
  email:{label:'이메일', pattern:/[\w.+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g},
  phone:{label:'전화번호', pattern:/(?<![\d-])(?:(?:\+?82[-. ]?)?0?1[016789][-. ]?\d{3,4}[-. ]?\d{4}|\(?0(?:2|[3-6]\d|70|80|50\d)\)?[-. ]\d{3,4}[-. ]\d{4}|1[568]\d{2}-\d{4})(?![\d-])/g},
  resident:{label:'주민등록번호', pattern:/(?<!\d)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\s?[-–]?\s?[1-8]\d{6}(?!\d)/g},
  business:{label:'사업자등록번호', pattern:/(?<![\d-])\d{3}-\d{2}-\d{5}(?![\d-])/g},
  card:{label:'신용카드 번호', pattern:/(?<!\d)(?:\d{4}([- ]?)\d{4}\1\d{4}\1\d{4}|\d{4}([- ]?)\d{6}\2\d{5})(?!\d)/g, check:luhn}
};

export function installExtras(Engine, mupdf, tagOf) {
  const tools = {
    // ---- pages --------------------------------------------------------------------------------
    duplicatePages(pages, at) {
      return this.insertPages(this.extractPages(pages), '', {at:at ?? Math.max(...pages) + 1});
    },
    deletePages(pages) {
      this.pageNumbers(pages);
      const drop = new Set(pages), order = Array.from({length:this.doc.countPages()}, (_, index) => index).filter(index => !drop.has(index));
      if (!order.length) throw Error('모든 페이지를 삭제할 수는 없습니다.');
      return this.operation('페이지 삭제', () => { this.doc.rearrangePages(order); return this.info(); }, 'assemble');
    },
    rotatePages(pages, degrees) {
      this.pageNumbers(pages);
      const turn = ((Math.round(degrees / 90) * 90) % 360 + 360) % 360;
      return this.operation('페이지 회전', () => {
        for (const index of new Set(pages)) { const object = this.doc.findPage(index); object.put('Rotate', (object.getInheritable('Rotate').asNumber() + turn) % 360); }
        return this.info();
      }, 'assemble');
    },
    // Replace the pages from..to (zero-based) with pages of another PDF.
    replacePages(bytes, password, {from, to, pages}) {
      this.pageNumbers([from, to]);
      if (to < from) throw Error('끝 페이지가 시작 페이지보다 작습니다.');
      return this.operation('페이지 바꾸기', () => {
        const source = new mupdf.PDFDocument(bytes);
        try {
          if (source.needsPassword() && !source.authenticatePassword(password || '')) throw Error('PASSWORD_REQUIRED');
          if (!source.hasPermission('assemble')) throw Error('가져올 문서가 페이지 조립을 허용하지 않습니다.');
          const wanted = pages?.length ? pages : Array.from({length:source.countPages()}, (_, index) => index);
          for (const index of wanted) if (!Number.isInteger(index) || index < 0 || index >= source.countPages()) throw Error('가져올 문서에 없는 페이지 번호입니다.');
          const map = this.doc.newGraftMap(), total = this.doc.countPages();
          wanted.forEach((index, offset) => map.graftPage(to + 1 === total ? -1 : to + 1 + offset, source, index));
          map.destroy();
          for (let index = to; index >= from; index--) this.doc.deletePage(index);
          return {...this.info(), inserted:wanted.length};
        } finally { source.destroy(); }
      }, 'assemble');
    },
    securityInfo() {
      const encrypt = this.doc.getTrailer().get('Encrypt');
      let method = '없음';
      if (this.encrypted && encrypt.isDictionary()) {
        const version = encrypt.get('V').asNumber(), filter = version >= 4 ? encrypt.get('CF', 'StdCF', 'CFM') : null;
        method = version >= 5 ? 'AES 256비트' : filter?.isName() && filter.asName() === 'AESV2' ? 'AES 128비트' : `RC4 ${version === 1 ? 40 : encrypt.get('Length').isNumber() ? encrypt.get('Length').asNumber() : 128}비트`;
      }
      return {encrypted:this.encrypted, owner:this.owner, method, permissions:this.info().permissions};
    },

    // ---- links --------------------------------------------------------------------------------
    // target: {page} zero-based, {uri} for the web or mail, {file} for another document
    addLink(index, rect, target, look = {}) {
      return this.operation('링크 추가', () => {
        const page = this.page(index);
        try { this.placeLink(page, rect, target, look); page.update(); return this.info(); } finally { page.destroy(); }
      });
    },
    placeLink(page, rect, target, look) {
      if (rect[2] - rect[0] < 3 || rect[3] - rect[1] < 3) throw Error('링크 영역이 너무 작습니다.');
      let uri;
      if (Number.isInteger(target.page)) { this.pageNumbers([target.page]); uri = this.doc.formatLinkURI({type:'XYZ', page:target.page, x:0, y:0, zoom:0}); }
      else if (target.uri) {
        uri = target.uri.trim();
        if (/^[^\s@:/]+@[^\s@]+\.[^\s@]+$/.test(uri)) uri = 'mailto:' + uri;
        else if (!/^[a-z][a-z0-9+.-]*:/i.test(uri)) uri = 'https://' + uri;
        if (!/^(https?:\/\/[^\s]+|mailto:[^\s]+)$/i.test(uri)) throw Error('웹 주소나 메일 주소를 확인하세요.');
      } else if (target.file?.trim()) uri = 'https://file.invalid/';
      else throw Error('링크 대상을 지정하세요.');
      page.createLink(rect, uri);
      const list = page.getObject().get('Annots');
      let object = null;
      list.forEach(item => { if (item.get('Subtype').isName() && item.get('Subtype').asName() === 'Link') object = item; });
      if (target.file) { object.delete('Dest'); object.put('A', {S:'GoToR', F:this.doc.newString(target.file.trim()), D:[0, 'Fit'], NewWindow:true}); }
      const width = look.style === 'none' || !look.style ? 0 : Math.max(0.5, Number(look.width) || 1);
      object.put('Border', look.style === 'dashed' ? [0, 0, width, [3, 2]] : [0, 0, width]);
      object.put('BS', {W:width, S:{dashed:'D', underline:'U'}[look.style] || 'S'});
      if (width) object.put('C', colour(look.color).map(fixed));
      return object;
    },
    linkObjects(page) {
      const found = [], list = page.getObject().get('Annots');
      if (list.isArray()) list.forEach(item => { if (item.get('Subtype').isName() && item.get('Subtype').asName() === 'Link') found.push(item); });
      return found;
    },
    // Where a link goes and how its frame looks, read from the link's own object.
    linkDetails(object) {
      const action = object.get('A'), style = object.get('BS'), details = {file:null, style:'none', width:1, color:'#2563eb'};
      if (action.isDictionary() && ['GoToR', 'Launch'].includes(action.get('S').isName() ? action.get('S').asName() : '')) {
        const file = action.get('F');
        details.file = file.isString() ? file.asString() : file.isDictionary() ? (file.get('UF').isString() ? file.get('UF').asString() : file.get('F').isString() ? file.get('F').asString() : '') : '';
      }
      const border = object.get('Border');
      const width = style.isDictionary() && style.get('W').isNumber() ? style.get('W').asNumber() : border.isArray() && border.get(2).isNumber() ? border.get(2).asNumber() : 1;
      if (width > 0) { details.width = width; details.style = style.isDictionary() && style.get('S').isName() ? {D:'dashed', U:'underline'}[style.get('S').asName()] || 'solid' : 'solid'; }
      const paint = object.get('C');
      if (paint.isArray() && paint.length === 3) details.color = '#' + [0, 1, 2].map(at => Math.round(paint.get(at).asNumber() * 255).toString(16).padStart(2, '0')).join('');
      return details;
    },
    dropLink(page, id) {
      const wanted = this.linkObjects(page)[id];
      if (!wanted) throw Error('링크를 찾지 못했습니다.');
      const list = page.getObject().get('Annots');
      for (let at = list.length - 1; at >= 0; at--) if (list.get(at).asIndirect() === wanted.asIndirect()) { list.delete(at); return; }
    },
    updateLink(index, id, rect, target, look) {
      return this.operation('링크 수정', () => {
        let page = this.page(index);
        try { this.dropLink(page, id); } finally { page.destroy(); }
        page = this.page(index);
        try { this.placeLink(page, rect, target, look); page.update(); return this.info(); } finally { page.destroy(); }
      });
    },
    removeLink(index, id) {
      return this.operation('링크 삭제', () => { const page = this.page(index); try { this.dropLink(page, id); return this.info(); } finally { page.destroy(); } });
    },

    // ---- attachments --------------------------------------------------------------------------
    // Without a place the file is attached to the document; with {page, point} it becomes an icon on that page.
    attachFile(name, type, bytes, place = null) {
      if (!bytes?.length) throw Error('빈 파일은 첨부할 수 없습니다.');
      return this.operation('파일 첨부', () => {
        const file = this.fileSpec(name, type || 'application/octet-stream', bytes);
        if (!place) {
          const taken = this.doc.getEmbeddedFiles() || {};
          let key = name;
          for (let number = 2; key in taken; number++) key = name.replace(/(\.[^.]*)?$/, extension => ` (${number})${extension}`);
          this.doc.insertEmbeddedFile(key, file);
        } else {
          const page = this.page(place.page);
          try {
            const mark = page.createAnnotation('FileAttachment'), [x, y] = place.point;
            mark.setRect([x, y, x + 20, y + 20]); mark.setFileSpec(file); mark.setIcon('PushPin'); mark.setColor([0.89, 0.39, 0.24]);
            mark.setContents(place.text || name); mark.setAuthor('Lucid Writer'); mark.setFlags(mupdf.PDFAnnotation.IS_PRINT); mark.update(); page.update();
          } finally { page.destroy(); }
        }
        return this.info();
      }, place ? 'annotate' : 'edit');
    },
    // Written out here because MuPDF's addEmbeddedFile leaves its undo step open.
    fileSpec(name, type, bytes) {
      const now = new Date(), stamp = `D:${now.toISOString().slice(0, 19).replace(/[-:T]/g, '')}Z`;
      const params = this.doc.newDictionary();
      params.put('Size', bytes.length); params.put('ModDate', this.doc.newString(stamp)); params.put('CreationDate', this.doc.newString(stamp));
      const stream = this.doc.addStream(bytes, {Type:'EmbeddedFile'}), files = this.doc.newDictionary(), file = this.doc.newDictionary();
      stream.put('Subtype', this.doc.newName(type)); stream.put('Params', params);
      files.put('F', stream); files.put('UF', stream);
      file.put('Type', 'Filespec'); file.put('F', this.doc.newString(name)); file.put('UF', this.doc.newString(name)); file.put('EF', files);
      return this.doc.addObject(file);
    },
    removeAttachment(name) {
      return this.operation('첨부 파일 삭제', () => {
        if (!(name in (this.doc.getEmbeddedFiles() || {}))) throw Error('첨부 파일을 찾지 못했습니다.');
        this.doc.deleteEmbeddedFile(name);
        return this.info();
      }, 'edit');
    },

    // ---- outline ------------------------------------------------------------------------------
    // items: [{title, page (zero-based or null), depth}]. Entries whose title and page did not change keep their exact target.
    setOutline(items) {
      return this.operation('목차 편집', () => {
        const root = this.doc.getTrailer().get('Root'), kept = new Map(), total = this.doc.countPages();
        const read = (first, list) => {
          let item = first, guard = 0;
          for (const entry of list) {
            if (!item?.isDictionary() || guard++ > 20000) return;
            const key = entry.title + '\n' + entry.page;
            if (!kept.has(key)) kept.set(key, ['A', 'Dest', 'C', 'F'].map(name => [name, item.get(name)]).filter(([, value]) => !value.isNull()));
            read(item.get('First'), entry.children);
            item = item.get('Next');
          }
        };
        const old = root.get('Outlines');
        if (old.isDictionary()) read(old.get('First'), this.outline());
        if (!items.length) { root.delete('Outlines'); return this.info(); }
        const top = {node:this.doc.addObject({Type:'Outlines'}), children:[]}, path = [top];
        for (const item of items) {
          const title = String(item.title).trim().slice(0, 500);
          if (!title) throw Error('이름이 없는 목차 줄이 있습니다.');
          if (item.page !== null && (!Number.isInteger(item.page) || item.page < 0 || item.page >= total)) throw Error(`‘${title}’의 페이지 번호를 확인하세요. (1–${total})`);
          const depth = Math.min(Math.max(0, item.depth | 0), path.length - 1), parent = path[depth], node = this.doc.addObject({});
          node.put('Title', this.doc.newString(title)); node.put('Parent', parent.node);
          const target = kept.get(title + '\n' + item.page);
          if (target) for (const [name, value] of target) node.put(name, value);
          else if (item.page !== null) node.put('Dest', [this.doc.findPage(item.page), 'XYZ', null, null, null]);
          const branch = {node, children:[]};
          parent.children.push(branch);
          path.length = depth + 1; path.push(branch);
        }
        const tie = branch => {
          let count = 0;
          branch.children.forEach((child, at) => {
            if (at) child.node.put('Prev', branch.children[at - 1].node);
            if (at < branch.children.length - 1) child.node.put('Next', branch.children[at + 1].node);
            count += 1 + tie(child);
          });
          if (branch.children.length) { branch.node.put('First', branch.children[0].node); branch.node.put('Last', branch.children.at(-1).node); branch.node.put('Count', count); }
          return count;
        };
        tie(top);
        root.put('Outlines', top.node);
        return this.info();
      }, 'edit');
    },

    // ---- annotations --------------------------------------------------------------------------
    // The annotations alone, on empty pages of the same size: a PDF that any viewer can open and importAnnotations reads back.
    annotationFile() {
      if (!this.comments().length) throw Error('내보낼 주석이 없습니다.');
      const copy = new mupdf.PDFDocument(this.compact(this.doc, {encrypt:'none'}, this.password));
      try {
        for (let index = 0; index < copy.countPages(); index++) {
          const page = copy.findPage(index), kept = copy.newArray(), list = page.get('Annots');
          if (list.isArray()) list.forEach(item => { if (item.isDictionary() && item.get('Subtype').isName() && !['Link', 'Widget'].includes(item.get('Subtype').asName())) kept.push(item); });
          page.put('Contents', copy.addStream('', {})); page.put('Resources', {}); page.put('Annots', kept);
          for (const key of ['Thumb', 'B', 'AA', 'Metadata', 'PieceInfo', 'StructParents', 'Group']) page.delete(key);
        }
        const root = copy.getTrailer().get('Root');
        for (const key of ['AcroForm', 'Outlines', 'Names', 'Dests', 'StructTreeRoot', 'MarkInfo', 'Metadata', 'OCProperties', 'OpenAction', 'AA', 'LucidBands', 'LucidWatermarks', 'LucidPictures']) root.delete(key);
        return this.compact(copy);
      } finally { copy.destroy(); }
    },
    importAnnotations(bytes, password = '') {
      return this.operation('주석 가져오기', () => {
        const source = new mupdf.PDFDocument(bytes);
        try {
          if (source.needsPassword() && !source.authenticatePassword(password)) throw Error('PASSWORD_REQUIRED');
          const map = this.doc.newGraftMap();
          let added = 0;
          for (let index = 0; index < Math.min(source.countPages(), this.doc.countPages()); index++) {
            const list = source.findPage(index).get('Annots'), page = this.doc.findPage(index);
            if (!list.isArray()) continue;
            const annotations = this.doc.newArray(), present = page.get('Annots');
            if (present.isArray()) present.forEach(item => annotations.push(item));
            list.forEach(item => {
              if (!item.isDictionary() || !item.get('Subtype').isName() || MARKUP_SKIP.has(item.get('Subtype').asName())) return;
              const copy = this.doc.newDictionary();
              item.forEach((value, key) => { if (!['P', 'Popup', 'Parent', 'IRT', 'StructParent', 'A', 'AA', 'OC'].includes(key)) copy.put(key, map.graftObject(value)); });
              copy.put('P', page);
              annotations.push(this.doc.addObject(copy)); added++;
            });
            page.put('Annots', annotations);
          }
          map.destroy();
          if (!added) throw Error('이 파일에는 가져올 주석이 없습니다.');
          return {...this.info(), added};
        } finally { source.destroy(); }
      });
    },
    deleteAnnotations({group = 'all', pages} = {}) {
      const targets = pages?.length ? this.pageNumbers(pages) : Array.from({length:this.doc.countPages()}, (_, index) => index);
      return this.operation('주석 모두 삭제', () => {
        let removed = 0;
        for (const index of new Set(targets)) {
          const page = this.page(index);
          try {
            for (const annotation of [...page.getAnnotations()]) {
              const type = annotation.getType();
              if (MARKUP_SKIP.has(type) || (group !== 'all' && !GROUPS[group]?.includes(type))) continue;
              if (group === 'all' && ['number', 'running'].includes(tagOf(annotation)?.kind)) continue;
              page.deleteAnnotation(annotation); removed++;
            }
            page.update();
          } finally { page.destroy(); }
        }
        if (!removed) throw Error('삭제할 주석이 없습니다.');
        return {...this.info(), removed};
      });
    },
    // The first selected object is the reference for sizes; edges line up with the outermost object.
    alignAnnotations(index, ids, mode) {
      return this.operation('개체 맞춤', () => {
        const page = this.page(index);
        try {
          const all = page.getAnnotations(), chosen = ids.map(id => all[id]).filter(Boolean);
          if (chosen.length < 2) throw Error('Shift를 누른 채 개체를 두 개 이상 선택하세요.');
          const rects = chosen.map(item => item.getBounds()), first = rects[0];
          const edge = [Math.min(...rects.map(r => r[0])), Math.min(...rects.map(r => r[1])), Math.max(...rects.map(r => r[2])), Math.max(...rects.map(r => r[3]))];
          chosen.forEach((item, at) => {
            const [x0, y0, x1, y1] = rects[at], width = x1 - x0, height = y1 - y0;
            const next = {left:[edge[0], y0, edge[0] + width, y1], right:[edge[2] - width, y0, edge[2], y1], center:[(edge[0] + edge[2] - width) / 2, y0, (edge[0] + edge[2] + width) / 2, y1],
              top:[x0, edge[1], x1, edge[1] + height], bottom:[x0, edge[3] - height, x1, edge[3]], middle:[x0, (edge[1] + edge[3] - height) / 2, x1, (edge[1] + edge[3] + height) / 2],
              width:[x0, y0, x0 + first[2] - first[0], y1], height:[x0, y0, x1, y0 + first[3] - first[1]], size:[x0, y0, x0 + first[2] - first[0], y0 + first[3] - first[1]]}[mode];
            if (!next) throw Error('맞춤 방법을 확인하세요.');
            this.change(page, item, {rect:next});
          });
          page.update();
          return this.info();
        } finally { page.destroy(); }
      });
    },
    flatten({annotations = true, widgets = true} = {}) {
      return this.operation('본문에 병합', () => { this.doc.bake(!!annotations, !!widgets); return this.info(); }, 'edit');
    },

    // ---- forms --------------------------------------------------------------------------------
    eachWidget(visit) {
      for (let index = 0; index < this.doc.countPages(); index++) {
        const page = this.page(index);
        try { page.getWidgets().filter(widget => !widget.isPushButton()).forEach(widget => visit(widget, index)); page.update(); } finally { page.destroy(); }
      }
    },
    onState(widget) {
      let name = '';
      const states = widget.getObject().get('AP', 'N');
      if (states && states.isDictionary() && !states.isStream()) states.forEach((_, key) => { if (key !== 'Off') name = String(key); });
      return name;
    },
    formData() {
      const values = new Map();
      this.eachWidget(widget => {
        const name = widget.getName();
        if (!name || widget.isPassword()) return;
        if (widget.isCheckbox() || widget.isRadioButton()) { const on = widget.getValue() !== 'Off'; if (on || !values.has(name)) values.set(name, on ? this.onState(widget) || 'Yes' : 'Off'); }
        else values.set(name, widget.getValue());
      });
      if (!values.size) throw Error('이 문서에는 양식 입력란이 없습니다.');
      return [...values].map(([name, value]) => ({name, value}));
    },
    importFormData(list) {
      const values = new Map(list.map(item => [item.name, String(item.value ?? '')]));
      return this.operation('양식 데이터 가져오기', () => {
        const filled = new Set();
        this.eachWidget(widget => {
          const name = widget.getName();
          if (!values.has(name) || widget.isReadOnly()) return;
          const value = values.get(name);
          if (widget.isCheckbox() || widget.isRadioButton()) {
            const on = widget.getValue() !== 'Off', wanted = value !== 'Off' && value !== '' && (this.onState(widget) === value || (widget.isCheckbox() && /^(yes|on|true|1)$/i.test(value)));
            if (on !== wanted && (wanted || widget.isCheckbox())) widget.toggle();
          } else if (widget.isChoice()) widget.setChoiceValue(value);
          else if (widget.isText()) widget.setTextValue(value);
          else return;
          widget.update(); filled.add(name);
        });
        if (!filled.size) throw Error('이 문서의 양식과 이름이 같은 항목이 없습니다.');
        return {...this.info(), filled:filled.size};
      }, 'form');
    },
    resetForms() {
      return this.operation('양식 초기화', () => { 
        let count = 0;
        this.eachWidget(widget => {
          count++;
          const initial = widget.getObject().getInheritable('DV');
          const value = initial.isString() ? initial.asString() : initial.isName() ? initial.asName() : '';
          if (widget.isReadOnly()) return;
          if (widget.isCheckbox() || widget.isRadioButton()) { const on = widget.getValue() !== 'Off', wanted = !!value && value !== 'Off' && this.onState(widget) === value; if (on !== wanted) widget.toggle(); }
          else if (widget.isChoice()) { if (value) widget.setChoiceValue(value); }
          else if (widget.isText()) widget.setTextValue(value);
          widget.update();
        });
        if (!count) throw Error('이 문서에는 양식 입력란이 없습니다.');
        return this.info();
      }, 'form');
    },

    // ---- privacy ------------------------------------------------------------------------------
    // Personal data on the given pages. Each hit carries the rectangle to clear; nothing is changed yet.
    findPrivate(kinds, pages) {
      if (!this.doc.hasPermission('copy')) throw Error('이 문서는 텍스트 검색을 허용하지 않습니다.');
      const hits = [], targets = pages?.length ? this.pageNumbers(pages) : Array.from({length:this.doc.countPages()}, (_, index) => index);
      for (const index of new Set(targets)) {
        const page = this.page(index);
        try {
          for (const line of this.lines(page)) {
            const owner = [];                                        // which character each code unit of the line belongs to
            line.chars.forEach((char, at) => { for (let unit = 0; unit < char.text.length; unit++) owner.push(at); });
            const taken = [];
            for (const kind of kinds) {
              const rule = PRIVATE_PATTERNS[kind];
              if (!rule) continue;
              for (const match of line.text.matchAll(rule.pattern)) {
                const from = match.index, to = from + match[0].length;
                if ((rule.check && !rule.check(match[0])) || taken.some(([a, b]) => from < b && to > a)) continue;
                taken.push([from, to]);
                const quads = line.chars.slice(owner[from], owner[to - 1] + 1).map(char => char.quad).filter(Boolean);
                if (quads.length) hits.push({page:index, kind, label:rule.label, text:match[0], rect:box(quads), annotationId:line.annotationId});
              }
            }
          }
        } finally { page.destroy(); }
      }
      return hits;
    },
    // Remove everything inside the rectangles: [{page, rect}]
    redactAreas(areas, blacken = true) {
      if (!areas?.length) throw Error('지울 영역을 선택하세요.');
      return this.operation('영역 지우기', () => {
        const byPage = new Map();
        for (const area of areas) { this.pageNumbers([area.page]); byPage.set(area.page, [...(byPage.get(area.page) || []), area]); }
        for (const [index, list] of byPage) {
          const page = this.page(index);
          try {
            // Text boxes added in this app are annotations: page redaction does not reach into them, so they go as a whole.
            const annotations = page.getAnnotations(), whole = new Set(list.map(area => area.annotationId).filter(Number.isInteger));
            for (const id of whole) if (annotations[id]) page.deleteAnnotation(annotations[id]);
            const bounds = page.getBounds();
            for (const {rect} of list) {
              const clipped = [Math.max(rect[0], bounds[0]), Math.max(rect[1], bounds[1]), Math.min(rect[2], bounds[2]), Math.min(rect[3], bounds[3])];
              if (clipped[2] <= clipped[0] || clipped[3] <= clipped[1]) continue;
              const mark = page.createAnnotation('Redact'); mark.setRect(clipped); mark.update();
            }
            page.applyRedactions(!!blacken, 2, 2, 0);
          } finally { page.destroy(); }
        }
        return {...this.info(), cleared:areas.length};
      }, 'edit');
    },

    // ---- size reduction -----------------------------------------------------------------------
    // Works on a copy: large pictures are resampled to `dpi` and stored as JPEG, unused objects are dropped.
    reduce({dpi = 150, quality = 75, gray = false} = {}) {
      const before = this.compact(this.doc, {}, this.password), copy = new mupdf.PDFDocument(before);
      if (copy.needsPassword()) copy.authenticatePassword(this.password);
      let pictures = 0;
      try {
        const shown = new Map(), identity = mupdf.Matrix.identity;       // the largest size each picture appears at
        const note = (image, matrix) => {
          const key = image.getWidth() + 'x' + image.getHeight(), size = [Math.hypot(matrix[0], matrix[1]), Math.hypot(matrix[2], matrix[3])], known = shown.get(key) || [0, 0];
          shown.set(key, [Math.max(known[0], size[0]), Math.max(known[1], size[1])]);
        };
        for (let index = 0; index < copy.countPages(); index++) {
          const page = copy.loadPage(index), device = new mupdf.Device({fillImage:note, clipImageMask:note, fillImageMask:note});
          try { page.run(device, identity); device.close(); } finally { device.destroy(); page.destroy(); }
        }
        for (let number = 1; number < copy.countObjects(); number++) {
          const object = copy.newIndirect(number);
          if (!object.isStream() || !object.get('Subtype').isName() || object.get('Subtype').asName() !== 'Image') continue;
          if (object.get('ImageMask').isBoolean() || object.get('Mask').isArray() || object.get('Decode').isArray() || object.get('BitsPerComponent').asNumber() < 8) continue;
          const width = object.get('Width').asNumber(), height = object.get('Height').asNumber(), size = shown.get(width + 'x' + height);
          if (!size || width * height < 10000 || width * height > 120000000) continue;     // soft masks are never "shown" by their own size
          const scale = Math.min(1, Math.max(size[0] * dpi / 72 / width, size[1] * dpi / 72 / height)), next = [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
          let image, pixels, plain, target, device, jpeg;
          try {
            image = copy.loadImage(object); pixels = image.toPixmap(); plain = new mupdf.Image(pixels);
            const space = gray || pixels.getNumberOfComponents() - (pixels.getAlpha() ? 1 : 0) === 1 ? mupdf.ColorSpace.DeviceGray : mupdf.ColorSpace.DeviceRGB;
            target = new mupdf.Pixmap(space, [0, 0, next[0], next[1]], false); target.clear(255);
            device = new mupdf.DrawDevice(identity, target); device.fillImage(plain, [next[0], 0, 0, next[1], 0, 0], 1); device.close();
            jpeg = new Uint8Array(target.asJPEG(quality));
            const raw = object.readRawStream(), old = raw.getLength(); raw.destroy();
            if (jpeg.length > old * 0.9) continue;
            object.writeRawStream(jpeg);
            for (const key of ['DecodeParms', 'Intent', 'Alternates', 'SMaskInData']) object.delete(key);
            object.put('Filter', 'DCTDecode'); object.put('Width', next[0]); object.put('Height', next[1]); object.put('BitsPerComponent', 8);
            object.put('ColorSpace', space === mupdf.ColorSpace.DeviceGray ? 'DeviceGray' : 'DeviceRGB');
            pictures++;
          } catch { /* a picture that cannot be decoded stays as it is */ }
          finally { for (const item of [device, target, plain, pixels, image]) item?.destroy(); }
        }
        const root = copy.getTrailer().get('Root');
        for (let index = 0; index < copy.countPages(); index++) copy.findPage(index).delete('Thumb');
        root.delete('PieceInfo');
        const buffer = copy.saveToBuffer({compress:true, garbage:4, encrypt:'keep', objstms:true}), after = new Uint8Array(buffer.asUint8Array());
        buffer.destroy();
        const best = after.length < before.length ? after : before;
        return {bytes:best, before:before.length, after:best.length, pictures};
      } finally { copy.destroy(); }
    },

    // ---- output -------------------------------------------------------------------------------
    html() {
      if (!this.doc.hasPermission('copy')) throw Error('이 문서는 텍스트 추출을 허용하지 않습니다.');
      let body = '';
      for (let index = 0; index < this.doc.countPages(); index++) {
        const page = this.page(index);
        try { const text = page.toStructuredText('preserve-whitespace,preserve-images'); try { body += text.asHTML(index + 1); } finally { text.destroy(); } } finally { page.destroy(); }
      }
      const title = this.name.replace(/\.pdf$/i, '').replace(/[&<>]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;'}[c]));
      return `<!DOCTYPE html>\n<html lang="ko"><head><meta charset="utf-8"><title>${title}</title><style>body{background:#ddd;margin:0;padding:16px}body>div{position:relative;background:#fff;margin:0 auto 16px;overflow:hidden;box-shadow:0 1px 6px #0004}p{position:absolute;white-space:pre;margin:0}</style></head><body>\n${body}</body></html>`;
    },
    areaImage(index, rect, scale = 3) {
      const page = this.page(index);
      try {
        const [x0, y0, x1, y1] = rect.map(value => value * scale), size = [Math.floor(x0), Math.floor(y0), Math.ceil(x1), Math.ceil(y1)];
        if ((size[2] - size[0]) * (size[3] - size[1]) > 36000000) throw Error('선택한 영역이 너무 큽니다.');
        const pixmap = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, size, false);
        pixmap.clear(255);
        const device = new mupdf.DrawDevice(mupdf.Matrix.identity, pixmap);
        try { page.run(device, [scale, 0, 0, scale, 0, 0]); device.close(); return new Uint8Array(pixmap.asPNG()); } finally { device.destroy(); pixmap.destroy(); }
      } finally { page.destroy(); }
    },
    // One page as it prints: print-only and screen-only content is chosen by the document's own settings.
    printImage(index, scale = 2.5, extras = true) {
      if (!this.doc.hasPermission('print')) throw Error('이 문서는 인쇄를 허용하지 않습니다.');
      const page = this.page(index);
      try {
        const bounds = page.getBounds(), width = bounds[2] - bounds[0], height = bounds[3] - bounds[1], factor = Math.min(scale, Math.sqrt(30000000 / (width * height)));
        const pixmap = page.toPixmap([factor, 0, 0, factor, 0, 0], mupdf.ColorSpace.DeviceRGB, false, extras, 'Print');
        try { return {bytes:new Uint8Array(pixmap.asJPEG(92)), width, height}; } finally { pixmap.destroy(); }
      } finally { page.destroy(); }
    },
    // The layer list of the engine also holds the groups prepared for watermarks; only those the document lists are shown.
    layers() {
      const listed = this.doc.getTrailer().get('Root').get('OCProperties', 'OCGs'), counts = new Map();
      if (!listed?.isArray()) return [];
      const own = new Set();
      listed.forEach(group => { const mark = group.get('LucidGroup'); if (mark.isString()) own.add(mark.asString()); });
      const spare = Object.keys(this.spareGroups || {}), total = this.doc.countLayers(), first = total - spare.length;
      return Array.from({length:total}, (_, id) => ({id, key:id >= first ? spare[id - first] : ''})).filter(layer => !layer.key || own.has(layer.key)).map(({id, key}) => {
        const name = key ? {v1p1:'워터마크', v1p0:'워터마크 (화면 전용)', v0p1:'워터마크 (출력 전용)'}[key] : this.doc.getLayerName(id) || `레이어 ${id + 1}`;
        counts.set(name, (counts.get(name) || 0) + 1);
        return {id, name:counts.get(name) > 1 ? `${name} (${counts.get(name)})` : name, visible:this.doc.isLayerVisible(id)};
      });
    },
    pageSizes() { return Array.from({length:this.doc.countPages()}, (_, index) => { const page = this.page(index); try { const b = page.getBounds(); return {width:b[2] - b[0], height:b[3] - b[1]}; } finally { page.destroy(); } }); },
    setLayer(id, visible) { this.doc.setLayerVisible(id, !!visible); return this.layers(); }
  };
  Object.assign(Engine.prototype, tools);
}
