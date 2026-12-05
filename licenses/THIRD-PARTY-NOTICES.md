# Lucid Studio — licences and third-party notices

Lucid Studio is a combination of programs written for Lucid Studio and third-party components. Each part keeps its own
licence. The licence texts are in this folder (desktop: `resources/app/licenses`, macOS `Lucid Studio.app/Contents/Resources/app/licenses`;
web: `/studio/licenses/`) or next to the component, as listed below.

## 1. Code written for Lucid Studio

| Part | Licence | Text |
|---|---|---|
| Launcher (`apps/shell`), Library, Stage, Board, editor bridge, web host, desktop main process, build scripts | AGPL-3.0-or-later | `AGPL-3.0.txt` |
| Office programs Writer, Calc, Impress (application code in `office/`, including the Writer toolbar icons drawn by `scripts/make-writer-toolbar.py`) | AGPL-3.0-or-later | `Lucid-Office-AGPL-3.0.txt` |
| Studio editors Pixel, Vector, Press, Cut and their desktop host (`desktop/host/desktop`) | MIT | `Lucid-Suite-LICENSE.txt` |

Pixel, Vector, Press, Stage and Board are distributed as bundled JavaScript files; no earlier, unbundled form of these files
exists in the project. The bundled files in the source archive are the form the project itself edits (see `HANDOFF.md`).
Third-party code inside those bundles is listed in `apps/<program>/THIRD-PARTY-NOTICES.txt` (Pixel, Vector, Press) and
`apps/stage/stage.js.LEGAL.txt`, `apps/board/board.js.LEGAL.txt` (Stage, Board).

Corresponding source for every release: `Lucid-Studio-<version>-Source.zip` on
https://github.com/WingedhussarYG/Hyeonjin-Jeong/releases (the launcher's Downloads page links to it).

## 2. Third-party components

| Component | Version | Licence | Licence text / notices | Where | Source |
|---|---|---|---|---|---|
| rhwp (HWP/HWPX engine) | 0.8.7 | MIT | `office/RHWP-LICENSE.txt`, `office/RHWP-THIRD-PARTY-LICENSES.md` (Rust crates, Skia/CanvasKit) | `office/rhwp` | https://github.com/edwardkim/rhwp/tree/v0.8.7 |
| LibreOffice / ZetaOffice WASM engine | ZetaOffice 24, build efaf0670b4d0 | MPL-2.0 / LGPL-3.0-or-later; Qt parts LGPL-3.0 | `LibreOffice-MPL-2.0.txt`, `LibreOffice-LGPL-3.0.txt`, `LibreOffice-Qt-LGPL-3.0.txt` | `engine/`, `office/office/runtime` | `office/sources/README.txt` |
| ZetaJS | — | MIT | `office/office/ZETAJS-LICENSE.txt` | `office/office/zeta.js` | https://github.com/allotropia/zetajs |
| MuPDF (WASM) | 1.28.1 | AGPL-3.0-or-later | `MuPDF-AGPL-3.0.txt` | `office/vendor/mupdf` | release asset `Third-Party-Source-MuPDF-1.28.1.tar.gz` |
| Tesseract.js, tesseract.js-core, tessdata_fast (kor, eng) | 7.0.0 | Apache-2.0 | `Tesseract.js-LICENSE.md` | `office/vendor/tesseract` | https://github.com/naptha/tesseract.js |
| three.js and add-ons | 0.186.1 | MIT | `three.js-LICENSE.txt`, `apps/stage/stage.js.LEGAL.txt` | `apps/stage` | https://github.com/mrdoob/three.js |
| Spark (Gaussian splats) | 2.4.0 | MIT | `spark-LICENSE.txt` | `apps/stage/chunks` | https://github.com/sparkjsdev/spark |
| fflate | — | MIT | `apps/stage/stage.js.LEGAL.txt`, `apps/pixel/THIRD-PARTY-NOTICES.txt` | Stage, Pixel, Vector | https://github.com/101arrowz/fflate |
| meshoptimizer decoder | — | MIT | `apps/stage/stage.js.LEGAL.txt` | `apps/stage` | https://github.com/zeux/meshoptimizer |
| Mediabunny | 1.62.1 | MPL-2.0 (unmodified) | `mediabunny-LICENSE.txt` | `apps/stage`, `apps/board` | https://github.com/Vanilagy/mediabunny/tree/v1.62.1 |
| ag-psd, pako, LittleCMS / lcms-wasm, Lucide | see notice | MIT / ISC / zlib | `apps/pixel/THIRD-PARTY-NOTICES.txt` | `apps/pixel` | listed in the notice |
| Paper.js, pdf.js, jsPDF, svg2pdf.js, canvg, opentype.js, DOMPurify, html2canvas, core-js and others | see notice | MIT / Apache-2.0 / MPL-2.0 or Apache-2.0 | `apps/vector/THIRD-PARTY-NOTICES.txt` | `apps/vector` | listed in the notice |
| pdf-lib, pdf.js, opentype.js and others | see notice | MIT / Apache-2.0 | `apps/press/THIRD-PARTY-NOTICES.txt` | `apps/press` | listed in the notice |
| PDF.js resources (cmaps, standard font substitutes, JBIG2/OpenJPEG/QCMS decoders) | — | Apache-2.0, BSD-3-Clause (Foxit fonts), SIL OFL 1.1 (Liberation Sans) and others | `apps/common/modules/pdf-resources/**/LICENSE*` | `apps/common/modules/pdf-resources` | https://github.com/mozilla/pdf.js |
| Electron (with Chromium) | 44.9.3 | MIT; Chromium licences | `LICENSE`, `LICENSES.chromium.html` next to the executable | desktop runtime | https://github.com/electron/electron/tree/v44.9.3 |
| FFmpeg — Windows and Linux (BtbN LGPL shared build, `--enable-version3`) | n8.1.3 | **LGPL-3.0-or-later**, no GPL or non-free parts | `FFmpeg-build-LICENSE.txt`, `resources/vendor/<platform>/LICENSE.txt`, `SOURCE.txt` | `resources/vendor/win32-x64`, `linux-*` | https://github.com/FFmpeg/FFmpeg (release/8.1), build scripts https://github.com/BtbN/FFmpeg-Builds |
| FFmpeg — macOS (ffmpeg-static b6.1.1 executables, run as child processes) | 6.1.1 | GPL-3.0-or-later | `Contents/Resources/vendor/darwin-*/LICENSE.txt`, `SOURCE.txt` (with written offer) | `Contents/Resources/vendor/darwin-*` | release asset `Third-Party-Source-FFmpeg-6.1.1.tar.xz` |
| LibreOffice interface language packs | 24.2.7 | MPL-2.0 / LGPL-3.0-or-later | `localisation/engine/COPYRIGHT` | `localisation/engine` | Ubuntu libreoffice-l10n packages |

