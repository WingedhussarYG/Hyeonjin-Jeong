# Lucid Studio — 인수인계 문서 (1.3.0)

이 저장소 하나로 데스크톱 5개 플랫폼 합본과 웹판을 모두 만들 수 있습니다. 다른 사람이나 다른 AI가 처음부터 이어받을 때 알아야 할 것을 정리했습니다.

## 1. 한눈에 보기

- 프로그램은 9개입니다. Studio 6종(Pixel, Vector, Press, Cut, Stage, Board)과 Office 3종(Writer, Calc, Impress).
- **AI 생성 기능(Create, 작업 큐, 외부 모델 연동)은 1.2.0에서 삭제했고 다시 넣지 않습니다.** 관련 코드 · 설정 · 고지가 남아 있지 않아야 합니다.
- 다운로드는 런처의 "다운로드" 화면과 GitHub 릴리스에서만 제공합니다. 편집기 안에 따로 다운로드 창을 만들지 않습니다.
- 모든 파일은 한 벌만 둡니다. 데스크톱용 · 웹용 사본을 따로 만들지 말고, 필요하면 실행 환경을 코드에서 가려 씁니다(`window.lucidDesktop` 이 있으면 데스크톱).

## 2. 폴더 구조

| 폴더 | 내용 |
| --- | --- |
| `apps/shell/` | 런처(홈 · 라이브러리 · 다운로드 · 설정). 데스크톱 창과 웹 첫 화면이 같은 `launcher.js`를 씁니다. |
| `apps/pixel` `vector` `press` | 편집기. `index.html` + `editor.js`(번들) + `modules/`. 진입은 `apps/common/graphics-entry.js`. |
| `apps/cut/` | 읽을 수 있는 ES 모듈(`app.mjs`, `model.mjs`, `pro.mjs`, `interchange.mjs`). 브라우저용 호스트는 `browser-*.mjs`. |
| `apps/stage` `board` | 편집기 번들(`stage.js`, `board.js`)과 진입 스크립트 `start.js`. |
| `apps/common/` | 여러 편집기가 함께 쓰는 파일(장면 저장 도우미, PDF 글꼴 · cmap, 진입 스크립트). |
| `office/` | Writer · Calc · Impress. HWP 엔진(`rhwp/`), PDF(`pdf/`, `vendor/mupdf`), LibreOffice 연결(`office/`). |
| `engine/` | LibreOffice WASM 엔진(`soffice.wasm`, Brotli)을 8 MiB 조각으로 나눈 것. `soffice.data`는 `office/office/runtime/`에 있습니다. |
| `desktop/` | Electron 앱: `main.cjs`, `preload/`, `host/`(라이브러리 · 설정 · Office 호스트 · Cut용 FFmpeg 연결 · 편집기 브리지). |
| `web/studio/` | 웹판 전용: 브라우저 호스트(`host.js`), IndexedDB 라이브러리(`library.js`), 편집기 브리지. |
| `shared/` | 화면 토큰(`ui.css`), 아이콘(`icons.js`), 앱 아이콘(`icons/`). |
| `localisation/` | 7개 언어 사전과 Office 언어팩(→ `localisation/README.md`). |
| `licenses/` | 라이선스 고지. |
| `cloud/` | (선택) Office 클라우드 작업공간용 Worker · D1 스키마. 정적 웹판에는 필요 없습니다(→ 8절). |
| `scripts/` | `build.py`(모든 빌드), `preview.mjs`(웹 미리보기), 테스트, 아이콘 생성기. |

프로그램 목록은 `desktop/host/studio/programs.json` 한 곳에 있습니다. 데스크톱은 `programs.cjs`로 읽고, 웹 빌드는 이 파일을 `/studio/programs.json`으로 복사합니다.

## 3. 실행 구조

