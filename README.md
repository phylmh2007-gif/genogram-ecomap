# 한눈에 가족도 — 말로 그리는 가계도 · 생태도

> 한 문단을 말하거나 적으면 **가계도**와 **생태도**가 됩니다.
> 무료 · 무로그인 · **서버 전송 0%** · 모든 처리는 브라우저 안에서 · 워터마크 없는 PNG/SVG 저장.

- 저장소: <https://github.com/phylmh2007-gif/genogram-ecomap>
- 개인정보 처리 안내: [`privacy.html`](privacy.html)
- 라이선스: [AGPL-3.0](LICENSE)
- 공개 주소(GitHub Pages 활성화 후): `https://phylmh2007-gif.github.io/genogram-ecomap/`

![온보딩 3장](preview_onboarding.png)
![데스크톱 가계도](preview_desktop_genogram.png)
![데스크톱 생태도](preview_desktop_ecomap.png)
![모바일 390px](preview_mobile.png)

## 이 앱이 하는 일

| 기능 | 내용 |
|---|---|
| **한 창 탭 전환** | `가계도 ↔ 생태도`를 새 창 없이 상단 탭으로 즉시 전환 |
| **첫 진입 사용법 3장** | 첫 방문 시 자동 1회 표시(`localStorage`), 건너뛰기·이전·다음·시작하기, 상단 `?` 버튼으로 재열람 |
| **텍스트 입력** | 사회복지 상담에서 자주 쓰는 한국어 문장을 0원 규칙 파서로 바로 해석. 가상 예시 3종 원클릭 불러오기 |
| **음성 입력** | 브라우저 `Web Speech API`(`ko-KR`) 실시간 받아쓰기. 미지원·차단 환경에서는 “크롬·삼성 인터넷에서 직접 마이크를 쓰거나, 키보드 마이크 버튼으로 입력할 수 있어요.” 안내 |
| **무료 AI 복붙 브리지** | 긴 상담 기록을 ChatGPT·Gemini **무료 웹**에서 JSON으로 정리해 오는 프롬프트 원클릭 복사 + 붙여넣기 파싱(API 키 없음) |
| **인터랙티브 편집** | 노드·선·칩을 누르면 편집 시트(데스크톱은 오른쪽, 모바일은 아래 시트)에서 이름·성별·나이·사망·주양육·중심·메모와 관계(혼인·이혼·별거·동거 / 친밀·지지·갈등·단절·소원 / 지지 강도 7단계)를 수정·추가·삭제. 변경 즉시 SVG 재렌더 + `localStorage` 자동 저장 + 되돌리기(최대 25단계) |
| **저장·내보내기** | **PNG (2x 고해상도, 흰/세이지 배경, 워터마크 0%)**, **SVG (한글 글꼴 내장)**, **JSON 백업/불러오기**, **텍스트 요약 복사**(AI 행정실·문서 붙여넣기용) |
| **반응형·접근성** | 데스크톱(1280px↑) 좌측 입력 패널 + 우측 도표 캔버스 / 모바일(390px) 세로 스택·아래 시트, 가로 스크롤 0건, 키보드 포커스 링, `aria-label` |

## 개인정보·안전 원칙

- **서버 전송 0%** — 계정·서버·데이터베이스가 없습니다. 파싱·배치·렌더·파일 생성이 모두 브라우저에서 실행됩니다.
- **로컬 저장만** — 입력 문단과 도표는 이 브라우저의 `localStorage`에만 저장됩니다. 초기화 버튼 또는 브라우저 사이트 데이터 삭제로 언제든 지울 수 있습니다.
- **실명·개인정보 금지** — 예시 3종은 모두 가상 사례입니다. 화면과 프롬프트에도 “실명 대신 가명·관계만” 안내를 넣었습니다.
- **무료 AI 브리지** — 프롬프트를 **복사**해 사용자가 직접 무료 AI에 붙여넣는 방식이라, 앱이 외부 AI로 자동 전송하지 않습니다. 개인정보를 뺀 가명 기록만 넣도록 프롬프트 첫 줄에 지시문이 들어 있습니다.
- **외부 CDN·분석·광고 없음** — 필요한 파일은 같은 사이트에서만 불러옵니다. 글꼴도 함께 배포합니다.

## 파일 구성