### Fonts

Every font file distributed with Lucid Studio is under the SIL Open Font License 1.1 or the GUST Font License. Licence texts: `fonts/`.

| Fonts | Licence | Where |
|---|---|---|
| Interface: Pretendard, Nanum Gothic Coding | SIL OFL 1.1 | `/__studio/font-*.woff2` (copied from `office/rhwp/fonts`) |
| Documents: Noto Sans/Serif KR, Nanum Gothic/Myeongjo, Gowun Batang/Dodum, D2Coding, Spoqa Han Sans, Source Han Serif K (Old Hangul subset) | SIL OFL 1.1 | `office/rhwp/fonts`, `office/fonts` |
| Latin Modern Math | GUST Font License | `office/rhwp/fonts` |
| PDF standard font substitutes (Foxit, Liberation Sans) | BSD-3-Clause / SIL OFL 1.1 | `apps/common/modules/pdf-resources/standard_fonts` |

Fonts with other terms that earlier builds carried (Cafe24 Ssurround, Cafe24 Supermagic, Happiness Sans, and the Inter / Archivo / Geist
Mono interface set) were removed in 1.2.0. Hancom and Microsoft fonts are not distributed; documents that name them use substitutes.

### Icons and artwork

- Launcher and editor icons: drawn for Lucid Studio in the style of Lucide (ISC), `shared/icons.js`.
- Writer (HWP) toolbar and menu icons: drawn for Lucid Studio, `office/rhwp/images/lucid-toolbar*.svg`, generated by
  `scripts/make-writer-toolbar.py`. The icon sprite that the upstream rhwp editor ships was not used.
- Cut demo media (`apps/cut/demo`): generated for Lucid Studio.

## 3. Trademarks and compatibility

Adobe, Photoshop, Illustrator, InDesign and Premiere Pro are trademarks of Adobe. Microsoft, Word, Excel and PowerPoint are
trademarks of Microsoft. Hancom, Hangul, HWP and HWPX are marks of Hancom Inc. LibreOffice is a trademark of The Document
Foundation; ZetaOffice is a mark of allotropia software GmbH. Product names are used only to describe file compatibility and
familiar workflows. Lucid Studio is independent software and is not affiliated with, sponsored by or endorsed by these companies.

본 제품은 한글과컴퓨터의 한글 문서 파일(.hwp) 공개 문서를 참고하여 개발한 rhwp를 사용합니다.

## 4. Changes to third-party components

All third-party components are included unmodified, except rhwp, whose page shell (`office/rhwp/index.html`, `lucid-theme.css`,
`lucid-toolbar.css`, toolbar icons and the service-worker precache list) is adapted for Lucid Studio. The adapted files are in the
source archive.
