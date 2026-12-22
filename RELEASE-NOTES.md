런처와 모든 프로그램(Pixel · Vector · Press · Cut · Stage · Board · Writer · Calc · Impress)이 들어 있는 무설치 합본입니다. 운영체제에 맞는 ZIP 하나만 받으면 됩니다.

| 운영체제 | 파일 | 실행 |
| --- | --- | --- |
| Windows 10 이상 (x64) | `Lucid-Studio-1.3.0-Windows-x64.zip` | 압축을 모두 풀고 `Lucid Studio.exe` |
| macOS 13 이상 (Apple Silicon) | `Lucid-Studio-1.3.0-macOS-arm64.zip` | `Lucid Studio.app` 을 처음 한 번 Control-클릭 → 열기 |
| macOS 13 이상 (Intel) | `Lucid-Studio-1.3.0-macOS-x64.zip` | 위와 같음 |
| Linux x64 / ARM64 | `Lucid-Studio-1.3.0-Linux-x64.zip`, `Lucid-Studio-1.3.0-Linux-arm64.zip` | 폴더 안의 `./lucid-studio` |
| 통합 소스 | `Lucid-Studio-1.3.0-Source.zip` | `python3 scripts/build.py all` |
| 제3자 소스 | `Third-Party-Source-FFmpeg-6.1.1.tar.xz`, `Third-Party-Source-MuPDF-1.28.1.tar.gz` | GPL · AGPL 구성 요소의 전체 소스 |

서명 · 공증을 받지 않은 빌드입니다. Windows SmartScreen에서는 "추가 정보 → 실행"을 선택하고, macOS에서 열리지 않으면 터미널에서 `xattr -cr "Lucid Studio.app"` 을 실행한 뒤 다시 여세요. 파일 검증값은 `SHA256SUMS.txt`에 있습니다.

## 1.3.0에서 바뀐 것 (Writer PDF)

- 머리말 · 꼬리말을 새로 만들었습니다. 컴퓨터에 설치된 글꼴 선택, 글자 크기, 여백(pt), 왼쪽 · 가운데 · 오른쪽 위치별 개별 설정, 날짜 24종 · 쪽 번호 9종, 시작 번호, 전체 · 일부 · 홀수 · 짝수쪽 범위, 미리보기를 지원합니다. 다른 PDF 프로그램이 넣은 머리말도 바꾸거나 지울 수 있습니다.
- 워터마크: 글자 · 그림 · PDF, 글꼴, 회전 · 대각선, 위치 · 이동, 불투명도, 화면/출력 표시, 쪽 범위, 여러 개 넣기와 편집.
- 새 도구: 링크, 스탬프, 파일 첨부, 화면 캡처, 영역 형광펜, 물결 밑줄, 목차 편집, 주석 내보내기 · 가져오기 · 맞춤 · 속성, 양식 데이터(XFDF), 개인정보 찾아 지우기, 암호 · 권한 설정, 파일 크기 줄이기, HTML 저장, 글꼴 목록, 레이어, 인쇄, 연속 · 두 쪽 · 슬라이드 보기, 쪽 목록 패널.
- 저장한 뒤 실행 취소하면 페이지 내용이 사라질 수 있던 문제와 형광펜 색이 탁하게 보이던 문제를 고쳤습니다.

확인 범위: 웹판은 Linux의 Chromium에서 새 PDF 기능을 직접 조작해 확인했습니다. Windows · macOS 실기기 실행과 실제 프린터 출력은 확인하지 못했습니다. 설치된 글꼴 목록은 Chrome · Edge와 데스크톱판에서 제공되며, Firefox · Safari에서는 글꼴 파일을 불러와 씁니다.

## 1.2.0에서 바뀐 것

- Create(AI 생성)와 작업 큐, 외부 AI 공급자 연동을 모두 제거했습니다.
- macOS(Apple Silicon · Intel)와 Linux(x64 · ARM64) 합본을 추가했습니다.
- 웹 런처에 운영체제별 다운로드 화면을 넣었습니다. 예전 단독 배포물(Lucid Suite · Lucid Office · Lucid Writer)과 편집기 안의 다운로드 창은 없앴습니다.
- 글꼴을 SIL OFL 글꼴로 정리했습니다(화면 글꼴: Pretendard, 나눔고딕코딩).
- Writer PDF: 페이지 정리 · 추출 · 나누기 · 넣기, 이미지↔페이지, 머리말 · 꼬리말, 워터마크, 책갈피, 문구 찾아 지우기, 주석 목록, 첨부 파일, 주석 · 양식 병합, 문서 정보 지우기.
- Calc: 선택 영역 통계 · 내보내기(CSV/TSV/JSON/Markdown) · 중복 행 제거. Impress: 개요 내보내기, 슬라이드 PNG 저장.
- Cut: WebVTT 자막, 마커 CSV, Lift/Extract, 클립 넛지, 애니메이션 프리셋. Pixel: 비네트 · 색온도/틴트 · 솔라라이즈.
- Calc · Impress가 시작되지 않던 문제를 고쳤습니다.
- 통합 소스를 한 벌 구조로 정리했습니다(중복 사본 · 지난 검증 기록 제거).
- 런처의 영어 · 독일어 · 프랑스어 · 스페인어 · 일본어 · 중국어 화면에 남아 있던 한국어 문구를 모두 번역했습니다(12월 2일 재게시분).
- Writer(HWP) 툴바와 메뉴 아이콘을 Lucid Studio가 직접 그린 아이콘으로 모두 바꿨습니다. 글자로만 표시되던 문단 번호 · 글머리표 · 회전 · 대칭 · 이력 관리 · 문서 비교 · 쪽 번호 등 18개 단추에도 아이콘을 넣었습니다(12월 5일 재게시분).
- 줄바꿈된 툴바 이름이 조각별로 잘못 번역되던 문제를 고쳤습니다(예: 영어 "Cut", "Formatting Marks"). 6개 언어의 툴바 이름 오역과 글자 서식 단추 견본을 바로잡았습니다(12월 5일 재게시분).
- 오픈소스 고지를 정리했습니다: Stage · Board 고지 파일 추가, Office 고지와 소스 안내를 1.2.0 기준으로 갱신, FFmpeg 라이선스 표기 정정(LGPL-3.0), macOS FFmpeg 소스 제공 약속 추가, FFmpeg 6.1.1과 MuPDF 1.28.1 전체 소스를 릴리스에 함께 게시(12월 5일 재게시분).

확인 범위: Linux x64에서 런처와 9개 프로그램의 기동과 새 기능을 확인했습니다. Windows · macOS 실기기 실행은 확인하지 못했습니다.
