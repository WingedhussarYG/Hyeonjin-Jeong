Lucid Studio Office programs (Writer, Calc, Impress) — source and rebuild information

The application code in this folder tree is licensed under the GNU Affero General Public License, version 3 or later. Third-party components retain their own licenses. The preferred editable source is the Lucid Studio source archive published with each release (Lucid-Studio-<version>-Source.zip); the application JavaScript, HTML and CSS are also distributed unminified inside every desktop package (resources/app/office/www, macOS: Lucid Studio.app/Contents/Resources/app/office/www).

The Lucid Office application code is licensed under the GNU Affero General Public License, version 3 or later. Third-party components retain their own licenses. Download Lucid-Office-0.4.0-source.zip from this directory for the application's preferred editable source, scripts and dependency lockfile. The application JavaScript, HTML and CSS are also distributed unminified at their original URLs and inside each desktop package's resources/app directory (macOS: Lucid Office.app/Contents/Resources/app).

MuPDF 1.28.1 is distributed unmodified under AGPL-3.0-or-later, copyright Artifex Software, Inc. Its complete source, including third-party dependencies and the WASM build scripts, is published by Artifex at https://mupdf.com/downloads/archive/mupdf-1.28.1-source.tar.gz (SHA-256 in mupdf-source.sha256). Extract and follow platform/wasm/BUILDING.md. The exact upstream Git tag is 1.28.1, commit 20061bd45183f5a2bff8f43675e4da91e5ac2901: https://github.com/ArtifexSoftware/mupdf/tree/1.28.1 . The Lucid app uses npm mupdf@1.28.1 without changes to its engine binary.

General word-processing: ZetaOffice / LibreOffice WASM, downloaded from https://cdn.zetaoffice.net/zetaoffice_latest/ on 2026-10-08. The runtime versionrc reports build efaf0670b4d055f838a2849becb10f08aa06a257, ZetaOffice_24_en-US. Upstream source/build instructions, as identified by the distributor:
https://git.libreoffice.org/core/+/refs/heads/distro/allotropia/zeta-24-2
https://git.libreoffice.org/core/+/efaf0670b4d055f838a2849becb10f08aa06a257
https://github.com/allotropia/emscripten/tree/fixed-3.1.65
https://github.com/allotropia/qt5/tree/5.15.2%2Bwasm
https://github.com/allotropia/qtbase/tree/5.15.2%2Bwasm
https://github.com/allotropia/zetajs
LibreOffice is available under MPL-2.0 and LGPLv3+; Qt components under LGPLv3 and other licenses as stated upstream. Corresponding source remains available at the above repositories. License texts are included under office/licenses. No restrictions are imposed on modifying/relinking the libraries or reverse engineering to debug such modifications. Replace the runtime files to use your rebuilt engine; their hashes and HTTP content encodings are recorded in office/runtime-manifest.json. The .wasm and .data assets are stored with Brotli compression and served with Content-Encoding: br. Emscripten fetch transparently decompresses them. Do not Brotli-decompress them without updating the HTTP server's encoding rules.

ZetaJS wrapper: MIT; the bundled zeta.js is the editable source. The Lucid UNO bridge, host and PDF worker are separately editable files. Original notices are preserved.
Tesseract.js 7.0.0 and tesseract.js-core (see package-lock.json): Apache-2.0. Source and build instructions: https://github.com/naptha/tesseract.js and https://github.com/naptha/tesseract.js-core . Korean/English OCR models: https://github.com/tesseract-ocr/tessdata_fast (Apache-2.0). Native Tesseract source: https://github.com/tesseract-ocr/tesseract . Leptonica source and BSD notices: https://github.com/DanBloomberg/leptonica . OCR scripts, cores and language models are bundled locally.
rhwp 0.8.7: MIT, https://github.com/edwardkim/rhwp/tree/v0.8.7 . Its embedded distribution and font notices remain intact. Nanum TTF files were losslessly decoded from the bundled OFL-licensed WOFF2 fonts for the additional engines.
Electron 44.9.3: MIT and Chromium notices shipped inside the portable distributions. Source: https://github.com/electron/electron/tree/v44.9.3 . It is a separate unmodified application runtime.

Rebuild Lucid application:
1. Extract the source ZIP over a copy of the included web assets. Run npm ci for the pinned dependencies if rebuilding vendor files.
2. The web app has no transpilation step. Serve web/ with COOP same-origin, COEP require-corp, and the Content-Encoding rules described above. Ordinary file:// opening does not work.
3. Desktop: copy web/ into desktop/www/, run desktop/main.cjs with Electron 44.7.0. The main process serves assets from loopback with isolation headers. Packaging scripts retain binary permissions and macOS symlinks. Do not enable Node integration in the document renderer.
4. Native tests are in desktop/selftest.cjs, test-office.cjs and test-workspace.cjs; pure PDF checks in scripts/check-pdf.mjs. These tests use generated documents, not user content. Some test paths refer to the original build workspace; adjust for your system.
5. Deployment build: python scripts/build-site.py. The server serves only content-addressed packaged assets. Its limited upload endpoint requires an expiring release secret; never place credentials in source. Document content remains on the user's device.

There is no warranty. Same-engine roundtrip checks do not certify compatibility with Hancom, Microsoft Word or ezPDF.