```
genogram-ecomap/
├── index.html              앱 본체 (한 창 · 가계도/생태도 탭 · 온보딩 모달 포함)
├── styles.css              2026·2027 트렌드 색감 디자인 시스템, 반응형(1440/900/390)
├── app.js                  상태·편집·저장·내보내기·음성·온보딩 UI 로직
├── parser.js               한국어 규칙 파서 (역할·관계·자원 추출, AI JSON 브리지, 요약문)
├── speech.js               음성 입력(Web Speech API) 결과 병합 — 안드로이드 크롬 누적·중복 onresult 제거
├── renderer.js             데이터 모델 → Schematex DSL → SVG + 테마/선택/한부모 처리
├── privacy.html            개인정보 처리 안내
├── manifest.webmanifest    PWA 매니페스트
├── icons/icon-192.png, icon-512.png
├── fonts/PretendardVariable.woff2 (+ OFL.txt)   글꼴 로컬 번들 (SIL OFL 1.1)
├── vendor/
│   ├── schematex.genogram.min.js   Schematex 1.2.0 genogram 모듈 IIFE 번들 (100 KB)
│   ├── schematex.ecomap.min.js     Schematex 1.2.0 ecomap 모듈 IIFE 번들 (35 KB)
│   └── README.md                   번들 방법·라이선스 안내
├── tests/
│   ├── parser.test.mjs      파서 단위 테스트 30개 (사망·이혼·재혼·조손·한부모·생태도·AI JSON·구어체 등)
│   ├── speech.test.mjs      음성 결과 병합 테스트 10개 (안드로이드 크롬 중복 onresult 시뮬레이션)
│   └── renderer.test.mjs    렌더러 DSL/raw SVG 테스트 8개
├── preview_onboarding.png       Playwright 2x 검수 스크린샷 (첫 진입 3장)
├── preview_desktop_genogram.png Playwright 2x 검수 스크린샷 (데스크톱 가계도)
├── preview_desktop_ecomap.png   Playwright 2x 검수 스크린샷 (데스크톱 생태도)
├── preview_mobile.png           Playwright 2x 검수 스크린샷 (모바일 390px)
├── LICENSE                 AGPL-3.0 전문 (Schematex 및 파생 저작물)
└── README.md
```

## 오픈소스 · 라이선스

