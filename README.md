# Lucid Studio 1.2.0

런처 하나로 여는 무설치 통합 프로그램입니다. Windows · macOS · Linux 데스크톱판과 웹판이 같은 소스에서 만들어집니다.

| 묶음 | 프로그램 | 하는 일 | 주요 형식 |
| --- | --- | --- | --- |
| Studio | **Pixel** | 이미지 · 레이어 · 보정 | LPX, PSD/PSB 가져오기, PNG, JPEG, WebP |
| Studio | **Vector** | 패스 · 아트보드 | LVX, SVG, PDF 호환 AI, EPS(제한적) |
| Studio | **Press** | 페이지 조판 · 출판물 | LPD, IDML, PDF/EPUB 내보내기 |
| Studio | **Cut** | 영상 · 오디오 타임라인 편집 | LCUT, MP4/MOV/WebM, WAV/MP3, SRT/WebVTT, FCP XML, EDL |
| Studio | **Stage** | 3D 장면 · 포즈 · 카메라 · 렌더 | LSTAGE, GLB/glTF, OBJ, FBX, STL, PLY |
| Studio | **Board** | 무드보드 · 스토리보드 | LBOARD, PNG, 영상 |
| Office | **Writer** | 문서 · PDF | HWP/HWPX, DOCX/DOC/ODT/RTF, PDF |
| Office | **Calc** | 스프레드시트 | XLSX/XLS/ODS/CSV |
| Office | **Impress** | 프레젠테이션 | PPTX/PPT/ODP |

AI 생성 기능은 들어 있지 않습니다. 모든 편집은 기기 안에서 이루어집니다.

## 받기