**데스크톱** (`desktop/main.cjs`)
- 런처와 Studio 편집기는 `lucid://<이름>/` 주소로 `apps/<이름>/`의 파일을 읽습니다. 앱 폴더에 없는 파일은 `apps/common/`에서 찾습니다.
- Office 3종은 `host/studio/office.cjs`가 127.0.0.1에 띄우는 서버에서 읽습니다(엔진이 요구하는 COOP/COEP 헤더와 Brotli 표시를 붙이기 위해서입니다).
- `/__studio/…` 는 `host/bridge/` 폴더입니다(빌드가 화면 토큰 · 글꼴 · 언어 자원을 여기에 복사).
- preload 3종이 페이지에 API를 줍니다: `shell.cjs` → `window.studio`(런처), `suite.cjs` → `lucidDesktop` · `lucidCut` · `lucidStudio`(편집기), `office.cjs` → `lucidDesktop` · `lucidStudio`(Office).
- Pixel · Vector · Press · Cut 페이지에는 `host/bridge/bridge.js`(라이브러리 서랍)가 응답 시점에 주입됩니다.
- 데이터 폴더: Windows · Linux는 실행 파일 옆 `LucidStudio-Data`, macOS는 사용자 Library.

**웹**
- 런처가 사이트 루트(`/index.html`, `/launcher.js`), 편집기가 `/studio/<이름>/`, Office가 `/writer.html` 등입니다.
- `web/studio/host.js`가 preload를 대신해 `window.studio` · `window.lucidStudio`를 만듭니다. 라이브러리는 브라우저 IndexedDB에 저장됩니다.
- 서버 요구 사항: 모든 응답에 `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`, 그리고 `/office/runtime/soffice.wasm` · `soffice.data`에 `Content-Encoding: br`. `office/_headers`(Cloudflare Pages/Netlify 형식)와 `scripts/preview.mjs`가 예시입니다. 이 헤더가 없으면 Calc · Impress · Writer의 DOCX 편집이 시작되지 않습니다(HWP · PDF · Studio 편집기는 동작).

## 4. 빌드

```bash
python3 scripts/build.py web        # dist/web
python3 scripts/build.py app        # dist/app  (Electron 앱 폴더만)
python3 scripts/build.py desktop    # 5개 플랫폼 ZIP  (-p linux-x64 처럼 골라서도 가능)
python3 scripts/build.py source     # 소스 ZIP
python3 scripts/build.py all        # 전부 + SHA256SUMS.txt
```

- 빌드는 복사가 전부입니다. 페이지 변환이나 번들 단계가 없으므로 소스를 고치면 그대로 결과에 반영됩니다.
- 외부에서 받는 것(Electron 44.9.3, FFmpeg, rcodesign)은 `build.py` 맨 위 `INPUTS` 표에 주소와 SHA-256이 고정돼 있습니다. 버전을 올릴 때는 이 표만 바꿉니다.
- macOS 번들은 `rcodesign`으로 임시(ad-hoc) 서명합니다. Apple 개발자 서명 · 공증은 하지 않으므로 사용자는 처음 한 번 Control-클릭 → 열기가 필요합니다.
- Windows 실행 파일의 아이콘 · 제품 정보는 `npx resedit-cli`로 넣습니다(Node.js가 없으면 건너뛰고 Electron 기본 아이콘이 남습니다).
- 버전 번호는 `desktop/package.json`의 `version` 한 곳입니다. 릴리스 태그는 `lucid-studio-<버전>`이고, 런처 다운로드 목록(`downloads.json`)의 주소도 여기서 만들어집니다.
- 앱 아이콘을 바꾸려면 `scripts/make-icons.py`를 고쳐 다시 실행합니다(Pillow 필요).

## 5. 확인 방법

```bash
node scripts/test-pdf-tools.mjs     # Writer PDF 페이지 도구 (실제 MuPDF 엔진)
node scripts/test-pdf-extras.mjs    # Writer PDF 링크 · 첨부 · 주석 · 양식 · 개인정보 · 암호 · 용량
node scripts/test-pdf-reader.mjs    # PDF 읽기 · 암호 · 원고지
node scripts/check-pdf.mjs
node scripts/test-cut-model.mjs     # Cut 편집 함수
node scripts/test-cloud.mjs         # 클라우드 작업공간 (node:sqlite)
```

데스크톱 앱은 `LUCID_STUDIO_SELFTEST=<모듈 경로>` 환경 변수로 자동 점검할 수 있습니다. 모듈은 `async ({win, tabs, openProgram, closeTab, office, library, settings}) => {…}` 함수를 내보내면 되고, `LUCID_STUDIO_DATA`로 데이터 폴더를 따로 지정합니다. Linux에서는 `xvfb-run ./electron --no-sandbox dist/app`으로 화면 없이 돌릴 수 있습니다.

