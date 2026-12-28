# 실행과 검증 보고서

2026-12-15~28, macOS 15.2 (24C101) arm64. **Phase 0 완료. Phase 1의 로컬 모의 경로 통과. Adobe Illustrator 실기 경로는 Blocked.** 업무 문서, 실제 고객 사례, 외부 모델은 사용하지 않았다. 이 보고서는 생성 결과에 대한 인쇄 승인이 아니다.

## 2026-12-28 · 0.8.0의 기존 Chat 업데이트

[업데이트 안내](UPDATE.md) · [합성 설치 시험](../tests/update.test.mjs) · [설치본 전환 기록](evidence/chat/update-0.8.0.json) · [Mac·Windows 배포 해시](evidence/chat/packages-0.8.0.json)

- **실제 로컬 MCP**. Apple Silicon Mac에서 GitHub 0.6.0·0.7.0의 고정 커밋 두 개를 각각 빌드했다. 보관 중인 Mac ZIP 0.5.0·0.6.0·0.7.0 세 개도 검증 후 임시 설치했다. 다섯 경우 모두 새 ZIP의 실제 실행 파일로 교체 전후 MCP 검사를 마쳤다. 설치가 같은 Chat을 사용하고 References 폴더 식별자와 파일 경로·내용·권한의 해시가 전환 전후 동일했다. 재설치 요청은 변경 없이 끝났다. 이 시험은 GitHub 응답 대신 로컬에 검증한 ZIP을 전달한다.
- **저장된 학습 결과**. 0.6.0 소스판과 0.7.0 ZIP에서 각각 합성 PNG 6장으로 상호 너비, 배경 밝기, 시각 기준 1개를 저장했다. 수정 채택 3건 뒤 반려와 철회도 기록했다. 업데이트 후 새 합성 주문에서 이전 폴더의 측정·시각 비교와 로고 크기 91% 추천을 확인했다. 추천은 적용하지 않았다.
- **모의 장애**. 설치 검증 전후 강제 실패, 다운로드 중단, 체크섬과 실행 파일 불일치, 사용자 파일 변경, 동시 설치, 중단 복구와 이전 실행 폴더 정리를 시험했다. 임의의 URL, 잘못된 리디렉션, 중복 경로와 경로 이탈을 거부했다. HTTP 응답은 합성했다.
- **Codex CLI 0.180.0**. [GitHub 설치](evidence/chat/codex-github.json)와 [Mac ZIP](evidence/chat/codex-0.8.0.json)에서 도구 11개, 오프라인 상태 조회, URL 인수 거부, 30턴의 모의 대화, PNG·PDF 학습과 첫 시안 대조를 검사했다. 실제 계정, 고객 파일과 외부 모델을 쓰지 않았다. Windows x64 ZIP은 구조와 PE 검증만 완료했다. 실제 Illustrator, Windows 실행과 Mac 공증은 미검증이다.
- `corepack pnpm run verify`의 프로젝트 시험 212건과 격리한 upstream 시험 140건이 통과했다. 인쇄용 10쪽·휴대폰용 20쪽·편집용 3쪽 안내서의 설치 문장과 링크를 검사하고 바뀐 6쪽은 Poppler로 렌더링해 확인했다.

## 2026-12-28 · 학습판 0.7.0의 AI·PDF 사본 검토

[사용 순서](AI_REFERENCES.md) · [도면 보관 범위](REFERENCE_PIPELINE.md) · [소스 설치 검증](evidence/chat/codex-github-0.7.0.json) · [압축본 검증](evidence/chat/codex-0.7.0.json) · [두 ZIP의 SHA-256](evidence/chat/packages-0.7.0.json)

**실제 .ai 파일 호환성**과 **Illustrator를 실행하는 객체 검사**를 구분했다. 첫 번째는 [공개 시험 도면 6개](evidence/chat/ai-inputs-0.7.0.json)의 복사본으로 시험했다. 이 Mac에 Illustrator가 없어 두 번째는 모의 DOM에서만 실행했다. 개인 자료, 제작용 도면, 실제 고객이나 외부 모델 호출은 없었다.