[릴리스 페이지](https://github.com/WingedhussarYG/Hyeonjin-Jeong/releases/tag/lucid-studio-1.2.0)와 [웹 런처](https://wingedhussaryg.github.io/Hyeonjin-Jeong/)의 **다운로드** 화면에서 운영체제별 합본을 받습니다. 한 파일에 런처와 모든 프로그램이 들어 있습니다.

| 운영체제 | 파일 | 실행 |
| --- | --- | --- |
| Windows 10 이상 (x64) | `Lucid-Studio-1.2.0-Windows-x64.zip` | 압축을 모두 풀고 `Lucid Studio.exe` |
| macOS 13 이상 (Apple Silicon) | `Lucid-Studio-1.2.0-macOS-arm64.zip` | `Lucid Studio.app` 을 처음 한 번 Control-클릭 → 열기 |
| macOS 13 이상 (Intel) | `Lucid-Studio-1.2.0-macOS-x64.zip` | 위와 같음 |
| Linux (x64 / ARM64, glibc) | `Lucid-Studio-1.2.0-Linux-x64.zip`, `…-Linux-arm64.zip` | 폴더 안의 `./lucid-studio` |

서명 · 공증을 받지 않은 빌드입니다. Windows SmartScreen에서는 "추가 정보 → 실행", macOS에서 열리지 않으면 `xattr -cr "Lucid Studio.app"` 뒤 다시 여세요. 체크섬은 릴리스의 `SHA256SUMS.txt`에 있습니다.

## 소스에서 만들기

Python 3.11 이상과(웹 미리보기 · Windows 아이콘 단계에는) Node.js 18 이상이 필요합니다.

```bash
python3 scripts/build.py web                    # dist/web  (정적 웹판)
node scripts/preview.mjs --port 3000            # http://localhost:3000/ 에서 확인
python3 scripts/build.py desktop -p linux-x64   # dist/Lucid-Studio-1.2.0-Linux-x64.zip
python3 scripts/build.py all                    # 전 플랫폼 + 웹 + 소스 ZIP + SHA256SUMS.txt
```

데스크톱 빌드는 Electron · FFmpeg · (macOS용) 서명 도구를 고정된 주소에서 받아 SHA-256을 확인한 뒤 `.cache/`에 보관합니다. 다섯 플랫폼 모두 Linux 한 대에서 만들 수 있습니다.

구조, 프로그램별 수정 방법, 배포 절차, 알려진 한계는 [HANDOFF.md](https://github.com/WingedhussarYG/Hyeonjin-Jeong/blob/lucid-studio/HANDOFF.md)에 정리했습니다.

## 다음 버전에서 바뀌는 것 (Writer PDF)

- 머리말 · 꼬리말을 새로 만들었습니다. 컴퓨터에 설치된 글꼴 선택, 글자 크기, 여백(pt), 왼쪽 · 가운데 · 오른쪽 위치별 개별 설정, 날짜 24종 · 쪽 번호 9종, 시작 번호, 전체 · 일부 · 홀수 · 짝수쪽 범위, 미리보기를 지원합니다. 다른 PDF 프로그램이 넣은 머리말도 바꾸거나 지울 수 있습니다.
- 워터마크: 글자 · 그림 · PDF, 글꼴, 회전 · 대각선, 위치 · 이동, 불투명도, 화면/출력 표시, 쪽 범위, 여러 개 넣기와 편집.
- 새 도구: 링크, 스탬프, 파일 첨부, 화면 캡처, 영역 형광펜, 물결 밑줄, 목차 편집, 주석 내보내기 · 가져오기 · 맞춤 · 속성, 양식 데이터(XFDF), 개인정보 찾아 지우기, 암호 · 권한 설정, 파일 크기 줄이기, HTML 저장, 글꼴 목록, 레이어, 인쇄, 연속 · 두 쪽 · 슬라이드 보기, 쪽 목록 패널.
- 저장한 뒤 실행 취소하면 페이지 내용이 사라질 수 있던 문제와 형광펜 색이 탁하게 보이던 문제를 고쳤습니다.

## 1.2.0에서 바뀐 것

- Create(AI 생성), 작업 큐, 외부 AI 공급자 연동을 모두 제거했습니다. Studio와 Office만 남습니다.
- 소스의 중복 사본을 하나로 합쳤습니다(편집기 · Office · 런처 · 언어 자원 각 1벌). 데스크톱과 웹이 같은 파일을 씁니다.
- 예전 단독 배포물(Lucid Suite, Lucid Office, Lucid Writer)과 그 다운로드 창 · 링크를 없앴습니다. 다운로드는 런처의 다운로드 화면과 GitHub 릴리스에서만 제공합니다.
- 글꼴을 SIL OFL 글꼴로 정리했습니다. 화면 글꼴은 Pretendard · 나눔고딕코딩이며, OFL이 아닌 글꼴 파일은 뺐습니다.
- Writer(PDF): 페이지 정리(순서 · 회전 · 삭제), 추출, 나누기, 다른 PDF에서 넣기, 이미지↔페이지, 머리말 · 꼬리말, 워터마크, 책갈피, 문구 찾아 지우기, 주석 목록, 첨부 파일, 주석 · 양식 병합, 문서 정보 지우기.
- Calc: 선택 영역 통계, CSV/TSV/JSON/Markdown 내보내기, 중복 행 제거, 자동 합계 · 채우기 단추. Impress: 개요 내보내기, 슬라이드 PNG 저장.
- Cut: WebVTT 자막, 마커 CSV, Lift/Extract, 클립 넛지, 애니메이션 프리셋. Pixel: 비네트, 색온도/틴트, 솔라라이즈 보정.
- Calc · Impress가 언어팩 스크립트를 찾지 못해 시작에 실패하던 문제를 고쳤습니다.
- macOS · Linux 합본을 추가했고, 웹 런처에 운영체제별 다운로드 화면을 넣었습니다.
- 런처는 7개 언어 모두 선택한 언어로만 표시됩니다(한국어 문구가 남지 않도록 사전 보강).

## 라이선스

| 대상 | 라이선스 |
| --- | --- |
| 런처 · 라이브러리 · Stage · Board · 데스크톱/웹 호스트 · 빌드 스크립트 | AGPL-3.0-or-later ([LICENSE](https://github.com/WingedhussarYG/Hyeonjin-Jeong/blob/lucid-studio/LICENSE)) |
| Office 프로그램 Writer · Calc · Impress (Writer 툴바 아이콘 포함) | AGPL-3.0-or-later |
| Studio 편집기 Pixel · Vector · Press · Cut | MIT ([Lucid-Suite-LICENSE.txt](https://github.com/WingedhussarYG/Hyeonjin-Jeong/blob/lucid-studio/licenses/Lucid-Suite-LICENSE.txt)) |
| 포함된 제3자 구성 요소 (rhwp, LibreOffice/ZetaOffice, MuPDF, FFmpeg, three.js, Mediabunny, 글꼴 등) | 각자의 라이선스 |

전체 고지는 [licenses/THIRD-PARTY-NOTICES.md](https://github.com/WingedhussarYG/Hyeonjin-Jeong/blob/lucid-studio/licenses/THIRD-PARTY-NOTICES.md)에 있습니다. 웹판에서는 `/studio/licenses/`, 데스크톱판에서는 `resources/app/licenses` 폴더에서 볼 수 있습니다. GPL · AGPL 구성 요소(FFmpeg 6.1.1 macOS판, MuPDF 1.28.1)의 전체 소스는 릴리스에 `Third-Party-Source-*` 파일로 함께 올립니다.