1.2.0은 Linux x64에서 런처와 9개 프로그램의 기동(Office 엔진 포함), 웹판의 같은 항목, 새 기능의 동작을 확인했습니다. **Windows와 macOS 실기기 실행은 확인하지 못했습니다.**

## 6. 프로그램별 수정 안내

- **런처** `apps/shell/launcher.js`: 읽기 쉬운 단일 모듈입니다. 화면 글자가 다른 언어로 잘못 번역되면 그 요소에 `translate:'no'`를 줍니다.
- **Writer** `office/app.js`(HWP), `office/workspace.js` · `office/tools.js`(공통), `office/pdf/`(PDF). PDF 명령을 추가하려면 ① `pdf/page-tools.js`에 엔진 메서드를 쓰고 `pageToolMethods`에 이름을 넣고 ② `pdf/page-tools-ui.js`의 `MENU`와 `tools`에 화면을 붙입니다. `pdf/marks.js` · `marks-ui.js`는 머리말 · 꼬리말 · 워터마크(ezPDF Editor 3.0과 같은 배치 계산과 표시 태그), `pdf/extras.js` · `extras-ui.js`는 그 밖의 도구, `pdf/local-fonts.js`는 설치된 글꼴(Local Font Access)과 글꼴 파일입니다. 열린 문서를 `garbage` 옵션으로 직접 저장하면 실행 취소 기록이 깨지므로 저장은 반드시 `engine.compact()`를 거칩니다. 글꼴 이름과 문서에서 온 글자를 화면에 낼 때는 `translate="no"`를 붙입니다.
- **Writer 툴바 아이콘** `scripts/make-writer-toolbar.py`가 `office/rhwp/images/lucid-toolbar.svg`, `lucid-toolbar-dark.svg`, `office/rhwp/lucid-toolbar.css`를 만듭니다. 아이콘을 고치거나 더할 때는 이 스크립트의 `ICONS` · `CELLS` · `EXTRA`를 고치고 다시 실행한 뒤, `office/rhwp/sw.js`의 두 SVG 리비전(MD5)을 갱신합니다. rhwp 원본에 들어 있던 아이콘 스프라이트는 쓰지 않습니다. rhwp를 업데이트할 때 `images/icon_small_ko*.svg`가 다시 들어오지 않게 하고, 새 `index-*.css`의 `--ui-icon-sprite-url`을 `lucid-toolbar*.svg`로 바꿔 둡니다.
- **라이선스 고지** 전체 목록은 `licenses/THIRD-PARTY-NOTICES.md`입니다. Stage · Board 번들의 제3자 고지는 `apps/stage/stage.js.LEGAL.txt`, `apps/board/board.js.LEGAL.txt`(번들 첫 줄이 이 파일을 가리킴), Office는 `office/THIRD-PARTY-NOTICES.txt`와 `office/sources/README.txt`입니다. 구성 요소나 버전을 바꾸면 이 파일들을 함께 고칩니다. `build.py all`은 FFmpeg 6.1.1 · MuPDF 1.28.1 소스를 `dist/Third-Party-Source-*`로 복사하고 릴리스에 함께 올립니다.
- **Calc · Impress** 리본은 `office/office/commands.js`. 항목 값이 이름만 있으면 LibreOffice 명령(`.uno:이름`), `@이름`이면 `features.js`/`studio-tools.js`의 같은 이름 메서드, `#이름`이면 `tools.js`입니다. 엔진 쪽 명령은 `office/office/thread.js`와 `extended.js`의 `switch`에 추가합니다.
- **Cut** 메뉴는 `app.mjs`의 `menus`, 동작은 `act()`의 `switch`, 순수 편집 함수는 `model.mjs`입니다. 데스크톱 렌더는 `desktop/host/desktop/render.cjs`가 FFmpeg 필터 그래프를 만듭니다.
- **Pixel · Vector · Press · Stage · Board**는 번들된 한 파일(`editor.js`, `stage.js`, `board.js`)만 있습니다. 번들 이전의 원본 모듈은 인수인계 자료에 없었습니다. 수정은 번들 안의 표를 고치는 방식으로 합니다. 식별자가 줄여져 있으므로 이름 대신 다음 문자열로 위치를 찾으세요.
  - Pixel 보정 목록 `El=[["brightness"`, 슬라이더 `ki={brightness:`, 픽셀 계산 `case"invert"` 앞뒤(1.2.0의 `vignette` · `temperature` · `solarize`가 예시), 메뉴 `Pf={File:[`.
  - Vector 메뉴 `Ji={File:[`, 동작 표 `zigzag:()=>`. Press 메뉴 `jr={File:[`, 동작 분기 `e==="align"`.
  - Stage 메뉴 `var ah={`, Board 동작 `case"autoGroup"`.
  - 고친 뒤 `node --check apps/<이름>/<파일>`로 문법을 확인합니다(모듈 파일은 `.mjs`로 복사해 확인).
