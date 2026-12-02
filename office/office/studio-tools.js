// Calc and Impress helpers added in Lucid Studio 1.2. They sit on OfficeFeatures, so a ribbon entry
// written as '@name' in commands.js reaches the method of that name.
import {zipFiles} from '../pdf/page-tools-ui.js';

const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const stem = name => String(name || '문서').replace(/\.[^.]+$/, '');

// ---- pure helpers (also used by scripts/test-office-tools.mjs) ---------------------------------
export function summarise(rows) {
  const cells = rows.flat(), filled = cells.filter(value => value !== '' && value != null);
  const numbers = filled.filter(value => typeof value === 'number' && Number.isFinite(value)).sort((a, b) => a - b);
  const sum = numbers.reduce((total, value) => total + value, 0);
  const middle = numbers.length >> 1;
  return {cells:cells.length, filled:filled.length, numbers:numbers.length, sum,
    average:numbers.length ? sum / numbers.length : null, min:numbers.length ? numbers[0] : null, max:numbers.length ? numbers.at(-1) : null,
    median:numbers.length ? (numbers.length % 2 ? numbers[middle] : (numbers[middle - 1] + numbers[middle]) / 2) : null,
    distinct:new Set(filled.map(value => typeof value + ':' + value)).size};
}
export function serialise(rows, format) {
  const text = value => value == null ? '' : String(value);
  if (format === 'json') {
    const [head, ...body] = rows;
    const keys = head.map((value, index) => text(value).trim() || 'column' + (index + 1));
    return JSON.stringify(body.map(row => Object.fromEntries(keys.map((key, index) => [key, row[index] ?? '']))), null, 2);
  }
  if (format === 'markdown') {
    const cell = value => text(value).replaceAll('|', '\\|').replace(/\r?\n/g, '<br>');
    const line = row => '| ' + row.map(cell).join(' | ') + ' |';
    return [line(rows[0]), '| ' + rows[0].map(() => '---').join(' | ') + ' |', ...rows.slice(1).map(line)].join('\n') + '\n';
  }
  const separator = format === 'tsv' ? '\t' : ',';
  const cell = value => { const s = text(value); return /["\r\n]/.test(s) || s.includes(separator) ? '"' + s.replaceAll('"', '""') + '"' : s; };
  return rows.map(row => row.map(cell).join(separator)).join('\r\n') + '\r\n';
}
// Rows to keep when duplicates (compared on the chosen columns) are dropped; the first of each stays.
export function uniqueRows(rows, columns, header) {
  const seen = new Set(), keep = [];
  rows.forEach((row, index) => {
    if (header && index === 0) { keep.push(index); return; }
    const key = JSON.stringify((columns?.length ? columns : row.map((_, at) => at)).map(at => row[at]));
    if (!seen.has(key)) { seen.add(key); keep.push(index); }
  });
  return keep;
}
export function outlineText(slides, format) {
  return slides.map((slide, index) => {
    const lines = String(slide.text || '').split('\n').map(line => line.trim()).filter(Boolean);
    const title = lines[0] || '(제목 없음)', rest = lines.slice(1), notes = String(slide.notes || '').trim();
    if (format === 'markdown') return `## ${index + 1}. ${title}\n\n` + rest.map(line => '- ' + line).join('\n') + (notes ? `\n\n> 노트: ${notes.replace(/\n/g, '\n> ')}` : '') + '\n';
    return `${index + 1}. ${title}\n` + rest.map(line => '   ' + line).join('\n') + (notes ? `\n   [노트] ${notes.replace(/\n/g, '\n   ')}` : '') + '\n';
  }).join('\n');
}

export function installStudioTools(Features) {
  const number = value => value == null ? '–' : Number.isInteger(value) ? value.toLocaleString() : value.toLocaleString(undefined, {maximumFractionDigits:6});
  Object.assign(Features.prototype, {
    // ---- Calc ---------------------------------------------------------------------------------
    async stats() {
      const block = await this.w.office.action('calc-block');
      const s = summarise(block.values);
      const row = (label, value) => `<tr><th style="text-align:left;padding:4px 18px 4px 0">${label}</th><td style="text-align:right">${value}</td></tr>`;
      this.w.host.show('선택 영역 통계', `<p class="feature-summary">${esc(block.range)} · ${block.values.length}행 × ${block.values[0]?.length || 0}열</p><table>` +
        row('셀', number(s.cells)) + row('입력된 셀', number(s.filled)) + row('숫자 셀', number(s.numbers)) + row('서로 다른 값', number(s.distinct)) +
        row('합계', number(s.numbers ? s.sum : null)) + row('평균', number(s.average)) + row('중앙값', number(s.median)) + row('최솟값', number(s.min)) + row('최댓값', number(s.max)) + '</table>');
    },
    async exportrange() {
      const block = await this.w.office.action('calc-block');
      const format = await this.w.form('선택 영역 내보내기', `<p>${esc(block.range)} 의 값을 다른 형식의 파일로 저장합니다. 수식은 계산된 값으로 저장됩니다.</p>` +
        '<label class="field">형식<select id="range-format"><option value="csv">CSV (쉼표)</option><option value="tsv">TSV (탭)</option><option value="json">JSON (첫 행을 항목 이름으로)</option><option value="markdown">Markdown 표</option></select></label>', () => $('range-format').value);
      const extension = {csv:'csv', tsv:'tsv', json:'json', markdown:'md'}[format], type = {csv:'text/csv', tsv:'text/tab-separated-values', json:'application/json', markdown:'text/markdown'}[format];
      const body = serialise(block.values, format);
      this.w.host.download((format === 'csv' ? '﻿' : '') + body, `${stem(this.w.name)}_${block.range.replace(':', '-')}.${extension}`, type + ';charset=utf-8');
    },
    async dedupe() {
      const block = await this.w.office.action('calc-block');
      if (block.values.length < 2) throw Error('두 행 이상을 선택하세요.');
      const letters = block.values[0].map((_, index) => block.columns[index]);
      const choice = await this.w.form('중복 행 제거', `<p>${esc(block.range)} 에서 아래 열의 값이 모두 같은 행을 하나만 남깁니다. 남은 행은 위로 당겨지고, 선택 영역 밖은 바뀌지 않습니다.</p>` +
        '<label class="field"><span><input id="dedupe-header" type="checkbox" checked> 첫 행은 머리글</span></label><div class="object-list">' +
        letters.map((letter, index) => `<label class="object-row"><input type="checkbox" data-dedupe-column="${index}" checked> ${esc(letter)}열 <small>${esc(String(block.values[0][index] ?? '').slice(0, 30))}</small></label>`).join('') + '</div>',
        () => ({header:$('dedupe-header').checked, columns:[...document.querySelectorAll('[data-dedupe-column]:checked')].map(box => Number(box.dataset.dedupeColumn))}));
      if (!choice.columns.length) throw Error('비교할 열을 하나 이상 고르세요.');
      const result = await this.w.office.action('calc-dedupe', choice);
      this.w.host.toast(result.removed ? `중복 ${result.removed}행을 제거했습니다. (${result.kept}행 남음)` : '중복된 행이 없습니다.');
    },
    // ---- Impress ------------------------------------------------------------------------------
    async outlineexport() {
      const info = await this.w.office.info(true);
      if (!info.slides?.length) throw Error('슬라이드가 없습니다.');
      const format = await this.w.form('개요 내보내기', '<p>각 슬라이드의 제목과 본문 글, 발표자 노트를 글 파일로 저장합니다.</p><label class="field">형식<select id="outline-format"><option value="markdown">Markdown (.md)</option><option value="text">일반 텍스트 (.txt)</option></select></label>', () => $('outline-format').value);
      this.w.host.download(outlineText(info.slides, format), `${stem(this.w.name)}_개요.${format === 'markdown' ? 'md' : 'txt'}`, 'text/plain;charset=utf-8');
    },
    async slideimages() {
      const info = await this.w.office.info(true), count = info.slides?.length || 0;
      if (!count) throw Error('슬라이드가 없습니다.');
      if (count > 300) throw Error('한 번에 300장까지 저장할 수 있습니다.');
      const files = [];
      for (let index = 0; index < count; index++) {
        this.w.host.toast(`슬라이드 이미지 만드는 중 · ${index + 1}/${count}`);
        files.push({name:`${stem(this.w.name)}_${String(index + 1).padStart(3, '0')}.png`, bytes:new Uint8Array(await this.w.office.thumbnail(index))});
      }
      if (count === 1) this.w.host.download(files[0].bytes, files[0].name, 'image/png');
      else this.w.host.download(zipFiles(files), `${stem(this.w.name)}_슬라이드.zip`, 'application/zip');
      this.w.host.toast(`슬라이드 ${count}장을 PNG로 저장했습니다.`);
    }
  });
}
