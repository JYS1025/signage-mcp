# 진행 기록

## 2026-12-16 · README 표지

- [표지와 참고한 디자인](../THIRD_PARTY_NOTICES.md#readme-표지)을 정리했다. 밝은 화면에서는 주간 간판, 어두운 화면에서는 조명을 켠 간판이 보인다. 새 표지를 교체할 때는 두 이미지의 비율과 대체 문구를 함께 확인한다.
- [저장소 검사](../scripts/check-repo.mjs)에 기본 이미지와 테마별 이미지 경로 검사를 추가했다. [표시 시험](TEST_REPORT.md#테마별-배너)에서 작은 화면의 제목과 테마 전환을 확인했다.

## 2026-12-16 · GitHub 공개 준비

- [README](../README.md)에 설치 경로 두 가지, 연습 전후 이미지와 합성 규칙 검증 결과를 정리했다. 자세한 명령은 [개발 절차](DEVELOPMENT.md), 소스 변경과 공개 점검은 [기여 안내](../CONTRIBUTING.md)를 따른다.
- 설치 안내서와 예문을 [공개 문서 폴더](guides)에 두고 ZIP, 로컬 연결 정보, 개인 자료와 불필요한 QA 화면을 제외했다. 기존 배포 파일과 원본 서브모듈은 유지했다.
- [공개 검사](../scripts/check-repo.mjs)와 [보호 시험](../tests/repository.test.mjs)을 추가했다. 소스 설치, 재생성한 키트와 자료실, 두 플랫폼의 채팅 패키지, 실제 Codex CLI와 합성 대화의 결과는 [검증 기록](TEST_REPORT.md)을 본다. 실제 계정과 Adobe 문서 작업 검증은 남아 있다.

## 2026-12-16 · 설치부터 내 디자인 스킬 저장까지

- [부모님용 7쪽 안내서](guides/setup.pdf)와 [복사용 예문](guides/setup-prompts.txt)을 0.5.0 Mac과 Windows x64 ZIP에 동봉했다. 7쪽은 작업대에 놓는 요약이다. 0.4.0과 기존 프로젝트 설정은 보존했다.
- [검토 도구](../src/catalog/local-study.ts)가 비식별 PNG 사본으로 검토표를 만든다. 사용자가 직접 확인한 그림 번호와 규칙 이름으로만 묶음별 SQLite와 디자인 스킬을 저장한다. 새 대화나 새 시안에 자동 적용하지 않는다.
- [배포 시험](evidence/chat/codex-0.5.0.json)은 실제 Codex 실행기와 모의 응답을 사용했다. 합성 6건에서 4건으로 가설을 찾고 2건을 따로 검증했다. 상호 너비와 배경 밝기만 저장했다. 다음은 Windows 실기, 첫 사용성 및 직접 허락받은 비식별 실제 간판의 검토 정확도 확인이다.

## 2026-12-16 · 부모님용 코덱스 안내

- [큰 글씨 A4 안내서](guides/editing.pdf)는 1쪽에서 연습하고 2쪽에서 시험 사본을 확인한다. 처음 연결할 때는 3쪽을 먼저 본다. [복사용 문장](guides/editing-prompts.txt)도 함께 전달한다. 배포 ZIP은 그대로 유지했다.
- 로컬 MCP에서 연습 상호만 110%로 바꾼 전후 PNG를 받아 1쪽에 실었다. 적용 시 파일 0개, 취소한 계획의 재사용 거부, 치과 벽면 예제 5건 중 2장 반환, 4000 × 900 mm 시안 미리보기를 확인했다. 세 페이지의 한글·예문·연결과 표시 상태를 점검했다. 실계정 대화와 Illustrator 저장은 시험하지 않았다.

## 2026-12-16 · 기존 채팅에서 직접 작업

- 주 사용 경로를 [화면 없는 MCP](CHAT.md)로 전환했다. 이 폴더에 세 가지 프로젝트 설정이 있다. 해당 폴더를 신뢰하고 도구를 허용한 뒤 새 대화에서 시작한다. 전역 설정이나 계정은 변경하지 않았다.
- [전용 빌드](../tsconfig.chat.json)는 독립 앱, 로그인 연결 코드와 사용자 프로필을 제외한다. 기존 Illustrator 도구를 공유하고 선택·신규 계획의 로컬 그림, 20건의 합성 자료 검색과 스킬 후보 분석을 추가했다. 실제 선택 그림은 응답하지 않는다. Illustrator 승인에는 [기본 확인창](../jsx/approve.jsx)을 쓴다.
- [Mac과 Windows x64 배포본](evidence/chat/packages.json)을 만들었다. 실제 Codex와 모의 모델의 두 단계 대화, Claude Code의 MCP 연결과 agy의 설정 검사를 [구분해 기록](TEST_REPORT.md)했다. Node 22와 23에서 각 137개와 upstream 140개가 통과했다.
- 다음은 작업실의 신뢰한 채팅 폴더에서 고객 정보 없는 문자 하나로 실제 선택, 취소, 105% 사본 저장, 원본과 재열기 검증이다. Illustrator가 없는 이 기기에서는 합성 시험까지만 했다.

## 2026-12-16 · 소스 정리와 용량 관리

- 자료실·자료 검토·이력·스킬 화면을 [독립 모듈](../desktop/pages.js)로 나눴다. 메뉴와 계정 처리를 분리하고 남아 있던 개발용 API 키 호출 코드를 제거했다. 기존 키의 사용자 직접 삭제와 과거 이력 조회는 유지한다.
- [용량 관리](DEVELOPMENT.md#프로젝트-용량-관리)를 추가했다. 프로젝트는 6.48 GiB에서 1.66 GiB로 줄었다. 예전 빌드와 이전 소스는 이 작업 공간의 `.work/archive`에서 복원할 수 있다. 현재 배포본과 예제는 그대로 뒀다.
- [재검증](TEST_REPORT.md)에서 Node 22·23 각 127개, upstream 140개, Mac 실행본과 Windows ZIP 구성 검사를 통과했다. 검증용 빌드는 정리했다. 다음 배포 때 갱신한 코드로 빌드하고 Windows와 Illustrator에서 따로 확인한다.

## 2026-12-16 · 간판공방 0.4

- **사용자 요청**에 따라 [구독으로 연결](SUBSCRIPTIONS.md)하는 흐름으로 바꿨다. 개발자 키 입력·호출 모듈을 배포에서 분리했다. 기존 키는 사용하지 않으며 삭제는 사용자 선택이다.
- ChatGPT 플랜 사용과 미동의, 재동의, 한도·정책 오류와 로그아웃을 모의 시험했다. 공식 서비스에 고객 데이터나 인증 요청을 보내지 않았다. 공개 인증 메타데이터의 발급자·주소·서명 알고리즘을 대조했다.
- [Claude Desktop과 Google Antigravity](evidence/desktop/subscription-report.json)의 설치 보조, 채팅 복사, 전달 취소와 로컬 도구 왕복을 검증했다. 임시 프로필에서 MCP 클라이언트를 실행했다. 공식 앱을 실제 계정으로 연결하지 않았다.
- Node 23과 22 각각 [121개 시험](evidence/desktop/test-summary.json), upstream 140개, [Mac 사용자 흐름 10개](evidence/desktop/qa-report.json), 별도 구독 흐름 5개, [일반 화면 26개](evidence/desktop/hig-report.json)와 구독 화면 16개, [오프라인 안내서 10쪽](evidence/desktop/manual.json)을 확인했다. [Mac 실행본](evidence/desktop/release.json)과 [Windows 구성 검사](evidence/desktop/windows.json) 기록을 갱신했다. Illustrator 메뉴용 ZIP은 기존 0.3.0 그대로다.
- 다음 검증은 부모님의 OS, 실제 Illustrator 시험 도면, 해당 계정의 허용 범위, 실제 레퍼런스 수용 순서로 진행한다. 자동 연결이나 추가 과금을 전제하지 않는다.

## 2026-12-16 · 간판공방 0.3

- 첫 화면을 Illustrator 옆에 둘 수 있는 [도우미](ILLUSTRATOR_COMPANION.md)로 바꾸고 큰 창·자료실·검토 시트·비교와 계정 화면도 [Apple HIG](HIG.md)를 참고해 새로 작성했다. 연습과 실제 복사본 적용을 분리했다.
- 내장 stdio MCP 6개 도구와 외부 연결을 검증했다. 다중 선택, 계획 만료, 실제 적용 전 승인, UUID와 원본 해시, 겹침 검사, 실행 취소와 중단 시 보관, PNG 이력 검사, 승인한 자료와 스킬 연결을 추가했다. 연습용 합성 간판과 메뉴형 JSX 두 개를 포함한다.
- 시각 검토는 전송 이미지 전체를 먼저 보여주고 제한된 비교 의견만 받는다. 모델의 명령이나 제작 승인을 실행하지 않는다. 외부 AI와 실제 Illustrator는 미검증이다.
- 당시 Node 2개 버전에서 각각 107개 시험, 보완한 upstream 140개, [Mac 사용자 흐름 10개](evidence/desktop/qa-report.json), [화면 상태 26개](evidence/desktop/hig-report.json) 통과. [Mac 실행본](evidence/desktop/release.json)·[Windows x64 구성 검사](evidence/desktop/windows.json)·[메뉴용 ZIP](evidence/desktop/portable.json)을 구분했다.
- 오프라인 [안내서](evidence/desktop/52-guide.png)와 인쇄용 A4 8쪽을 만들고 모든 쪽을 다시 렌더링해 검토했다. 앱 도움말에서 안내서를 연다.

## 2026-12-15

### 간판공방 0.2

- [앱 사용 안내](DESKTOP.md)와 [자료실·스킬 처리 문서](REFERENCE_PIPELINE.md)를 추가했다. 치과·학원·병원·매장의 시험 심볼, 독립 Electron 앱과 내장 런타임으로 로컬 시안 제작, 버전 비교, 작업 간 비교와 복원을 확인했다.
- OpenAI 로컬 앱용 ChatGPT 로그인과 플랜 권한 확인, OpenAI API, Claude, Gemini 어댑터를 구현했다. 실제 계정의 로그인·요금·응답은 시험하지 않았다. 실데이터의 외부 처리는 사전 합의와 요청별 확인이 필요하다.
- [합성 20건](../examples/library/index.html)을 로컬 SQLite에 등록하고 Vision 특징 768차원과 한글 인식을 확인했다. 등록·추정·사용자 검토·활용 동의를 분리했다. 학습 후보 10개 항목과 반례, 업종별 하위 집단 탐색, 사용자 선택 승인 후 파일 저장과 적용까지 시험했다. 실제 작업 자료나 가족 스타일을 지어내지 않았다.
- 당시 프로젝트 시험 81/81, 경로 보정 MCP 복사본 140/140, 독립 앱 7개 경로 통과. 로컬 빌드와 압축 해제본의 임시 서명을 확인했다. 패키지 정보와 화면 기록은 0.3에서 갱신했다.
- 실기와 계정 접근 없이 가능한 검증을 먼저 마쳤다. 실제 고객 파일의 편집 가능성·원색·업종별 적합도, 제작용 파일과 외부 AI 처리 조건은 확인이 남았다.

### 초기 Phase 0·1의 기준 기록

- Phase 0 완료. macOS 15.2 arm64에서 Illustrator 미탐지. Adobe 앱이 필요한 Phase 1 절차는 보류 상태다. [진단 기록](evidence/doctor.json)과 [연결 시도](evidence/live-attempt.txt) 참고.
- 원본 서브모듈 v1.2.0의 `main`을 `651cd055cfd15ae5fd51ff7e9a610b1f375f87e8`에 고정했다. 원본 빌드·타입·린트는 통과했다. 미수정 원본 테스트는 133/140, POSIX 경로 패치를 적용한 복사본은 140/140이다. [감사 보고서](UPSTREAM_AUDIT.md)
- 상위 프로그램의 49개 시험이 통과했다. SDK로 원본의 실제 stdio 서버에 연결하고 어댑터는 Mock으로 사용했다. 임의 JSX, 업무 파일 E2E, 고객 데이터와 외부 모델은 사용하지 않았다.
- 서울바른치과 4,000 × 900 mm의 1/10 설계에서 로컬 OTF와 벡터 경로를 렌더링했다. 초안의 상호만 수정해 다시 평가했다. [수정 결과](../examples/dental/comparison.json)는 v002를 권장한다. v001도 유지했다.
- 2,400·1,200·400·160px PNG, 파일 무결성 검사 및 별도 복원, 오프라인 비교 화면, 실기용 ES3 조합과 모의 DOM 검사를 완료했다. [검증 보고서](TEST_REPORT.md)
- JSX 계층 검사, 서식 구간과 별색 농도, 원본 사본 준비, 합성 SQLite 검색을 시험했다. [색인 질의](evidence/retrieval.json)는 4건을 반환했다. 규칙 근거는 0건이다. [규칙 후보 스키마](../src/skills.ts)는 시뮬레이션과 승인 대기를 구분한다.

### 이어서 작업하기

1. [첫 화면](../README.md)과 [도우미 안내](ILLUSTRATOR_COMPANION.md)를 확인한다. 먼저 합성 도면에서 선택을 확인하고 [두 버전 실기 안내](ILLUSTRATOR_GUIDE.txt)로 이어간다. 개발 환경은 `corepack pnpm run verify`와 `corepack pnpm run verify:sample`로 다시 검사할 수 있다.
2. [키트](DEVELOPMENT.md#격리-시험-키트-만들기)를 사용할 때는 고객 문서가 없는 컴퓨터에서 실행한다. 같은 출력 폴더에 있던 로컬 모의 결과와 새로 생성되는 `illustrator-proof-숫자`를 구별한다.
3. 실기 결과가 오면 `node dist/src/cli.js check-proof examples/dental "실기 폴더"`로 대조하고 편집 가능성을 확인한다. 실패 원인을 기록하고 검증 조건은 근거가 확보되기 전까지 유지한다.
4. 실제 자료의 역할과 업종 확인, 업무용 제작 사양, 개인정보 처리 방식을 정한 다음 [다음 개발 순서](IMPLEMENTATION_PLAN.md)에 따라 처리한다. Apple Silicon용 실행본과 정적 확인만 한 Windows ZIP은 모두 로컬 시험판이다.
