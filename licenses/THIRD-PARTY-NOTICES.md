# Lucid Studio — third-party notices

Lucid Studio combines the following components. Each keeps its own license; the texts are in this folder
or next to the component.

| Component | Version | License | Where |
|---|---|---|---|
| Studio editors Pixel, Vector, Press, Cut and their desktop host | — | MIT (Lucid-Suite-LICENSE.txt); bundled libraries are listed in `apps/<program>/THIRD-PARTY-NOTICES.txt` | `apps/pixel`, `apps/vector`, `apps/press`, `apps/cut`, `desktop/host/desktop` |
| Office programs Writer, Calc, Impress (application code) | — | AGPL-3.0-or-later (Lucid-Office-AGPL-3.0.txt) | `office/` |
| rhwp (HWP/HWPX engine) | 0.8.7 | MIT (`office/RHWP-LICENSE.txt`, `office/RHWP-THIRD-PARTY-LICENSES.md`) | `office/rhwp` |
| LibreOffice / ZetaOffice WASM engine | ZetaOffice 24, build efaf0670b4d0 | MPL-2.0 / LGPL-3.0-or-later; Qt components LGPL-3.0 (`office/office/licenses/`) — unmodified, replaceable | `engine/`, `office/office/runtime` |
| ZetaJS | — | MIT (`office/office/ZETAJS-LICENSE.txt`) | `office/office/zeta.js` |
| MuPDF | 1.28.1 | AGPL-3.0-or-later (`office/vendor/mupdf/LICENSE`) | `office/vendor/mupdf` |
| Tesseract.js and OCR models | 7.0.0 | Apache-2.0 | `office/vendor/tesseract` |
| three.js | 0.186.1 | MIT (three.js-LICENSE.txt) | `apps/stage` |
| Spark (Gaussian splats) | 2.4.0 | MIT (spark-LICENSE.txt) | `apps/stage/chunks` |
| Mediabunny | 1.62.1 | MPL-2.0 (mediabunny-LICENSE.txt) — unmodified | `apps/stage`, `apps/board` |
| PDF.js, Paper.js, ag-psd, opentype and other editor libraries | see each notice file | Apache-2.0 / MIT | `apps/*/modules`, editor bundles |
| Interface fonts: Pretendard, Nanum Gothic Coding | — | SIL OFL 1.1 (`fonts/Pretendard-OFL.txt`, `fonts/NanumGothicCoding-OFL.txt`) | `/__studio/font-*.woff2` (copied from `office/rhwp/fonts`) |
| Document fonts: Noto Sans/Serif KR, Nanum Gothic/Myeongjo, Gowun Batang/Dodum, D2Coding, Spoqa Han Sans, Source Han Serif K subset | — | SIL OFL 1.1 (`fonts/*-OFL.txt`) | `office/rhwp/fonts`, `office/fonts` |
| Latin Modern Math | — | GUST Font License (`fonts/LatinModernMath-GUST.txt`) | `office/rhwp/fonts` |
| PDF standard font substitutes (Foxit fonts, Liberation Sans) | — | BSD-3-Clause / SIL OFL 1.1, as shipped with PDF.js | `apps/common/modules/pdf-resources/standard_fonts` |
| Icons in the launcher | — | drawn for Lucid Studio in the style of Lucide (ISC) | `shared/icons.js` |
| FFmpeg — Windows and Linux (BtbN LGPL shared build) | n8.1.3 | LGPL-2.1-or-later (FFmpeg-build-LICENSE.txt, `vendor/<platform>/LICENSE.txt`) — separate executables and libraries, replaceable | `resources/vendor/win32-x64`, `linux-*` |
| FFmpeg — macOS (ffmpeg-static b6.1.1) | 6.1.1 | GPL-3.0-or-later (`vendor/darwin-*/LICENSE.txt`) — separate executables run as child processes | `Contents/Resources/vendor/darwin-*` |
| Electron | 44.9.3 | MIT; Chromium licenses in LICENSES.chromium.html next to the executable | desktop runtime |

Every font file distributed with Lucid Studio is under the SIL Open Font License 1.1 or the GUST Font
License. Fonts with other terms that earlier builds carried (Cafe24 Ssurround, Cafe24 Supermagic,
Happiness Sans, and the Inter / Archivo / Geist Mono interface set) were removed in 1.2.0.

The launcher, Stage, Board, Library, bridge and build code written for Lucid Studio is distributed under
AGPL-3.0-or-later so the combined work stays compatible with the Office programs. Corresponding source:
`Lucid-Studio-<version>-Source.zip` on the release page of https://github.com/WingedhussarYG/Hyeonjin-Jeong .
FFmpeg sources: https://github.com/FFmpeg/FFmpeg, https://github.com/BtbN/FFmpeg-Builds and
https://github.com/eugeneware/ffmpeg-static (tag b6.1.1). MuPDF source: https://mupdf.com/releases (1.28.1).
LibreOffice/ZetaOffice engine source: https://git.libreoffice.org/core/+/efaf0670b4d055f838a2849becb10f08aa06a257
(branch distro/allotropia/zeta-24-2); details in `office/sources/README.txt`.