| 시험 | 결과 |
| --- | --- |
| [그라디언트 도구 시험](https://github.com/carloscabo/gradient-matrix-generator-illustrator/blob/6b5297b51a688bc2c4cd574250960e85b6a52722/test.ai) / [문자 추출 시험](https://github.com/Zujaj/Text-Extraction-From-Adobe-Illustrator---Photoshop-To-Notepad/blob/6b61e2fc91a6cba02edc0fc4cf9c3122c0d48f04/Test.ai) | Mac Illustrator CC 2017과 Windows Illustrator 25.4가 저장한 PDF 호환 .ai 2개에서 3면을 렌더링했다. 면별 문자 구간은 4·12·11개, 경로 명령은 9·2·1개다. PDF.js·Canvas 결과와 Poppler 렌더링을 육안 대조했다. 배치와 문자는 대응했고 색 차이가 있었다. 세 면 모두 세로형이어서 간판 규칙 대상에서는 제외했다. |
| [ai2html 시험 도면](https://github.com/newsdev/ai2html/tree/c73437878fcd6b8f2335ea2edf3b5e21ab757513/sample%20files) | PDF 헤더가 있지만 실제 그림 없이 저장 안내 페이지만 있는 .ai 4개를 제외했다. Mac ZIP의 `format=ai`로 앞선 두 파일과 함께 읽어 3면 비율 제외와 4건 호환 제외, `insufficient`, 검토 DB 미생성, 입력 해시 불변을 확인했다. 예제 원본과 렌더링은 저장소나 ZIP에 넣지 않았다. |
| 저장 중단 | [Apache Tika의 Illustrator PDF 시험 자료](https://github.com/apache/tika/blob/a3bcbca7924abb6cd74ee0159d85c505b130dbf5/tika-parsers/tika-parsers-standard/tika-parsers-standard-modules/tika-parser-pdf-module/src/test/resources/test-documents/testPDF_AdobeIllustrator.pdf)는 마지막 교차 참조·종료 표식이 없어도 복구 렌더링이 됐다. 출력면 검토에 헤더·끝 표식·참조 위치 검사를 더하고 해당 자료와 [PostScript 시험 자료](https://github.com/apache/tika/blob/a3bcbca7924abb6cd74ee0159d85c505b130dbf5/tika-parsers/tika-parsers-standard/tika-parsers-standard-integration-tests/src/test/resources/test-documents/testAI_PS.ai)의 제외를 재확인했다. 보이지 않는 OCR·클리핑 모드가 있는 면에서도 문자 규칙을 보류한다. |
| [한글 합성 시험](../scripts/artwork-fixtures.mjs) | 1,000 × 225pt 그림 6개에서 상호 글꼴, 120pt / 225pt = 53.3%, 상호 너비를 저장했다. 첫 시안과 비교하고 원본 해시 불변을 확인했다. [검토표 한 칸](evidence/chat/artwork-output.png)의 오른쪽 48%는 화면에 보이는 영역 높이다. 원래 편집성을 판정한 수치가 아니다. |
| [가상 .AI 파일명과 다중 면](../tests/artwork.test.mjs) | 시험 중에만 파일시스템 응답을 격리해 한글 합성 PDF를 .AI 입력으로 읽었다. 가짜 AI 저장은 하지 않았다. 파일 하나의 여섯 면은 한 근거로 처리했다. 세 면 중 두 번째를 골랐을 때 승인한 면만 DB·후보 번호·이미지 분석에 썼다. 구조 변경 후 비교도 차단했다. |
| [Illustrator 모의 시험](../tests/artwork-dom.test.mjs) | 실제 조립한 JSX를 메모리 DOM에서 실행했다. 다중 탭 순서 대조, 활성 아트보드, 레이어·그룹·색·글꼴·자간, 원문·경로 미반환, 취소·다른 문서·변경·링크·만료 차단과 원본 불변을 확인했다. 실제 Adobe 연결, 글꼴 대체와 아트보드 내보내기는 미검증이다. |

**실행 기록** · Node 23.10.0, pnpm 10.18.0, 배포용 Node 24.24.0. 샌드박스에서 로컬 통신·Mac Vision에 의존한 시험 15건이 실패해 권한을 받아 격리된 시험으로 다시 실행했다.

- `corepack pnpm run verify`로 자체 202건과 upstream 단위 시험 140건이 통과했다. 도면 관련 13건이 포함된다. 열린 문서를 닫는 upstream 실기 시험은 실행하지 않았다.
- `verify:github`와 `verify:learning`은 격리된 소스 설치와 압축 해제한 Mac에서 각각 도구 10개, `png/ai/pdf/illustrator` 입력 스키마, Codex CLI 30턴 모의 응답과 별도의 합성 PDF 검토·저장·비교를 확인했다. 외부 모델 호출은 0건이다. `verify:vision`은 이미지 126회 인코딩, 네트워크 요청 0회로 [기존 시험](evidence/chat/learning-0.6.0.json)과 결과가 일치했다.
- Mac·Windows ZIP을 새로 만들고 양쪽 CRC, SHA-256, 문서 일치, 임시 자료·개인 파일·연결 설정 제외를 검사했다. `deliverables`의 두 최종 ZIP으로 `verify:learning`을 다시 실행해 동일한 결과를 얻었다. Windows는 파일·PE 검사까지만 했다. Mac 공증은 미검증이다.
- `verify:codex`와 이전 0.5.0의 `verify:chat`, `verify:repo`, `verify:sample`, `format:check`와 `git diff --check`가 통과했다. 인쇄용 10쪽과 휴대폰용 20쪽의 변경 페이지를 렌더링해 확인했다. 링크 28개와 48개, 편집용 3쪽의 설치 문장과 첫 질문을 검사했다. 기존 0.5.0·0.6.0 ZIP은 변경하지 않았다.

## GitHub 설치와 안내서

2026-12-18 · [설치 요청](../README.md#github-주소로-설치하기) · [인쇄용](guides/setup.pdf) · [휴대폰용](guides/setup-mobile.pdf) · [편집 연습](guides/editing.pdf)

- **GitHub 설치 경로**는 별도 복제본에서 고정 서브모듈 `651cd05`, Node.js 23.10.0과 pnpm 10.18.0을 사용했다. `install --frozen-lockfile --ignore-scripts`와 `setup` 후 `chat:setup:learning`으로 공개 모델을 내려받고 같은 명령을 두 번 실행해 기존 설치를 보존하는지 확인했다. [설치 시험](../tests/source-learning.test.mjs)에서 충돌, 링크와 변경된 설정에 대한 거부도 검사했다. [`verify:github`](evidence/chat/codex-github-0.6.0.json)는 임시 프로필의 실제 Codex CLI와 모의 응답으로 학습판 도구 10개와 30턴을 검증한다. 합성 PNG 6장 중 2장을 검증에 남기고 규칙 선택, 첫 시안 비교, 수정 기록과 철회를 시험했다. 설치기는 계정이나 프로젝트 신뢰 설정을 대신 바꾸지 않는다.
- **첫 사용 순서**는 [첫 질문](guides/FIRST.txt), 간판 선정, 검토표 확인, 후보 선택·저장, 첫 시안과 비교, 선택적인 수정 경험 기록이다. GitHub와 ZIP 학습판은 같은 승인 절차를 쓴다. 내장 예제 연습은 별도 장이다. [저장소 시험](../tests/repository.test.mjs)은 안내 순서, 학습판 지침, 저장 파일 끝에서 비교 문장을 복사하는 단계, [설치문장.txt](guides/설치문장.txt) 전체와 README·PDF에서 추출한 실제 요청의 일치를 확인한다.
- **안내서**는 인쇄용 10쪽, 휴대폰용 20쪽, 편집 연습 3쪽을 모두 렌더링했다. 글꼴과 문자표, 쪽별 글자 위치, 내부 이동과 외부 URL 총 85개, 두 종류의 PDF 텍스트 추출기로 복사용 예문 46곳을 검사했다. 처음 연결하는 사람, 연결만 마친 사람, 스킬을 저장한 사람, ZIP을 받은 사람의 이동 링크도 확인했다. 앱 조작 그림은 설명용 예시다. 실계정 화면과 운영체제 단축키 조작은 별도로 시험하지 않았다.
- **수정 기록이 없는 첫 시안**은 외부 전송을 막은 로컬 CLIP과 합성 PNG 7장 중 승인한 6장으로 시험했다. 4장으로 분석하고 2장으로 확인했다. 상호 너비·배경 밝기와 정보 위계를 골라 저장했다. `내-디자인-스킬.txt`의 맨 아래 한 줄에 적힌 검토 폴더 이름으로 첫 시안을 비교했다. 초기 크기 설정 80%와 변경한 96%에서 간판 폭 대비 상호 너비는 54.6%와 65.5%다. 비교 기준은 65.2% ±9.5%p였다. 두 경우 모두 수정 이력 0건이라 제안만 보류했다. 7가지 크기의 결과와 PNG 해시가 안내서 작성 때와 같고 원래 시험 자료와 승인 기록도 그대로였다. [자동 회귀 시험](../tests/visual-study.test.mjs)은 모의 이미지 모델로 선택 종류별 비교 문장과 두 보고서의 보존을 확인한다. 이 결과로 실제 작업자의 선호나 디자인 품질 향상을 단정할 수 없다.
- **[배포본 0.6.0 두 ZIP](evidence/chat/packages-0.6.0.json)**을 새로 만들었다. 두 ZIP의 인쇄용·휴대폰용 안내서, 첫 질문과 예문 파일은 저장소와 바이트 단위로 일치했다. `engine/dist/src` JS 38개도 각각 로컬 전용 빌드와 일치했다. `verify:learning`에서 [빌드 직후의 10개 도구·30턴](evidence/chat/codex-0.6.0.json)을 재검사했다. 원래 0.5.0과 새로 빌드한 0.5.0도 각각 9개 도구와 5턴을 확인했다. 기존 0.5.0 배포본은 보존했다. Windows는 정적 검사, Mac은 임시 프로필의 실제 Codex CLI 0.177.4와 모의 응답을 사용했다.
- **회귀 시험**은 `corepack pnpm run verify`에서 자체 189개와 원본 140개를 통과했다. `verify:repo`, `verify:sample`, `format:check`, `git diff --check`를 확인했다. 실제 Illustrator, 사용자 계정과 고객 파일은 사용하지 않았다.

## 학습판 0.6.0

2026-12-18 · [학습 절차와 전후 그림](LEARNING.md) · [재현 명령](DEVELOPMENT.md#학습판-080) · [플랫폼별 파일과 SHA-256](evidence/chat/packages-0.6.0.json)

| 확인한 범위 | 결과 |
| --- | --- |
| 학습 기능 추가 당시 | 문서 검사 추가 전 `corepack pnpm run verify`에서 자체 시험 183개와 원본 단위 시험 12개 파일 140개가 통과했다. 원본 E2E와 통합 시험은 실행하지 않았다. |
| [로컬 이미지·문장 비교](evidence/chat/learning-0.6.0.json) | Node 23.10.0과 배포용 24.24.0에서 각각 양자화한 CLIP으로 고정 문장 16개와 이미지를 대조했다. 실행당 이미지 인코딩 126회, 시험 중 fetch 호출 0회. 두 실행의 결과 JSON과 전후 PNG 해시가 같았다. 합성 자료 7장 중 6장을 승인해 2장을 검증에 사용하고 정보 위계를 선택했다. 별도 색상 대조 12장은 차가움 4, 따뜻함 4, 보류 4였다. |
| [비율과 배경에 따른 차이](LEARNING.md#합성-그림에서-보류한-항목) | 네 업종, 세 비율, 밝은 바탕과 어두운 바탕, 두 주색이 있는 48장을 추가로 비교했다. 주색 계열은 48장 모두 설정과 일치했다. 장식 밀도 17장, 정보 위계 5장, 색의 수 15장의 판단을 보류했다. |
| 수정 경험과 반례 | 세션을 5회 다시 연 시험에서 직접 채택 2건까지 보류하고 3건에서 로고 91%를 제안했다. 160px의 상호 높이는 18→20px였다. 같은 방향의 반려가 있으면 멈췄고 그 반려를 철회하면 다시 제안했다. |
| [선호 순위 비교](../scripts/compare-learning.mjs) | 합성 주문 8건씩에 반대 선호를 주자 로고 90%와 110%를 추천했다. 한 곳씩 제외한 모의 비교는 각각 8/8이었다. 3건씩 철회한 뒤에는 순위 학습을 보류하고 91%와 109%로 돌아갔다. 의도적으로 만든 신호에 대한 동작 시험이며 실제 예측 정확도는 모른다. |
| [실행 직전 검사](../tests/learning.test.mjs) | 이전 구현에서 근거 철회 후 실행, 다른 사본 계획을 만든 뒤 옛 제안번호 재사용, 반려 기록 도중 오류가 난 후의 실행을 재현했다. 수정 후 세 경우와 [선택한 규칙 변경](../tests/visual-study.test.mjs) 모두 호스트 호출을 막았다. 관련 없는 종류의 새 판단과 본인의 재채택은 차단하지 않았다. |
| [Mac에서 실행한 대화](evidence/chat/codex-0.6.0.json) | Codex CLI 0.177.4와 모의 모델로 도구 10개, 30턴을 확인했다. 검토·선택 저장·기록·추천·철회를 거쳤다. 자료실 이미지 전송과 외부 모델 호출은 각각 0회다. Windows x64 ZIP은 구성, 고정 자산과 해시를 검사했다. 두 ZIP의 `engine/dist/src` JS 37개는 각각 로컬 전용 빌드와 바이트 단위로 일치했다. |
| 호환성과 저장소 | `verify:learning`으로 전달용 ZIP을 다시 실행한 결과가 빌드 직후의 기록과 같았다. `verify:chat`은 0.5.0의 도구 9개와 5턴, `verify:codex`는 기본 도구 8개와 2턴을 통과했다. `verify:repo`, `verify:sample`의 PNG 8개와 키트 파일 31개, `format:check`와 `git diff --check`도 확인했다. |

모델 준비와 검증을 구분한다. 처음 `vision:setup`을 실행할 때는 공개 모델과 실행 파일을 내려받는다. 배포본의 추론은 동봉된 파일을 쓴다. 로그인 계정, 고객 자료와 실제 Illustrator 사본은 사용하지 않았다. 실제 사본 저장 이후의 학습은 **Mock-tested**, Illustrator 실기는 **Blocked**다. 이하 기록은 해당 시험 당시 버전의 결과다.

## 디자인 스킬 추출 검증

2026-12-18 · Node.js 23.10.0 · Codex CLI 0.177.4 · [연구와 실험 원리](DESIGN_SKILL_RESEARCH.md) · [비교 자료 목록](evidence/skill-research/sources.json)

| 항목 | 확인 결과 |
|---|---|
| 공개 소스 검토 | GitHub 10개 저장소에서 선택한 48개 파일의 바이트 수와 Git blob ID를 대조했다. 보고서의 고정 커밋 링크 20개를 경로와 행 번호까지 점검했다. 외부 코드 실행이나 모델·데이터셋 도입은 없었다. |
| [기본 채팅](../tests/chat.test.mjs) | 합성 치과 벽면 간판을 다른 업종의 벽면 8건과 대조했다. 왼쪽 로고 8건, 같은 세 색 조합 0건이었다. 실제 고객 폴더 입력은 거절했다. |
| [배치와 반례](../tests/layout-evidence.test.ts) | 좌우 배열 1,376개를 전수 검사했다. 분석용 대표 고정, 검증에만 반례 추가, 단일 배치·애매한 배치·그룹 크기 부족 보류, 미확인과 반례 분리, 다른 출처와 중복 제외를 검사했다. |
| [로컬 후보표](../tests/local-skills.test.mjs) | 합성 PNG 32장의 분석 24장, 검증 8장에서 배치별 대표는 22번과 11번이었다. 각 배치에서 분석 12장과 검증 4장의 배경·로고를 확인했다. 배치별로만 통과한 배경을 저장하려는 요청은 거부했고 전체에서 통과한 로고만 저장했다. |
| 보조색 | 설계한 색과 추출값의 정확한 RGB 일치 또는 보조색 없음 판정이 400px 배치 시험에서 3/32 → 32/32, 별도 네 업종·세 크기·세 색 조건에서 29/36 → 36/36으로 변했다. 대표 그림의 픽셀도 대조했다. |
| 저장 호환 | 합성 6장의 생성 시각만 고정한 전후 시험에서 분석 ID와 전체 결과, SKILL.md와 rules.json의 SHA-256이 각각 일치했다. 별도 시험에서 **기존 Mac 배포판**으로 6장 묶음의 상호 너비·배경 밝기와 32장 묶음의 로고 위치를 저장하고 DB를 닫았다. 새 빌드가 두 묶음을 다시 읽었을 때 분석 ID, 규칙, 근거와 저장 파일이 모두 일치했다. 과거 관측값은 자동으로 고치지 않는다. 같은 PNG를 새로 분석하면 보조색과 분석 ID가 달라질 수 있다. |
| 채팅 패키지 | 기존 ZIP 확인과 새 Mac·Windows 시험 빌드를 구분했다. 새 빌드당 파일 2,902개, 두 플랫폼의 배치 분석 JS 해시 일치. 실제 Mac 실행기에서 모의 응답 11개로 다섯 차례 대화했다. 승인 대상 6장 중 2장 별도 검증, 로컬 그림 전송 0건, 자동 적용·전역 설치 없음. Windows는 정적 검사만 했다. |
| 전체 시험 | `corepack pnpm run verify`에서 프로젝트 156건과 고정 upstream 140건 통과, 실패·건너뜀 0건. 기존 채팅용 도구 수는 기본 8개, 설치본 9개다. Illustrator와 실계정, 실제 간판은 이번 시험에 포함되지 않았다. |

## 테마별 배너

2026-12-16 · [GitHub가 안내하는 테마별 이미지 처리](https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/quickstart-for-writing-on-github)를 적용했다. 주간·야간 WebP 모두 2,172 × 724px이며 각 82,204바이트와 56,918바이트다.

- 로컬 Chrome에서 Pandoc의 GitHub 형식 Markdown과 Marked로 각각 320·385·768·940·1,280px 화면을 확인했다. 밝은 모드에서 어두운 모드로 전환하고 다시 돌아올 때 이미지 경로가 바뀌고 배너 크기와 본문 시작 위치는 유지됐다. 원격 GitHub 게시 화면은 미검증이다.
- `corepack pnpm run verify`에서 프로젝트 147건과 원본 140건이 통과했다. [경로 검사 시험](../tests/repository.test.mjs)에는 두 이미지 중 어느 하나만 있어도 누락을 감지하는 사례가 포함된다. 포맷 검사도 통과했다.

## 2026-12-16 · GitHub 공개 후보

| 항목 | 검증 결과 |
| --- | --- |
| 소스 설치 | 임시 Git 저장소에서 한글과 공백이 포함된 경로로 복제했다. 연결 설정, 기존 ZIP, `node_modules`, `.work`가 없는 상태에서 원격 서브모듈의 고정 커밋을 받아 [설치 순서](DEVELOPMENT.md)를 재현했다. `chat:setup` 두 번째 실행에서는 기존 설정을 유지했다. |
| 회귀 시험 | Node.js 22.14.0의 새 복제본과 23.10.0의 개발 환경에서 각각 프로젝트 146건, 원본 140건을 모두 통과했다. 두 환경 모두 실패·건너뜀 0건이다. 처음 복제할 때 한 건이 생략됐던 [Vision 시험](../tests/catalog-vision.test.ts)은 Mac에서 `build:ocr`로 도우미를 준비한 뒤 전체 시험에 포함했다. |
| Git 검사 | [검사기](../scripts/check-repo.mjs)로 작업 트리와 임시 인덱스에서 각각 일반 파일 315개와 고정 서브모듈 1개, Markdown 문서 23개와 로컬 링크 651개를 확인했다. 최초 커밋 기준 `git diff --check`도 통과했다. [네 가지 시험](../tests/repository.test.mjs)에서 강제 추가된 설정 파일, 변경 전 인덱스의 모의 토큰, 개인 경로, 누락된 상대 링크·제목, 서브모듈 변경을 거부했다. 후보 PNG·PDF 65개에서 로컬 OCR과 텍스트 추출로 개인정보 패턴을 살폈다. 이메일이 검출된 네 화면의 주소는 합성 시험값과 일치했다. 자동 검사는 모든 개인정보의 부재를 보증하지 않는다. |
| 용량 | 서브모듈 내용과 Git 메타데이터를 제외한 일반 파일의 합이 약 20.5 MiB에서 11.3 MiB로 감소했다. 기존 로컬 패키지와 사용자 작업물을 삭제하지 않았다. |
| 소개 자료 | GitHub 형식의 Markdown과 스타일을 로컬 Chrome에서 320·385·940px로 렌더링했다. 이미지 4개를 불러왔고 가로 넘침이 없었다. GitHub에 게시한 화면은 미검증이다. [전후 그림 등 PNG 4개](evidence/chat/checks.json)를 [Codex 도구 응답](../scripts/check-codex.mjs)과 SHA-256으로 대조했다. [도표](assets/skill-check.svg)에 표시한 일치 건수를 [합성 규칙 시험](../tests/local-skills.test.mjs)에서 확인했다. |
| 채팅 패키지 | 새 복제본에서 Mac·Windows x64 ZIP을 빌드했다. 각 2,901개 파일의 경로·내용 해시·권한이 기존 0.5.0과 일치했다. 생성 시각 등 압축 메타데이터로 인해 ZIP 자체의 해시는 달랐다. Mac은 Codex CLI와 모의 응답으로 호출했고 Windows는 구조와 파일만 검사했다. |
| 예제와 구형 도구 | 데모 재실행에서 v002를 선택했고 상호 영역 밖의 픽셀 변화는 0개였다. PNG 8개와 키트 내부 파일 31개를 검증했다. 메뉴용 ZIP을 다시 만들고, 합성 자료실 20건과 압축된 파일 5개도 대조했다. [그림 안내](../scripts/guide.mjs)는 10쪽과 5개 화면 폭, 개발용 Electron은 26개 화면 조건에서 자동 검사 지적 0건. 이전 Windows 앱은 [당시 HTML 해시](evidence/desktop/windows.json), 새 빌드는 현재 화면으로 생성한 HTML과 대조한다. |
| 한계 | Illustrator, 실제 고객 자료 및 계정은 쓰지 않았다. 원본의 E2E·통합 시험은 실행하지 않았다. GitHub 업로드와 코드 라이선스 지정은 별도 결정이다. |

아래 수치는 각 버전을 시험한 당시의 기록이다.

## 2026-12-16 · 0.5.0 설치와 자료 검토

- [배포판별 크기와 SHA-256](evidence/chat/packages-0.5.0.json) · [실제 실행기의 요청 기록](evidence/chat/codex-0.5.0.json) · [합성 시험](../tests/local-skills.test.mjs). 프로젝트 142개, 고정 upstream 140개 통과. 원본 E2E와 통합 시험은 실행하지 않았다.
- 0.5.0 Mac ZIP을 임시 한글 경로에 풀어 연결 준비 명령을 두 번 실행했다. 코덱스 도구 9개를 확인했다. [검증기](../scripts/check-codex.mjs)의 Codex CLI 0.177.4 대화 5회는 기존 연습 2회와 검토표·후보·저장 3회다. 모델은 로컬 고정 응답 11건이다. 검토번호와 저장번호는 시험용 프로세스가 격리된 합성 출력에서만 읽어 사용자 입력을 재현했다. 실제 모델의 이해도나 실계정을 검증하지 않았다.
- [시연용 합성 입력](../scripts/skill-fixtures.mjs) 6장 중 4장으로 분석하고 별도 2장으로 확인했다. 상호 너비 65.2%와 밝은 배경은 4/4, 2/2였고 글씨 색 계열은 4/4, 1/2로 탈락했다. 선택한 두 항목만 저장하고 다시 읽어 확인했다. 입력 폴더 내용은 바뀌지 않았다. 검토 응답에 원본 이름·이미지·측정값·승인번호를 싣지 않았고 전역 스킬 설치나 Illustrator 호출이 없었다. 파일 확인은 로컬 유효성 검사이며 운영체제 권한을 대체하지 않는다.
- **거절 시험**에 중복·연습 그림·손상 PNG, 링크와 다른 경로, 기준 미달, 승인번호 오류, 취소·다른 세션, 지원하지 않는 후보, 입력·결과·DB와 스킬 변경을 포함했다. 세션이 끝나도 만들어진 검토 폴더와 파일은 남는다.
- 7쪽 A4 전체를 이미지로 확인했다. 한글 글꼴 세 굵기 내장, 목차 7개, 내부 이동 11개와 외부 링크 4개, 예시와 합성 실행 결과 일치, 두 ZIP 안의 안내서·예문 바이트 일치를 확인했다. 두 압축본은 CRC와 해시를 검증했다. 두 ZIP의 공통 실행 코드·글꼴·설정 생성기·채팅 지침·안내서와 예문 41개가 같았다. 정식 경로로 복사 후 같은 배포 시험을 다시 실행해 결과가 일치했다. Windows x64는 실행 구조만 확인했고 실제 Windows 사용, macOS 공증, 부모님 자료와 실제 Illustrator는 미검증이다.
- 아래 표는 0.4.0 당시의 검증 기록이다.

## 2026-12-16 · 별도 UI 없는 Illustrator MCP

[조작 안내](CHAT.md) · [Codex 호출 기록](evidence/chat/codex.json) · [플랫폼별 해시와 크기](evidence/chat/packages.json) · [호스트와 소요 시간](evidence/chat/checks.json)

| 확인 대상 | 결과 | 검증 경계 |
|---|---|---|
| TypeScript·시험 | Node 23.10.0, 22.14.0에서 각각 프로젝트 **137/137**, 고정 upstream **140/140**. 실패·건너뜀 0. 포맷 통과. 기본 실행 `node .`의 stdio 8개 확인 | 원본 E2E와 통합 시험은 실행하지 않았다. 프로젝트 시험에 합성 Illustrator DOM이 포함된다. |
| Codex CLI 0.177.4 | 임시 홈의 신뢰하지 않은 상태에서 프로젝트 서버가 보이지 않았고 신뢰한 경우 표시됐다. 실제 프로젝트, 격리 폴더와 Mac 압축 해제본 모두 stdio로 8개 도구를 발견했다. [검증기](../scripts/check-codex.mjs)가 모두 호출했다. | 사용자 전역 설정과 실제 로그인을 바꾸지 않았다. 기존에 열려 있던 대화에는 자동으로 연결되지 않는다. |
| 두 차례 대화 | 실제 `codex app-server`에서 첫 턴은 합성 선택 → 변경 계획과 이미지 2개, 두 번째 턴은 같은 권한으로 연습 적용 1회였다. 출력 파일 0개, 자체 MCP 화면 0개. 별도 검사로 재사용을 거절하고 새 간판 계획을 취소했다. | [로컬 모의 응답](../scripts/mock-conversation.mjs) 5개를 127.0.0.1에서 제공했다. 외부 모델 호출 0건이다. 자유 입력 이해도와 실계정 권한은 평가하지 않았다. 서버 배포본은 이 모의 응답기를 포함하거나 TCP 포트를 열지 않는다. |
| Claude Code 2.1.348 | 공식 CLI를 격리된 임시 홈에서 사용했다. 프로젝트 설정은 먼저 승인 대기, 임시 홈에서 해당 서버 허용 후 `Connected`를 확인했다. | 실제 계정과 채팅 모델 미사용. 시스템에 CLI를 설치하지 않았다. |
| Antigravity | agy 1.0.13과 1.5.31의 플러그인 검증기가 같은 설정에서 MCP 1개를 읽었다. [SDK 시험](../tests/chat.test.mjs)은 agy·Claude Code의 JSON을 각각 사용해 8개 도구를 호출했다. | 플러그인 검사는 임시 시험용 설정이다. 1.0.13의 `mcp` 명령과 1.5.31의 전역 목록으로 프로젝트 연결을 입증할 수 없었다. 실제 agy 대화 호출은 미검증이다. |
| 배포본 | Mac arm64 47,937,036바이트, Windows x64 43,803,927바이트. 두 ZIP에서 앱·계정·개인 DB·설정과 ScriptUI 혼입을 검사했다. [검사 코드](../scripts/check-chat-package.mjs)가 Mac에서 한글 경로 및 최소 PATH로 준비 명령을 두 번 실행하고 세 종류 JSX를 조립했다. | 동봉한 Node 24.24.0의 Mac 서명·버전과 Windows PE, 네이티브 모듈, COM 단일 실행 코드를 대조했다. 재빌드 시 두 결과의 내용과 해시가 일치해 ZIP을 재사용했다. Windows 직접 실행과 배포 공증은 미검증이다. |
| Illustrator | [선택·사본·생성 JSX](../tests/assistant-jsx.test.ts)와 [권한·동시 접근](../tests/assistant-mcp.test.ts)을 모의 시험했다. 기본 확인은 거부가 기본이고 명시적인 true만 승인한다. 이전 메뉴 ZIP도 바이트 일치를 확인했다. | 이 컴퓨터에 설치된 Illustrator 0개다. 실제 자동화 권한, 저장·재열기, 아웃라인과 제작용 파일은 **Blocked**다. |

**정리와 보존**. 배포본, 해시, 도구 응답과 합성 PNG 4장의 일치를 대조한 뒤 이번 작업 중 생성한 임시 결과 8곳과 별도로 내려받은 도구 및 검증 중간 파일을 제거했다. 전체 프로젝트는 이전 배포본·종전 코드 복구본과 설치 의존성을 포함해 약 1.75 GiB다. 관리 명령이 보고한 남은 정리 대상은 0바이트다.

**이미지 검토**. Mac 배포본에서 실제 Codex 통신으로 받은 [전](evidence/chat/before.png)·[후](evidence/chat/after.png) PNG에서 글자 확대와 로고 축소, 번호의 오른쪽 이동, 잘림과 겹침 여부를 확인했다. 1,200 × 270 px의 합성 치과 연습 시안이다. [전화번호 없는 새 시안](evidence/chat/new.png)과 [검색한 합성 사례](evidence/chat/reference.png)도 열어 보았다. 실제 Adobe 렌더링은 아직 없다.

**자료와 규칙**. 메모리 SQLite에 4개 업종, 총 20건을 생성했다. 치과 8건의 색상 조합 가설은 분석 4/6과 검증 1/2로 제외했다. 벽면 5건은 3/3과 2/2로 통과했다. 병원 3건은 근거 부족으로 보류했다. 실제 고객 DB, 개인 폴더, 스킬 발행 경로는 받지 않는다.

**로컬 시간**. 같은 Mac과 Node 23.10.0의 SDK에서 기존 배포 앱 내부의 서버와 채팅판에 동일한 합성 `signage_plan_new`를 요청했다. 두 실행씩, 실행마다 14회 중 준비 2회를 빼고 ms로 반올림한 24회의 중앙값은 40ms와 21ms였다. 새 문서에 필요한 객체를 측정할 때 불필요한 PNG 4종 렌더링을 생략한 영향이 있다. 이 비교에는 사용자에게 반환할 그림, 로그인, 통신망, 모델 추론, Adobe 렌더링이나 UI 조작 시간이 없다. 전체 작업 속도로 일반화하지 않는다.

```sh
corepack pnpm run chat:setup
corepack pnpm run verify:codex
corepack pnpm run verify:chat
corepack pnpm run verify
corepack pnpm run verify:sample
corepack pnpm run verify:illustrator
corepack pnpm run format:check
```

`verify:codex`와 `verify:chat`은 설치된 Codex CLI와 임시 프로필을 쓴다. 후자는 이 Mac의 배포 ZIP 두 개를 사용한다. 새 빌드 경로는 [빌드 안내](DEVELOPMENT.md#채팅용-빌드와-검증)를 따른다.

## 2026-12-16 · 유지보수 변경 후 재검증

현재 배포본은 그대로 두고 변경한 소스로 임시 실행본을 만들어 확인했다. 아래의 0.4.0 배포 기록과 구분한다.

- `corepack pnpm run verify`로 메인·화면 타입 검사와 프로젝트 **127/127**, 보완된 upstream **140/140**을 Node 22.14.0과 23.10.0에서 각각 통과했다. Mac 잠자기와 겹친 첫 재검사에서 작업 처리기 시간 초과가 한 번 발생했다. 제한 시간을 바꾸지 않고 해당 파일 4건과 전체 검사를 다시 통과했다.
- Mac에서 임시 서명·압축 해제 후 MCP 6개 도구, 앱 작업 10개, 구독 모의 흐름 5개와 화면 26개를 검증했다. 오프라인 안내서 10쪽, 예제 비교와 갤러리도 확인했다. Windows x64는 실행 파일·모듈·브리지와 패키지 구성을 검사했다. Windows 실기, 실제 계정과 Illustrator 실행은 미검증이다.
- Mac ZIP은 156,490,527 → 150,068,472바이트, Windows ZIP은 196,210,673 → 189,986,231바이트였다. 각각 두 번 빌드해 두 번째에 같은 경로와 해시를 반환하는 것을 확인했다. 별도로 압축된 결과끼리도 각 항목의 SHA-256과 권한이 일치했다. Windows 실행 엔진 캐시를 정리한 뒤에도 기존 ZIP 검증이 통과했다.
- [저장 공간 시험 6개](../tests/storage.test.mjs)는 명시적 삭제, 변경·누락, 링크와 경로 이탈, 보호 자료, 임시 폴더 수명과 빌드 구분을 다룬다. 실제 [정리 명령](DEVELOPMENT.md#프로젝트-용량-관리)은 미리 본 12개 임시 결과만 제거했다. 같은 명령을 반복했을 때 추가 삭제량은 0바이트였다.
- 기존 배포본·예제·폰트·검증 자료 등 5,330개의 파일 내용과 링크 대상을 대조했다. 모두 일치했다. 이전 소스와 과거 빌드는 별도 압축해 복원과 체크섬을 확인했다. 프로젝트의 `du -sk` 기준 사용량은 약 6.48 → 1.66 GiB다. 프로젝트 밖의 시험용 임시 폴더와 APFS의 실제 여유 공간 변화는 집계에서 제외했다.

## 간판공방 0.4.0 배포 당시 검증

[빌드 정보](evidence/desktop/release.json) · [121개 시험 목록](evidence/desktop/test-summary.json) · [배포본 사용자 흐름](evidence/desktop/qa-report.json) · [갤러리 시험](evidence/desktop/gallery.json)

| 검증 | 결과와 경계 |
|---|---|
| TypeScript와 Node | strict 빌드·포맷 성공. Node 23.10.0과 22.14.0에서 각각 **121/121**, 실패·건너뜀 0. 초기 49개, 독립 앱·자료실 32개, 선택·MCP·시각 비교 26개와 구독 연결 관련 추가 14개의 합계다. 두 환경의 같은 시험을 중복 합산하지 않았다. |
| 고정 원본 | GitHub의 main과 v1.2.0 태그 대상은 모두 `651cd05`다. 경로 패치와 브리지 보완을 함께 적용한 복사본의 Vitest 12파일 [140/140](evidence/desktop/patched-tests.txt) 재통과. Illustrator 문서를 닫는 upstream E2E는 실행하지 않았다. |
| 선택과 Illustrator JSX 12건 | [모의 DOM과 ES3](../tests/assistant-jsx.test.ts)에서 읽기 전용 선택, 혼합 서식·중복 UUID·다른 탭·겹침·취소·확인 지연, 원본 보전과 새 도면, 합성 벡터와 상호·번호 세 항목 변경을 검사했다. [휴대용 ZIP](evidence/desktop/portable.json)도 BOM·압축 내용·스크립트와 체크섬을 확인했다. |
| MCP 10건 | [세션과 연결](../tests/assistant-mcp.test.ts)에서 외부 응답의 실제 문구·경로·이미지 제외, 원격 스크립트 차단, 계획 만료·중복·변경 대상 검증, 선택 적용 시 자료·스킬 근거 재확인, 명시적 취소 시 같은 빈 폴더만 제거하는 동작을 검사했다. |
| 비교와 기록 4건 | [파일·이미지 시험](../tests/illustrator-review.test.ts)에서 저장 이미지 변경, 가짜 승인과 파일명 바꿔치기, PNG 재인코딩과 축소본, 모델의 명령·부적절한 응답을 거부하는지 검사했다. 합성 이력에 네이티브 파일이 없으면 ‘확인 필요’로 표시한다. |
| 인증 10건 | [desktop-auth](../tests/desktop-auth.test.ts)에서 실제 로컬 루프백 서버·임시 키 서명을 사용했다. 토큰·발급자 응답은 가상이다. 잘못된 상태값·nonce·서명·계정, 재동의, 취소, 동시 갱신과 해제 경로를 검증했다. |
| AI 연결 10건 | [desktop-providers](../tests/desktop-providers.test.ts)에서 공급자별 모델 조회, 응답 파싱, 전송 승인, 키 노출 방지, 내용 임의 변경 거부, 중간 종료와 오류를 시험했다. 허용된 경로와 오류 분류도 확인했다. 키 방식은 배포에서 제외한 개발용 모듈만 별도 회귀 시험했다. 실제 로그인·요금·모델 정확도는 미검증이다. |
| 구독 도구 11건 | [외부 검토 7건](../tests/subscription.test.ts)과 [기기 설정 4건](../tests/subscription-hosts.test.ts)에서 옛 키 비활성화, 서비스 선택·만료·동시 요청, 직접 전달, MCP에서 선별한 이미지 수신과 답변, 부적합한 필드 차단, 확장 생성과 실행, 충돌·백업·재설치·원본 보호를 시험했다. |
| 편집기와 작업 4건 | [desktop-workspace](../tests/desktop-workspace.test.ts)에서 네 업종의 빠른 미리보기와 별도 프로세스 저장본의 일치, 작업 연결 해시와 수동 변경, 수정된 JSX·PNG 거부, 심볼릭 링크와 덮어쓰기 방지 등을 확인했다. |
| 자료실과 스킬 7건 | [catalog](../tests/catalog.test.ts)에서 PNG·JPG·2쪽 PDF, 호환 AI용 메모리 PDF 입력, 중복과 제외, 사용자 허용, 그룹 탐색, 반례 보류, 등록과 중지·재사용, 근거 변경·파일 변조 거부 및 재렌더링을 확인했다. 실제 AI 확장자의 가짜 파일은 만들지 않았다. |
| 문자 인식·유사도 4건 | [catalog-vision](../tests/catalog-vision.test.ts)에서 Mac Vision, 분류 충돌, 결측·다른 버전의 특징 벡터, 같은 PNG의 해상도 3종 × JPEG 압축률 3종을 검증했다. 카드 10개에서 스킬 근거는 1건만 집계했다. |
| 연습용 자료실 | [합성 20건](../examples/library/report.json)에 Vision revision 2 특징 768개씩 저장. 업종별 질의 4개 모두 같은 업종 3건이 먼저 나왔다. 숫자 파일명만 제공한 4종의 OCR 기반 업종과 상호 길이도 일치했다. 동일 생성기에 대한 기능 확인이다. |
| 오프라인 예제 | Chrome 159.0.8154.59에서 너비 1,340·1,024·375·320px, 이미지 20개 디코딩, 필터에 따라 20→8→5→3→20건 표시. 상호 검색, 두 항목 비교, 색상 6개와 두 상호 경계, 밝은 화면·어두운 화면, 자동 접근성 위반·외부 요청·콘솔 오류 0. [비교 화면](evidence/gallery/1340-compare.png)과 ZIP 5파일 확인. 이전 합성 묶음과 비교해 HTML만 변경됐다. |
| [그림 안내서](evidence/desktop/52-guide.png) | [생성·검사 스크립트](../scripts/guide.mjs)로 [5개 너비](evidence/desktop/manual.json)에서 화면 10장·목차와 복귀·가로 넘침·접근성을 검사했다. 같은 HTML의 A4 10쪽을 PDF로 인쇄하고 pypdf 추출과 Poppler의 10쪽 렌더링을 눈으로 확인했다. 안내서 PDF는 간판용 인쇄 파일과 별개다. |
| 스킬 형식 | `skill-creator`의 `quick_validate.py`로 연습 스킬과 앱의 합성 승인 시험 스킬을 각각 검사했다. 두 파일 모두 형식 검사를 통과했다. 근거의 적절성은 위 별도 시험에서 확인했다. |
| 패키지 | Electron 45.7.0, 내장 Node 24.23.0과 SQLite 3.54.1. 압축 해제 후 `codesign --verify --deep --strict`와 SHA-256 확인. 임시 서명이며 Apple 공증은 받지 않았다. 런타임의 PATH에는 시스템 기본 폴더만 남겼다. |

### 저장 직후 편집 상태 회귀 시험

문자 복제 시 문서를 수정 상태로 만드는 [시험](../tests/assistant-jsx.test.ts)에서 저장 뒤 다시 외곽선을 재면 `saved`가 거짓으로 남는 현상을 재현했다. [새 도면 생성](../jsx/start-document.jsx)은 저장 전에만 복제본에서 글자 외곽선을 잰다. 저장 후에는 읽기 전용 목록과 저장 상태를 대조한다. 같은 시험에서 연습 간판의 상호를 다시 선택할 수 있었다. 저장 시 문자·편집 가능 상태·아트보드·UUID 중 어느 하나가 바뀐 네 가지 경우에는 각각 성공 보고를 거부했다. 모의 DOM의 결과이며 실제 Illustrator의 수정 표시와 재열기 동작은 확인이 필요하다.

### Mac 실행본과 다른 플랫폼의 차이

- [Mac 빌드](evidence/desktop/release.json)는 ZIP을 새 폴더에 풀고 임시 프로필에서 실행했다. 같은 앱을 `deliverables`에 복사한 뒤 [10가지 사용자 흐름](evidence/desktop/qa-report.json)을 다시 진행해 두 기록의 바이트 일치를 확인했다. 실행 전후 코드 서명 검사와 압축 SHA-256 통과. Developer ID 서명과 Apple 공증은 받지 않았다.
- [화면 시험](evidence/desktop/hig-report.json)은 어두운 화면 9개를 포함한 상태 26개다. 최소 창, 125% 확대, 대비 증가, 시트와 메뉴, 조작부 잘림, 키보드, 동작 줄이기 설정을 포함한다. axe-core 4.14.1의 지정 WCAG 태그 자동 검사에서 위반과 판정 보류가 각각 0건이었다. [검사 범위](HIG.md)는 수동 접근성 인증과 다르다. 별도 내장 안내 창은 네트워크·Node·JS·preload 차단과 10개 주제, 목차, 중복 방지와 Esc를 확인했다.
- [패키지 MCP](evidence/desktop/external-mcp.json)를 별도 클라이언트에서 실행해 공개 도구 6개 전체, 세 항목 제안과 메모리 적용, 취소와 재사용 차단, 임의 코드 거부를 시험했다. 내장 패널 전용 정보는 외부 연결에서 빠졌다. Illustrator 호출은 0건이다.
- [구독 연결 시험](evidence/desktop/subscription-report.json)에서 공식 앱 열기, 계정 홈, 클립보드와 보안 저장소는 격리했다. 이 상태에서 앱이 직접 생성한 Claude용 확장과 Google용 설정을 SDK의 별도 클라이언트로 실행했다. 두 프로세스 모두 8개 도구를 제공했다. 합성 선택의 요청을 1회만 읽고, 임의 필드를 거부하고, 상호 확대 제안을 반환했다. 5개 사용자 흐름, 화면 10개, 렌더러·자동 접근성 위반·판정 보류 0건. [공식 확장 검사](evidence/desktop/claude-extension.txt)에서 `@anthropic-ai/mcpb` 2.1.2의 매니페스트와 512 × 512 아이콘 검사 통과. 실제 Claude Desktop의 설치와 Antigravity의 계정 동작은 확인하지 않았다.
- [Windows x64](evidence/desktop/windows.json)는 Mac에서 교차 빌드했다. ZIP 4,960파일, 공식 Electron 런타임 체크섬·실행 파일 동일성, 실행 파일과 그래픽 모듈 2개의 PE x64 형식, 한국어 리소스·안내서, PowerShell 우회 인수 없음과 단일 호출을 검사했다. 실제 Windows/COM 실행, SmartScreen과 설치·배포 인증은 미검증이다.

실제 패키지 창을 Playwright로 제어했다. 시스템 파일 선택과 로그인 브라우저 전환, 보안 저장소, 외부 HTTP 응답은 테스트 프로세스에서만 대체했다. 모의 모델 목록과 응답 요청은 모두 8건이다. 실계정 호출은 0건이다. ChatGPT 계정 표시와 AI 제안은 모의 데이터다. 계정 전환 후 로그인을 반복하거나 모델을 호출하지 않는지 확인했다. 플랜 권한·연결·사용량·다른 계정에서 복귀·로그아웃 관련 6개 상태의 접근성 자동 검사도 통과했다. 렌더러 오류가 없었고, 작업 전후 모든 시험용 원본의 해시가 일치했다.

- [ChatGPT 플랜 허용](evidence/desktop/63-plan-permission.png) · [플랜 연결](evidence/desktop/53-plan-welcome.png) · [한도 초과](evidence/desktop/54-usage-limit.png) · [Claude 확장](evidence/desktop/56-claude-extension.png) · [Google 도구](evidence/desktop/58-google-tools.png) · [전달 확인](evidence/desktop/61-suggestion-ready.png)
- [첫 화면](evidence/desktop/14-panel.png) · [세 항목 선택](evidence/desktop/16-selection.png) · [변경 제안](evidence/desktop/17-proposal.png) · [상호 크기 참고](evidence/desktop/21-references.png) · [안내 창](evidence/desktop/52-guide.png)
- [시각 비교 동의](evidence/desktop/49-visual-consent.png) · [합성 검토 의견](evidence/desktop/50-visual-comment.png) · [네이티브 파일 없는 이력](evidence/desktop/51-synthetic-history.png)
- [넓은 편집기](evidence/desktop/01-editor.png) · [작은 창](evidence/desktop/02-small.png) · [인증 선택](evidence/desktop/03-login.png) · [시안 비교](evidence/desktop/04-compare.png) · [전송 확인](evidence/desktop/05-consent.png)
- [유사 검색](evidence/desktop/06-library.png) · [분류 검토](evidence/desktop/07-review.png) · [후보 분석](evidence/desktop/08-skills.png) · [적용 전 비교](evidence/desktop/09-apply.png)
- [그룹 탐색](evidence/desktop/10-discovery.png) · [근거와 예외](evidence/desktop/11-evidence.png) · [작업 간 비교](evidence/desktop/12-history.png) · [내 자료 우선 추천](evidence/desktop/13-personal.png)

합성 파일을 폴더로 등록한 내 자료 10건과 내장 연습 자료 20건을 함께 넣었다. 재실행 후 비슷한 작업에서 먼저 10건을 확인하고, 출처를 연습 자료와 전체로 바꿔 각각 20건과 30건이 표시되는지 확인했다. 단위 시험에서는 숫자 파일명에 폴더 업종을 적용하고 파일명·경로·PDF·문자 인식 사이의 충돌은 보류했다.

시험 중 상호를 줄이면 빈 영역이 커지는 문제가 드러났다. [조판](../src/design.ts)에서 심볼과 상호가 차지하는 폭을 다시 잡아 중앙에 배치했다. 같은 합성 시험에서 상호 너비·높이의 목표 차이 합이 약 17.8%p에서 5.9%p로 감소했다. 이는 선택한 비율과의 차이다. 미적 품질은 사용자가 판단한다. 치과 기준 시안의 기존 PNG 8장과 시험 키트는 유지했다.

[개발 환경 준비](DEVELOPMENT.md#개발-환경-준비) 후 다음 명령으로 재현한다. 경로는 방금 빌드한 ZIP을 지정한다. 인수를 생략하면 현재 배포 ZIP을 검사한다. Mac 검사는 임시 폴더를 만들고 종료할 때 앱과 시험용 프로필을 제거한다.

```sh
corepack pnpm run verify
corepack pnpm run test:desktop
corepack pnpm run test:hig
corepack pnpm run test:subscriptions
corepack pnpm run verify:illustrator
corepack pnpm run demo:catalog
corepack pnpm run test:gallery
corepack pnpm run desktop:pack
corepack pnpm run verify:mac "빌드 결과 폴더/SignageStudio-0.4.0-mac-arm64.zip"
corepack pnpm run desktop:windows
corepack pnpm run verify:windows "빌드 결과 폴더/SignageStudio-0.4.0-windows-x64.zip"
```

## 1. 초기 Phase 0·1 재현 환경

| 확인 항목 | 결과 |
|---|---|
| 호스트 | Darwin 24.2.0, macOS 15.2, Apple Silicon, zsh |
| 개발 도구 | 기본 Node 23.10.0, npm 10.9.2, Git 2.46.0, Corepack 0.32.0. 전역 pnpm 없이 프로젝트 Corepack 캐시의 pnpm 10.18.0 사용 |
| 독립 재현 | 별도 Node 22.14.0, Corepack 0.31.0. 한글·공백이 포함된 새 경로에서 기존 node_modules, dist 없이 캐시를 이용한 오프라인 설치와 두 테스트 모음 통과 |
| Illustrator 탐지 | 두 기본 응용 프로그램 폴더, Spotlight, Launch Services 번들 조회, 원본 `detectIllustrator`에서 설치 또는 실행 대상 미확인. Creative Cloud 설치만으로 Illustrator 설치를 추정하지 않았다. [호스트 기록](evidence/host.json) · [진단](evidence/doctor.json) |
| 실제 앱 명령 | `node dist/src/cli.js illustrator --brief fixtures/dental.json`은 앱을 찾지 못해 종료 코드 2. 자동 실행과 실기 결과 폴더 생성 없음. [기록](evidence/live-attempt.txt) |
| 글꼴 | 시스템에 설치하지 않고 동봉 OTF의 PostScript 이름, SHA-256 및 여섯 글리프 ID 6940, 8376, 5652, 4984, 10328, 1788을 검증했다. 호스트 글꼴 목록은 확인하지 못했다. |

## 2. 빌드와 시험

| 검사 | 실제 결과 | 증거 |
|---|---|---|
| 원본 저장소 | main, v1.2.0, `651cd055cfd15ae5fd51ff7e9a610b1f375f87e8`. 202개 추적 파일 조사 | [인벤토리](evidence/upstream.json) |
| 원본 설치·빌드·타입·린트 | 잠금 파일 고정, 설치 스크립트 끔. build, typecheck, lint 성공 | [원본 감사](UPSTREAM_AUDIT.md) |
| 무수정 원본 Vitest | 12파일, **133 통과, 7 실패**. Windows 경로 표기와 macOS 해석 차이 | [실패 내역](evidence/upstream-tests.txt) |
| POSIX 경로 패치 복사본 | **140/140 통과**. 원본 테스트와 서브모듈 수정 없음 | [통과 내역](evidence/patched-tests.txt) · [커버리지](evidence/coverage.json) |
| 서버 연결과 목록 | 실제 SDK stdio 초기화, Mock 어댑터. 208개 도구와 문서 이름 대조, 131개 JSX 등록 확인 | [감사 기록](evidence/upstream.json) |
| 프로젝트 | TypeScript strict 빌드와 포맷 검사 성공. **49/49 통과**, 건너뜀 0 | [시험별 결과](evidence/project-tests.txt) · [Node 22 재현](evidence/reproduction.json) |
| 실기용 JSX | 실제 원본 함수 중 필요한 7개 연산과 공통 함수, 프로젝트 확장 조합. Acorn ES3 파싱 및 VM의 모의 DOM을 사용한 호출 | [독립 스크립트](../examples/dental/run-signage.jsx) · [모의 시험](../tests/native.test.ts) |
| 고객 확인 화면 | 오프라인 Chrome 159.0.8154.59. 너비 1,440·390·320에서 전체·400·160px을 각각 선택했다. 9조합 모두 가로 초과 0. 다운로드한 PNG 2개의 바이트가 원본과 일치. 외부 요청과 콘솔 오류 0 | [브라우저 기록](evidence/browser.json) |
| 압축 파일 | `unzip -t` 성공. 32파일 중 목록 자체를 제외한 SHA-256 31개 성공. 압축 해제본의 v002 재검증 성공 | [검증 기록](evidence/sample.json) · [키트](DEVELOPMENT.md#격리-시험-키트-만들기) |

### 초기 프로젝트 시험 49개

| 파일 | 수 | 주요 검증 범위 |
|---|---:|---|
| [core.test.ts](../tests/core.test.ts) | 9 | 한국어 단위, 이름과 번호, 모호한 입력 거절, 4m·10m, 글꼴과 내용 누락, PNG 손상, 악화 시 이전 후보 |
| [variation.test.ts](../tests/variation.test.ts) | 2 | 네·여섯 글자와 4규격의 조합 8개, 실제 색 영역 유실 |
| [upstream.test.ts](../tests/upstream.test.ts) | 9 | 원본 한글 요청 오분류, 0.55em 폭, 과대 플랜, 배경 충돌, 저장 요청, 깊은 검사 누락 등 재현 |
| [project.test.ts](../tests/project.test.ts) | 3 | 실제 자식 서버와 Mock 연동, 이력 격리, 병렬 실행, 해시·복원·심볼릭 링크·잘못된 모드와 키트 보호 |
| [native.test.ts](../tests/native.test.ts) | 16 | 실제 ES3 코드를 모의 DOM에서 실행했다. 기존 문서, 누락·대체 서체, 경로 실패, UUID, 잘린 기록, 실측 보정, 복사본·편집 시험 |
| [inventory.test.ts](../tests/inventory.test.ts) | 2 | 5,103개 모의 객체 20페이지, 중단 표시, 직접 부모, 하위 레이어, 그룹, 복합 경로, 자간 구간, 별색 농도 |
| [reference.test.ts](../tests/reference.test.ts) | 4 | 합성 레코드 추출과 계층 검사, SQLite 조회, 400px 별도 이미지 질의, 해시 변경 탐지, 원본 보호 복사 |
| [skills.test.ts](../tests/skills.test.ts) | 4 | 합성·실제 근거 구분, 중복 원본 제외, 검토·해시·단일 대상 확인, 통계 후보와 적용 차단 |

프로젝트 시험의 성공 중 일부는 **원본의 한계가 실제로 재현됐다는 뜻**이다. 예컨대 `executePlan`의 저장 요청 도달 여부는 디스크 대신 Mock 호출 기록에서 확인했다. JSX 시험에서 이름이 `.ai`인 대상은 메모리 가상 파일이다. 실제 AI 포맷 시험이 아니다.

## 3. 서울바른치과 시안

[비교 HTML](../examples/dental/review.html) · [초안 평가](../examples/dental/v001/evaluation.json) · [수정안 평가](../examples/dental/v002/evaluation.json) · [변경 필드](../examples/dental/v002/revision.json)

실물 4,000 × 900 mm, 작업 400 × 90 mm, 1,133.858 × 255.118pt, 축척 1/10. 실물 제작면에 해당하는 2,400 × 540 px, 1,200 × 270 px, 400 × 90 px, 160 × 36 px 미리보기를 두 번 렌더링했다. 로컬 렌더링의 색은 흰색, `#112F54`, `#009D99`다.

| 측정 | 초안 v001 | 수정안 v002 |
|---|---:|---:|
| 작업 글자 크기 | 127.990pt | 146.040pt |
| 자간, 1/1,000 em | −18 | +26 |
| 상호에 배정한 폭의 사용률 | 84% | 100% |
| 원본 0.55em 수식의 폭 | 422.366pt | 481.933pt |
| 번들 OTF 실측 잉크 폭 | 649.803pt | 773.575pt |
| 번들 OTF 실측 잉크 높이 | 114.991pt | 131.208pt |
| 가로 1,200px의 좌우 외곽 여백 | 85 / 149px | 85 / 84px |
| 같은 그림의 심볼과 상호 간격 | 123px | 58px |
| 같은 그림의 최소 빈 세로 열 | 1px | 4px |
| 가로 160px의 상호 잉크 높이 | 16px | 18px |
| 원본 구성 분석기 참고 점수 | 100 | 100 |

### 눈으로 확인한 점

- [초안](../examples/dental/v001/preview-1200.png)에서는 심볼과 상호 사이가 넓고 오른쪽 여백이 왼쪽보다 컸다. 특히 ‘바’와 ‘른’이 만나는 부분이 축소했을 때 촘촘해 보였다.
- [수정안](../examples/dental/v002/preview-1200.png)에서는 글자 크기와 자간을 늘리고 같은 영역 중심에 맞췄다. 심볼과 글자가 한 덩어리로 읽히고 양끝 여백 차이가 줄었다. [160px](../examples/dental/v002/preview-160.png)에서도 상호 윤곽이 더 뚜렷했다. 실제 설치 거리, 소재, 조도에서의 판독성은 별도로 시험해야 한다.
- `business_name` 한 객체의 x, y, fontSize, tracking만 변경했다. 가로 1,200px의 차이 픽셀 49,442개 중 상호 배정 영역과 2px 여유 밖의 변화는 0개였다. [비교 결과](../examples/dental/comparison.json)에서 v002를 권장 후보로 남기고 v001도 보존했다. 점수는 미적 품질의 객관적인 척도가 아니다.

![수정 시안](../examples/dental/v002/preview-400.png)

### 요구 절차별 상태

| 절차 | 상태와 한계 |
|---|---|
| 1. Illustrator 연결 | Blocked. 프로세스와 설치를 찾지 못함. 별도 MCP 연결은 성공 |
| 2~7. 문서·폰트·배경·심볼·문자·측정 | Mock-tested. 실제 SDK와 5개 생성 요소 확인. 글꼴 외곽은 로컬 실제 OTF에서 측정. Illustrator에서는 미검증 |
| 8~11. 배치·렌더링·이미지 관찰 | 로컬 PNG 실행 및 직접 시각 확인. 빈 열, 글자 외곽, 주요 색 유무와 여백 계산. 외부 VLM 연동 없음 |
| 12~13. 부분 수정과 재평가 | 실제 MCP의 구조화된 수정 요청 1건, Mock 세션과 별도 로컬 렌더링. 이전·이후 버전과 해시 관계 확인 |
| 14~16. 편집 AI 저장, 재열기, 편집 가능성 | Implemented, Mock-tested, Illustrator 실행은 Blocked. 네이티브 AI, 아웃라인 AI, PDF가 현재 결과에 없음 |

## 4. 자료 처리와 원본 보호

[합성 자료](../fixtures/references.json) 세 건과 검증한 로컬 시안 1건을 SQLite에 넣고 다시 열었다. 치과 편집 예시와 로컬 시안이 각각 90, 아웃라인 예시가 61, 학원 예시가 27로 정렬됐다. [검색 결과](evidence/retrieval.json)의 visual 값이 null인 이유는 이 질의에 비교 이미지를 제공하지 않았기 때문이다. 별도의 단위 시험에서 이전·이후 400px 이미지의 휘도 격자를 대조했다. 가족 사례, 의미 임베딩과 스타일 학습을 사용하지 않았다.

실제 고객 파일을 찾거나 복사하지 않았다. 준비 절차는 임시 폴더의 시험용 PNG를 이용했다. 파일 덮어쓰기, 원본 폴더 안에 사본 작성, 심볼릭 링크, 해시 변경, 기존 업무 문서가 있는 상황을 각각 시험했다. 매 실행은 독립된 새 경로를 사용했다. 전체 닫기, 자동 설치, 고객 데이터 전송과 보안 설정 변경은 수행하지 않았다.

## 5. 재현 방법

기본 설치·시험은 [개발과 검증](DEVELOPMENT.md)을 따른다. 이 작업 공간에서 선택 시험까지 반복하려면 다음 명령을 사용한다. 브라우저 확인용 CLI는 새 Chrome 프로필을 쓰며 외부 페이지 접속을 차단한다. 화면 검사는 개발 의존성의 Playwright를 공용으로 쓴다. 배포 앱에는 넣지 않는다.

```sh
corepack pnpm run verify
corepack pnpm run verify:sample
corepack pnpm run format:check
node scripts/audit.mjs
corepack pnpm run test:review
```

커버리지는 빌드 복사본의 추적 파일만 또 다른 임시 경로로 복사한 후 그곳에서 `corepack pnpm add -D --save-exact --ignore-scripts @vitest/coverage-v8@3.2.4` 및 `corepack pnpm exec vitest run --coverage.enabled --coverage.provider=v8 --coverage.include='src/**/*.ts' --coverage.reporter=json-summary --coverage.reporter=text`로 측정했다. 원본 패키지나 테스트는 변경하지 않았다.

현재 세션에서 남은 최우선 과제는 [실기 확인 절차](IMPLEMENTATION_PLAN.md)다. 공식 Beta MCP와 원본 프로젝트의 Windows 시험 결과는 참고 자료이며 이 프로젝트의 실기 통과 증거에 포함하지 않는다.