- **도표 엔진: [Schematex](https://schematex.js.org) 1.2.0 — AGPL-3.0-only**
  - npm `schematex@1.2.0`의 `genogram`·`ecomap` 모듈을 esbuild로 IIFE 번들해 `vendor/`에 포함했습니다(원본 코드 수정 없음, 오프라인 100% 동작).
  - 라이선스 전문은 루트 [`LICENSE`](LICENSE), 번들 방법은 [`vendor/README.md`](vendor/README.md).
  - 이 앱은 AGPL-3.0에 따라 전체 소스를 공개하며, 화면 푸터와 `privacy.html`에 오픈소스·소스코드 링크를 넣었습니다.
- **글꼴: [Pretendard](https://github.com/orioncactus/pretendard)** — SIL Open Font License 1.1 (`fonts/OFL.txt`).
- 그 외 런타임 의존성 0개. 빌드 도구 없이 정적 파일만으로 동작합니다.

## 로컬 실행 · 배포

```bash
# 로컬 정적 서버 (예: Python)
cd genogram-ecomap && python3 -m http.server 8080
# 브라우저에서 http://localhost:8080/index.html
```

`index.html`을 파일로 직접 열어도(`file://`) 대부분 동작하지만, PNG 저장 시 글꼴 내장(`fetch`)과 클립보드 복사가 브라우저 보안 정책에 막힐 수 있어 **로컬 서버나 GitHub Pages** 사용을 권장합니다.

**GitHub Pages 활성화** (저장소 관리자만 가능):

1. <https://github.com/phylmh2007-gif/genogram-ecomap/settings/pages>
2. *Build and deployment* → Source: **Deploy from a branch**, Branch: **main** / **/(root)** → Save
3. 잠시 후 `https://phylmh2007-gif.github.io/genogram-ecomap/` 공개

## 테스트

Node.js 18+ 에서 실행합니다.

```bash
node tests/parser.test.mjs     # 파서 30개 사례
node tests/speech.test.mjs     # 음성 병합 10개 사례
node tests/renderer.test.mjs   # 렌더러 8개 사례 (Schematex 번들 사용)
```

- 파서 테스트는 기준 연도(`{ nowYear: 2026 }`)를 넣어 나이 계산이 실행 시점에 흔들리지 않게 했습니다.
- Playwright(Chromium) 실제 로컬 서버 검수 결과: **데스크톱·모바일 69개 항목 통과, 콘솔 에러 0건, 가로 스크롤 0건**. 스크린샷 4장이 이 저장소의 `preview_*.png`입니다.

## 한국어 파서가 알아듣는 것

- **역할**: 조부·조모·외조부·외조모, 부(아버지·아빠·부친), 모(어머니·엄마·모친), 새어머니/계모, 새아버지/계부, 본인(아동·내담자·클라이언트), 형·오빠·누나·언니·남동생·여동생·동생, 배우자·남편·아내, 아들·딸, 삼촌·이모·고모, 손자·손녀, 며느리·사위, 부모(부·모 동시)
- **표기 변형**: `부(52)`, `본인(남, 17, 중심)`, `어머니(여, 50세)`, `아버지 52세`, `남동생(2009년생)`, `(남 17)`
- **짧은 구어체**: “부모 이혼 외조모와 생활”, “부모 별거 조모와 거주”, “부모 이혼 외할머니랑 삼”, “할머니랑 삼”, “친할머니와 함께 삼”, “조손가정”, “한부모” → 본인을 자동 생성해 중심 인물로 두고, 이혼·별거·재혼·사망 관계와 조부모 세대·동거(메모 “동거”)를 연결
- **상태**: 사망·별세·고인·작고·돌아가심 / 주양육·양육·보호자 / 중심·인덱스 / 동거·함께 살·같이 살·생활·거주·삼 / 독립·분가·중학생 등 메모
- **구조 관계**: 이혼·별거·재혼·결혼·혼인·동거 (연도 포함: “2019년 이혼” → `이혼 2019`), 조부모→부·외조부모→모, 부모→본인·형제, 배우자, 새어머니(부의 재혼), 삼촌·고모(부의 형제), 이모(모의 형제), 아들·딸, 한쪽 부모만 언급된 양육 관계
- **정서 관계**: 밀착·친밀·가까움·신뢰 / 지지·버팀목 / 갈등·대립·불화·폭력·학대 / 단절·연락두절·왕래 없음·끊김 / 소원·서먹·거리감
- **생태도 자원**: 학교·학교 상담실·위클래스·상담실·학원·방과후, 지역아동센터·복지관·아동보호전문기관·정신건강복지센터, 병원·의원·보건소, 경찰·파출소·법원, 주민센터·행정복지센터, 교회·성당, 친구·또래·이웃, 직장·회사·아르바이트
- **강도**: 도움·지지·강함 / 보통·연계·이용·다니 / 보통 / 약함·거의 없음 / 스트레스·부담 / 갈등·대립 / 단절·끊김 (괄호 안 단어 우선, 없으면 뒤 문맥)

## AI 복붙 브리지 형식

“프롬프트 복사” 버튼이 아래 스키마를 요청하는 프롬프트를 클립보드에 넣습니다. ChatGPT·Gemini 무료 웹에서 상담 기록(가명 처리)과 함께 보내고, 받은 JSON을 앱의 **AI 결과 붙여넣기** 모드에 붙여넣으면 됩니다. 한국어 키/값(`이름`, `성별: "남"`, `type: "이혼"`, `tie: "도움"` 등)도 자동으로 정규화합니다.

```json
{
  "title": "가상 사례",
  "people": [
    {"name": "본인", "sex": "male | female | unknown", "age": 17, "deceased": false, "caregiver": false, "index": true, "note": "중심 인물"}
  ],
  "unions": [
    {"a": "부", "b": "모", "type": "married | divorced | separated | cohabiting", "label": "이혼 2019", "children": ["본인", "형"]}
  ],
  "bonds": [
    {"from": "본인", "to": "부", "type": "close | support | conflict | cutoff | distant", "label": "갈등"}
  ],
  "resources": [
    {"name": "학교 상담실", "category": "education | community | health | mental-health | legal | government | work | religion | friends | other", "tie": "strong | moderate | normal | weak | stressful | conflictual | broken", "label": "도움"}
  ]
}
```

- `unions`의 `b`가 `null`이면 “한쪽 부모만 있는 양육 관계”로 그립니다.
- 없는 인물을 가리키는 관계는 조용히 건너뛰지 않고 화면에 경고를 남깁니다.

## 알려진 제약

- **Schematex 문법의 한계** — 부모-자녀 연결은 Schematex가 “부부(짝) 선 아래 자녀 들여쓰기”로만 표현합니다. 그래서 한쪽 부모만 있는 가계도는 빈 짝(phantom) 노드를 만들어 선을 그린 뒤 그 노드를 숨겨 “한쪽 부모 양육선”으로 보이게 했습니다(예시 1의 조모 → 부). 유기적으로 조부모만 있고 부모가 전혀 언급되지 않은 문장은 조부모와 본인이 같은 세대(최상단)에 놓일 수 있습니다 — 부·모를 한 줄이라도 적어 주시면 세대가 정확히 나뉩니다.
- **손자·손녀** — 아들·딸이 함께 언급되면 그 아래 세대에 놓이지만, 부모 세대가 생략된 “할머니와 손자”만의 문장은 손자를 조부모 바로 아래 세대로 연결합니다(메모 “손자녀”).
- **음성 입력** — 브라우저 `Web Speech API` 지원이 필요합니다(크롬·삼성 인터넷 등). 카카오톡·인스타그램 등 인앱 브라우저에서는 마이크가 막히므로 키보드의 음성 입력(마이크 키)을 쓰거나 외부 브라우저로 열어 주세요. 안드로이드 크롬이 onresult에 누적·중복 문장을 반복해 보내도 `speech.js`가 매번 0번부터 새로 조립해 한 문장으로 정리합니다.
- **PNG 저장과 글꼴** — PNG/SVG에 Pretendard 글꼴을 data URI로 내장합니다(파일당 약 +2.7 MB). `file://`로 열었을 때는 `fetch`가 막혀 시스템 글꼴로 대체됩니다(동작은 그대로).
- **아주 큰 가족** — Schematex 자동 배치는 수십 명 규모까지는 버티지만, 노드가 25명을 넘으면 도표가 넓어져 “맞춤” 배율이 낮아집니다.
- **진단·평가 도구 아님** — 사회복지·상담 현장에서 가계도·생태도 초안을 빠르게 정리하는 보조 도구입니다. 최종 기록은 담당자가 확인해 주세요.