- **언어**: `localisation/strings-*.json`. 새로 쓴 한국어 문구는 사전에 없으면 그대로 표시됩니다. 런처(`apps/shell`, `web/studio`)는 문구를 추가할 때마다 6개 언어 사전에 같은 키를 넣어야 하며, `python3 scripts/check-launcher-languages.py`가 빠진 항목을 알려 줍니다. 값이 들어가는 문장은 `tr('{0}개 선택됨', n)`처럼 통째로 번역합니다.

## 7. 릴리스 절차

저장소 구성: 소스는 `lucid-studio` 브랜치, 기본 브랜치 `main`에는 빌드된 웹판만 둡니다(GitHub Pages가 `main`을 그대로 내보냅니다).

1. `desktop/package.json`의 버전을 올리고 `README.md`와 `RELEASE-NOTES.md`를 고칩니다.
2. `lucid-studio` 브랜치에 푸시합니다. `.github/workflows/release.yml`이 실행되어
   - 테스트를 돌리고 `python3 scripts/build.py all` 과 `pages` 로 플랫폼 ZIP 5개 · 소스 ZIP · `SHA256SUMS.txt` · 웹판을 만들고,
   - `lucid-studio-<버전>` 릴리스를 만들어 파일을 올리고,
   - 웹판(`dist/pages`)을 `main`에 커밋합니다.
3. 파일 이름은 `build.py`가 정한 그대로 둡니다. 런처의 다운로드 화면이 이 이름으로 릴리스 파일에 링크합니다.
4. 지난 버전의 릴리스 · 태그 · 브랜치는 지웁니다. 저장소에는 최신 버전만 둡니다.

직접 올릴 때는 `python3 scripts/build.py all` 뒤 `dist/`의 ZIP과 `SHA256SUMS.txt`를 릴리스에 올리고, `dist/web`(헤더를 설정할 수 있는 호스팅) 또는 `dist/pages`(GitHub Pages처럼 헤더를 못 바꾸는 호스팅)를 웹에 올립니다. `pages` 판은 서비스 워커(`studio-sw.js`)가 격리 헤더를 붙이고 엔진 파일을 gzip 사본에서 풀어 줍니다.

## 8. 알려진 한계와 남은 일

- 코드 서명이 없습니다(Windows SmartScreen, macOS Gatekeeper 경고).
- Windows · macOS에서의 실행 확인이 없습니다.
- `cloud/`의 Worker는 로그인 신원을 주는 호스팅(D1 + R2)에서만 쓸 수 있고 1.2.0에서 배포 스크립트를 따로 두지 않았습니다. Office의 "클라우드" 단추는 그런 호스팅이 아니면 로그인 안내만 표시합니다.
- 편집기 번들(6절)은 원본 모듈이 없어 큰 구조 변경이 어렵습니다. Vector · Press · Stage · Board는 1.2.0에서 기능을 더하지 않았습니다.
- 언어 사전은 기계 번역 비중이 커서 영어 등에서 어색한 표현이 있습니다. 한국어가 기준 언어입니다.
- 웹판에서 Pixel · Vector · Press의 "작업 공간" 보관 기능은 제공하지 않습니다(데스크톱 전용).
