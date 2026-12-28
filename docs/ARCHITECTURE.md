# 실행 구조

현재는 TypeScript 패키지 하나, 고정된 원본 서브모듈과 ES3 파일을 조합한다. 계약은 [치과 의뢰서](../fixtures/dental.json), [첫 버전](../examples/dental/v001/plan.json), [수정 내역](../examples/dental/v002/revision.json), [선택 결과](../examples/dental/comparison.json)에서 볼 수 있다.

## 같은 Chat에서의 프로그램 교체

[업데이트](UPDATE.md)는 디자인 생성 및 자료 처리와 별도 요청이다. [학습판 MCP](../src/illustrator/chat.ts)는 `signage_update`에 상태, 확인, 설치 동작만 받는다. 현재 버전 확인은 로컬이다. 확인과 설치에만 [전용 모듈](../scripts/update.mjs)이 GitHub의 고정 저장소를 조회한다. 사용자가 입력한 URL, 경로, 실행 명령이나 토큰을 받지 않는다. 초기 설치와 이전 버전의 1회 갱신 절차를 구분한다.

승인된 설치는 GitHub 또는 ZIP에서 쓰던 같은 Chat을 유지한다. 배포받은 프로그램을 별도 경로에 검증하고 로컬 안내 파일과 세 프로젝트 연결 설정을 바꾼다. 교체 전후 검사는 MCP 초기화와 도구 목록만 읽는다. 원래 프로그램과 연결 백업을 남긴다. `References`는 폴더 유형만 확인한다. [교체 시험](../tests/update.test.mjs)은 충돌, 장애, 복구와 정리 경계를 다룬다.

## 주 사용 경로

```mermaid
flowchart LR
  C[Codex · Claude Code · agy] <-->|stdio| M[로컬 간판 MCP]
  M --> E[합성 예제 검색 · 규칙 검증]
  M -->|PNG| R[업종별 검토표]
  M -->|0.7.0 PDF 호환 AI 또는 PDF| DR[파일별 PDF 출력면과 문자 서식]
  M -->|0.7.0 객체 검토 요청| NR[열어 둔 사본과 Illustrator 승인]
  DR --> R
  NR -->|현재 아트보드와 객체 계층| R
  R -->|검토번호와 확인한 작업| S[묶음별 SQLite와 규칙 후보]
  S -->|저장번호와 선택한 항목| T[로컬 디자인 스킬]
  R -->|0.6.0 이상 승인한 그림| F[로컬 CLIP과 측정]
  F --> S
  T -->|사용자가 비교 문장 전송| G[저장한 스킬과 시안 비교]
  P -->|사용자가 만든 시안 한 장| G
  G -->|선택한 기준과 현재 값| O[로컬 비교표]
  P -->|두 시안의 평가와 확인| J[SQLite 수정 기록]
  V -->|사본의 평가와 확인| J
  J --> Q[수정 경험과 비교]
  Q -->|제안 또는 보류| O
  Q -->|새 제안 확인| P
  M --> P[선택과 변경 계획 · 새 시안]
  P --> L[요청한 로컬 연습 PNG]
  P -->|일회용 적용| B[AppleScript 또는 COM]
  B --> A[Illustrator 기본 확인]
  A -->|승인| D[새 사본 또는 새 문서]
  D --> V[객체 및 저장 결과 검사]
```

- [연결 정보](../scripts/chat-workspace.mjs)는 프로젝트별 절대 경로, 제한 시간과 자동 실행 금지를 지정한다. [채팅 서버](../src/illustrator/chat.ts)가 [공통 도구](../src/illustrator/mcp.ts)에 [예제 검색과 검증](../src/catalog/chat.ts)을 추가한다. [전용 컴파일](../tsconfig.chat.json)에는 데스크톱, 인증, OCR 프로세스와 임의 폴더를 탐색하는 도구가 없다. 대화와 로그인은 각 호스트 안에 머문다. 채팅 서비스가 입력과 도구 결과를 처리할 수 있다.
- [세션](../src/illustrator/session.ts)은 선택·계획을 메모리에만 유지한다. 선택을 다시 읽거나 계획을 바꾸거나 취소·실행하면 이전 적용 권한을 폐기한다. 채팅 지침은 다음 사용자 답변을 기다리도록 한다. 기술적 최종 승인 지점은 [Illustrator 기본 확인창](../jsx/approve.jsx)이다. 채팅 서버에 임의 JSX·고객 폴더·범용 저장 명령은 없다.
- [어댑터](../src/illustrator/adapter.ts)는 공유 경로의 디렉터리 생성으로 여러 프로세스 사이의 동시 접근을 제한한다. 미실행 상태에서 앱을 시작하지 않는다. 원본 UUID·내용 해시와 문서 상태, 사본 소유권, 적용 후 객체와 PNG를 확인한다. 실행 중단 뒤 복구는 수동이다.
- [예제 생성기](../src/catalog/samples.ts)는 기존 자료실과 공유한다. 메모리 SQLite에 합성 PNG만 넣고 조회 전용으로 전환한다. 이 검색의 결과는 개인 스킬로 발행하지 않는다.
- [GitHub 설치기](../scripts/setup-learning.mjs)는 `chat:setup:learning`에서 저장소 옆에 `SignageMCP/Chat`과 `SignageMCP/References`를 만든다. [설치 확인](../src/learning/source.ts)은 실제 저장소 경로에서 만든 식별값과 폴더를 확인한다. `--source-learning`은 이 보관 위치와 저장소의 `.work/vision-v1`만 사용한다. ZIP은 묶음 안의 모델을 사용한다. 연결 확인은 MCP 도구 목록의 이름과 도면 형식 스키마만 검사한다.
- [별도 검토 세션](../src/catalog/local-study.ts)은 배포판 전용 인수로 활성화한다. 0.7.0은 `signage_local_skills`의 `format`으로 [AI·PDF 검토](AI_REFERENCES.md)를 선택한다. 설치 경로에서 결정된 `References` 이외의 입력 경로를 받지 않는다. 입력 사본과 검토표, 도면 구조의 해시를 확인하고 [공통 실험실](../src/catalog/lab.ts)로 사람의 선택을 재검증한다. 사용자에게 남기는 파일, 모델에 반환하는 상태와 제한은 [자료 처리](REFERENCE_PIPELINE.md)에 있다.
- [도면 리더](../src/catalog/artwork-reader.ts)는 한 번에 한 파일의 바이트만 격리한 자식 프로세스에 보낸다. [출력면 분석기](../src/catalog/decode.ts)는 기존 자료실의 PDF.js와 Canvas를 사용한다. [네이티브 읽기](../jsx/review-artwork.jsx)는 기존 [브리지](../src/illustrator/adapter.ts)의 잠금과 임시 작업 공간을 공유한다. 둘 다 [동일한 구조 검사](../src/catalog/artwork.ts) 후 검토표를 만든다. Illustrator 객체와 PDF의 그리기 명령은 구분한다.
- [학습판](LEARNING.md)의 [대화 상태](../src/learning/memory.ts)는 사용자 확인 전의 후보와 만료를 관리한다. [이력 저장소](../src/learning/journal.ts)에는 확인한 판단과 철회를 순서대로 추가한다. [사례 검색](../src/learning/preferences.ts)과 [순위 학습](../src/learning/ranker.ts)을 거친 추천도 [새 계획](../src/illustrator/session.ts)의 기존 검증과 적용 승인을 거친다.

## 이전 독립 앱의 구조

```mermaid
flowchart TD
  UI[Illustrator 옆의 도우미] --> IPC[Electron 메인 프로세스]
  IPC -->|stdio| T[간판 MCP 6개 도구]
  C[선택한 외부 MCP 클라이언트] -->|별도의 stdio| U[정보를 최소화한 간판 MCP]
  T --> P[검증한 선택과 일회용 계획]
  U --> P
  P -->|연습| F[로컬 렌더링과 비교]
  P -->|실제 적용| B[기존 AppleScript 또는 COM 어댑터]
  B --> E[Illustrator 안에서 최종 확인]
  E -->|승인| S[새 문서 또는 새로 연 사본]
  S --> H[객체와 PNG 대조 · 저장 기록]
  H --> D[변경 전후 검토]
  D -->|보관 확인| R[(자료실)]
  R -->|검토 완료 사례와 승인 규칙| IPC
  D -->|외부 전송 확인| V[시각 검토 의견]
```

- [도우미](../desktop/companion.js)는 선택 읽기와 수치·한국어 입력을 담당한다. [메인](../src/desktop/companion.ts)이 제안 출처와 식별자를 재확인한다. [내장 클라이언트](../src/illustrator/client.ts)는 작업 시작 시 실행하는 서버의 이름·버전·도구 목록을 확인한다. 외부 서버 응답은 도면의 실제 문구·경로·이미지·객체 UUID를 생략한다.
- [세션](../src/illustrator/session.ts)은 원본 OperationQueue와 검증된 설계·조판 경로를 사용한다. 변환 코드가 들어올 수 없는 형식으로 대상을 지정한다. 계획을 폐기하면 그 계획으로 다시 실행할 수 없다. [호스트](../src/illustrator/adapter.ts)는 Illustrator 자동 시작을 끄고 [JSX 모듈](../src/illustrator/script.ts)을 허용 목록에 따라 조립한다. 문서와 사본 선택, 실제 저장은 [세부 조건](ILLUSTRATOR_COMPANION.md)을 따른다.
- [이력](../src/illustrator/history.ts)은 승인된 성공 기록과 처리 중단 폴더를 구분한다. 열 때 시작 사본과 편집본의 해시를 대조한다. 두 PNG의 차이는 채널 중 하나라도 8 이상 달라진 픽셀의 비율이다. 미리보기의 변경량이며 개선 점수가 아니다.
- [시각 검토](../src/desktop/visual.ts)는 원본 파일이나 경로를 전송하지 않는다. 요청마다 승인한 검토 이미지 한 장에 큰 버전과 160px 이하의 작은 버전을 배치한다. 큰 버전의 목표 폭은 최대 1,200px이며 1 MiB까지 줄이지 못하면 중단한다. **이미지에 보이는 문구는 전송된다.** 응답은 제한된 항목의 의견 1~4개와 선택·판단 유보만 받는다. 실제 모델 및 Adobe 결과와의 결합은 미검증이다.
- 아래 1~4절은 최초 치과 기준 시험이다. 작업자의 기존 선택을 수정하는 도우미와 시작 조건·산출물이 다르다. 디자인 생성기는 함께 사용한다.

## 기준 시안의 별도 검증 경로

```mermaid
flowchart TD
  A[한국어 예문 또는 JSON] --> B[BriefSchema 및 실물 치수]
  B --> C[한글 외곽 측정 및 전용 배치]
  C --> D[원본 validatePlan 및 compilePlan]
  D --> E{실행 모드}
  E -->|기본| F[stdio MCP와 MockAdapter]
  E -->|실기 명시| G[설치 및 실행 확인]
  F --> H[fontkit과 resvg의 로컬 PNG]
  G --> I[제한된 JSX와 원본 OS 어댑터]
  I --> J[저장과 재열기 후 Illustrator PNG]
  H --> K[문구와 기하 및 픽셀 검사]
  J --> K
  K --> L[검증된 버전별 체크포인트]
  L --> M{초안인가}
  M -->|예| N[상호 한 개의 위치 크기 자간 수정]
  N --> D
  M -->|아니요| O[버전 비교와 추천 후보 보존]
  O --> P[오프라인 HTML]
```

## 1. 입력에서 플랜까지

- [brief.ts](../src/brief.ts)는 NFC로 통일한 상호와 단위가 붙은 두 숫자를 사용한다. 가로·세로는 mm로 저장한다. 예문에 나온 흰색과 남색은 정해진 팔레트를 선택하는 제한 문법이다. 모호한 규격, 지원하지 않는 추가 문구와 잘못된 번호는 거절한다. 일반적인 한국어 이해를 제공하지 않는다.
- [font.ts](../src/font.ts)는 해시가 고정된 Pretendard ExtraBold OTF에서 코드 포인트와 글리프 ID를 확인한다. 글꼴 내부 단위의 위치와 advance를 구하고 자간 × em / 1,000을 더해 실제 잉크 외곽을 합친다. 빈 글리프와 지원하지 않는 문자는 중단한다. 시스템 폰트 대체를 사용하지 않는다.
- [design.ts](../src/design.ts)는 흰 배경, 심볼 경로 세 개, 상호와 입력된 경우에만 전화번호를 만든다. 상호·심볼·배경 순서의 세 레이어를 생성한다. 상호를 넣을 영역은 높이 제한과 실제 글자 폭으로 정하고 심볼과 함께 가운데 정렬한다. 글자 하나를 이미지로 삽입하지 않는다. Illustrator에서는 point text와 닫힌 베지어 경로를 쓴다.
- 원본의 검증과 컴파일을 거친 **최종 생성 목록**에서 자동 배경을 포함한 중복 이름과 허용되지 않은 객체를 다시 거절한다. 신규 문서만 허용하고 실제 JSX에는 `stopOnError=true`를 전달한다.

### 단위

일반적인 계산은 `작업 pt = 실물 mm × workingScale × 72 / 25.4`다. 입력이 생략되면 일반 문서 한도와 높이의 75%에 해당하는 글자 크기가 모두 들어갈 때 1배, 그 외는 0.1배를 시도한다. 75%는 이 템플릿의 보수적 선택이다. 최종 문서 1~16,383pt, 글꼴 1~1,296pt를 별도 검증한다. 가로세로비는 2.8~7이다.

예제에서 실물은 4,000 × 900 mm, 작업 문서는 400 × 90 mm, 확대 배수는 10이다. 작업 좌표는 왼쪽 위가 원점인 pt이며 아래가 양수다. JSX는 아트보드 좌표와 y 반전을 쓴다. 2,400px PNG의 배율은 211.67%이고 실물 폭 기준 약 15.24 ppi다. 이는 미리보기의 해상도다. 인쇄 해상도, 래스터 효과 설정, ICC 프로파일은 미확정이다.

## 2. 생성과 관찰

### 기본 모드

[mcp.ts](../src/mcp.ts)의 SDK 클라이언트는 매 프로젝트마다 새 자식 프로세스를 연다. `ILLUSTRATOR_ADAPTER=mock`, 자동 실행 끔, stdio, 프로젝트 전용 허용 경로로 고정한다. 서버 버전과 어댑터를 검사한 다음 아래 호출만 사용한다.

```text
illustrator_status
validate_design_plan → execute_design_plan → get_design_plan → inspect_document → critique_design
validate_design_plan → revise_design       → get_design_plan → inspect_document → critique_design
```

서버가 저장한 플랜과 수정 이력, 레이어·이름·텍스트·크기 및 가용한 속성을 검증한다. Mock의 PNG는 unavailable이다. [render.ts](../src/render.ts)가 같은 컴파일 결과로 메모리 안의 벡터 도형과 글리프를 그려 PNG를 만든다. 이 결과는 `local-fontkit`, 객체 키는 `local:`로 표시한다. [mock-mcp.json](../examples/dental/v002/mock-mcp.json)은 프로토콜 증거, [inspection.json](../examples/dental/v002/inspection.json)은 로컬 측정 증거다. 두 출처를 혼합하지 않는다.

### 두 버전 검증용 Illustrator 명시 모드

[native.ts](../src/native.ts)의 `liveStage`는 실행 중인 앱을 확인하고 [library.ts](../src/library.ts)에서 원본 ES3 선언을 골라 가져온다. 직접 재사용하는 등록 연산은 `execute_plan`, `draw_rectangle`, `draw_pen_path`, `add_text`, `preflight_document`, `save_document_as`, `export_png`다. 여기에 `signage_proof` 한 개를 등록한다. 구성 데이터는 이스케이프한 리터럴로 전달하며 전체 저장·전체 닫기·인쇄 작업은 포함하지 않는다. Acorn의 ES3 구문 검사를 통과해야 한다.

[signage.jsx](../jsx/signage.jsx), [inventory.jsx](../jsx/inventory.jsx), [checkpoint.jsx](../jsx/checkpoint.jsx) 순서로 조합한다. 실행은 다음 제약을 지킨다.

1. 기존 문서가 없을 때만 시작한다. 새 문서가 유일한 활성·고정 문서인지 확인한다. OS 어댑터의 자동 실행은 꺼져 있다. 버전별 작업은 한 번의 스크립트로 묶는다.
2. 정확한 폰트와 규격을 먼저 확인한다. 지역화된 기본 레이어 이름에 의존하지 않는다. 원본 생성기에서 실패·경고·수량 불일치가 있으면 중단한다.
3. 심볼 경로만 그룹화한다. 글자 복제본을 아웃라인으로 전환해 경계를 재고 즉시 제거한다. 목표 외곽과 비교해 허용 범위에서 크기와 위치를 보정한다. 문자별 이름·크기·자간, 가시성, UUID, 영역, 겹침을 검증한다.
4. 계층 검사기는 직접 부모만 수집한다. 명시적인 스택으로 하위 레이어, 그룹, 복합 경로를 방문하며 페이지 단위로 결과를 넘긴다. 마지막 수량과 UUID 검증이 실패하면 폐기한다. 큰 문서의 기본 한도는 레이어 포함 100,000행, 100,000문자, 깊이 128이다. 고정 시안은 더 작은 64행·256문자로 제한한다.
5. 저장 전 검증을 통과하면 새 폴더에 `editable.ai`를 저장하고 그 경로만 닫는다. 다시 열어 UUID·내용·글리프 경계·폰트·기하를 대조하고 네 해상도로 내보낸다. 복제한 상호를 수정해 편집 가능성을 확인한다.
6. 수정은 v001 파일의 새 복사본에서 수행한다. `business_name` 하나의 이름과 UUID가 모두 일치해야 한다. v002에서 별도의 임시 사본을 열어 윤곽선을 만들고 `outline-review.ai`로 저장한다. 다시 연 검토본에 텍스트가 남지 않고 결과 그룹이 있는지 확인한다. 성공 후에만 직접 만든 임시 파일 두 개를 정리한다.

컴퓨터 간 이동용 `run-signage.jsx`는 검증된 두 계획을 이미 포함한다. 해당 파일의 두 번째 계획은 로컬 관찰에서 결정된 수정이다. Node로 직접 실행하는 `illustrator`는 첫 실기 PNG를 관찰한 뒤 수정 계획을 선택한다. 둘 모두 Adobe 호스트 검증이 남아 있다.

## 3. 평가와 버전

[quality.ts](../src/quality.ts)는 내용·기하 검사와 PNG 디코딩을 분리한다. 배경과 심볼의 채우기, 외곽, 전화번호와 상호, 축척 및 잘림을 검사한다. 픽셀 분석은 배경과의 색 거리, 글자 윤곽, 빈 열, 좌우 여백, 심볼 간격, 축소 높이와 주요 색 유무를 본다. 빈 열이 문자 경계와 항상 같지는 않다. 원본 `analyzeComposition` 결과를 참고값으로 남기고 점수만으로 승인하지 않는다.

[project.ts](../src/project.ts)의 `propose`는 1,200px 상호 영역의 최소 빈 열이 3 미만이면 자간 +26, 나머지는 +12를 시험한다. 최초 사용 폭·높이 비율 0.84를 1.0으로 변경한다. `revisePlan` diff는 상호의 x, y, fontSize, tracking만 허용한다. 한 번 재렌더링 후 수정 외 객체와 1,200px 그림의 비대상 픽셀을 대조한다. 래스터화 오차용 2px 여유가 있다. 지적 사항이 늘거나 축소 높이가 줄어들면 새 후보를 자동 채택하지 않는다. 안전 검증 자체가 실패하면 `incomplete.json`을 남기고 결과 확정을 중단한다.

[checkpoint.ts](../src/checkpoint.ts)는 신규 폴더와 배타적 쓰기를 이용한다. 버전별 파일 목록, SHA-256, 이전 버전의 체크포인트 해시, 출처, 제작 승인 여부를 기록한다. 검증은 실물 치수, 컴파일과 평가를 재계산한다. 복원은 새 폴더에서만 한다. 해시는 우발적 변경을 감지하며 서명이나 발신자 인증은 제공하지 않는다. 휴대용 결과는 [proof.ts](../src/proof.ts)로 실행 기록, 파일 크기와 PDF 호환 헤더, 양쪽 버전의 측정 및 픽셀 변화까지 읽기 전용으로 대조할 수 있다. 실제 편집 가능성은 Illustrator에서 확인해야 한다.

## 4. CLI의 객체 스냅샷과 검증용 색인

- [staging.ts](../src/staging.ts)는 명시한 폴더와 하위 폴더에서 허용한 확장자만 새 파일로 복사한다. 숨김 항목과 심볼릭 링크는 건너뛴다. 원본과 사본의 해시를 대조하며 일괄 열기·분석은 하지 않는다.
- [reference.ts](../src/reference.ts)는 완전한 스냅샷에서 레이어·그룹, 색과 서식 구간을 읽는다. `normalizedBounds`는 x, y, 너비, 높이를 각 축 길이로 나눈 값이다. 실물 축척 미상은 null이다. 선언·관찰·추정을 구별한다. 역할은 이름과 글자 크기 기반 초기 가설이다.
- SQLite 행에는 ID, 해시, 업종, JSON이 들어간다. 검색은 업종 40, 비율 25, 이름 길이 10, 로고 5, 색 5, 라이브 텍스트 5, 선택적 PNG 유사도 10의 임시 가중치다. 이미지가 없을 때 점수에 넣지 않는다. 점수는 선택 순서 확인용이다.
- 실제 레퍼런스 자동 적용, 승인 규칙과 학습, 고객 데이터 외부 전송은 꺼져 있다. `stage`와 로컬 인덱스는 암호화 저장소가 아니므로 업무용 권한과 보관 정책이 별도로 필요하다.

### 디자인 규칙 후보

[skills.ts](../src/skills.ts)의 `proposeSkillDrafts`는 검색과 별개다. 원본 파일 해시, 사용 허용, 확인한 업종과 상호 객체 UUID가 일치하는 사례를 업종별로 모은다. 같은 해시는 한 번만 센다. 편집 가능한 가로형 상호의 정규화된 폭·높이 최솟값, 중앙값, 최댓값과 근거 해시를 남긴다. 텍스트 내용은 담지 않는다. 기본 표본 수 3은 조정할 수 있는 시험값이다.

CLI 검증용 입력은 `simulation`, 실제 검토 전 후보는 `awaiting-review`로 구분한다. 둘 다 `applied=false`다. 이 기준 시안에는 승인된 실제 작업물 근거가 0건이다. 데스크톱 앱의 미리보기 기반 스킬 경로는 아래와 같이 별도 구현했다.

## 5. 데스크톱과 로컬 자료실

```mermaid
flowchart LR
  UI[한국어 편집기] -->|제한된 IPC| M[Electron 메인]
  M -->|원본 복사| I[로컬 등록 프로세스]
  I --> P[페이지별 영상 분석 · Vision]
  P --> D[(로컬 SQLite)]
  D --> Q[특성 필터 · 유사 작업]
  D --> R[그룹과 규칙 발견]
  R --> H[반례 검사 · 사용자 선택]
  H --> S[버전별 디자인 스킬]
  Q --> V[비율 탐색 · 재렌더링]
  S --> V
  V --> UI
  M -->|개별 요청 확인| A[선택한 AI]
  A --> J[제한된 변경 제안]
  J --> UI
  M -->|사용자 저장| W[작업 프로세스]
  W --> T[검증된 두 시안 · 새 폴더]
```

- [메인](../src/desktop/main.ts)은 로컬 주 프레임과 [preload](../desktop/preload.cjs)의 지정 작업만 받는다. 렌더러의 Node 통합, 새 창, 외부 네트워크와 권한 요청을 차단한다. [메뉴와 안내 창](../src/desktop/menu.ts)은 별도 모듈에서 관리한다. 안내 창은 스크립트와 preload를 사용하지 않는다. 로컬 UI는 [도우미](../desktop/companion.js), [편집기](../desktop/studio.js), [페이지 전환](../desktop/pages.js), [자료실](../desktop/library.js), [분류·상호 검토](../desktop/reference.js), [디자인 스킬](../desktop/skills.js), [작업 기록](../desktop/history.js), [연결과 전송 확인](../desktop/accounts.js)으로 구성한다.
- [명령 처리](../src/desktop/child.ts)는 환경 변수를 좁힌 별도 프로세스에서 실행한다. 패키지에서는 내장 Node를 사용한다. 렌더링 작업과 자료 등록 과정에 모델 키를 보내지 않는다. [작업 관리](../src/desktop/workspace.ts)는 재열기에서 두 버전의 계획과 모든 PNG를 재계산한다. [작업 연결](../src/desktop/lineage.ts)은 이전 수정안 해시를 확인하고 실제 반영한 필드와 출처를 남긴다. `comparison.json`의 모델·참고 정보는 하위 렌더러를 설명한다. 상위 입력에서 반영한 출처는 `studio.json`을 확인해야 한다.
- [참고 자료 처리 문서](REFERENCE_PIPELINE.md)에 앱 전용 SQLite 스키마, 20건 예제, 검색 가중치, 그룹 탐색, 검증 표본, 선택 승인 및 적용 중단 조건을 적었다. CLI의 구조 스냅샷은 원본 서식·객체 근거를 보존하고, 데스크톱은 이미지에 보이는 특성을 별도로 취급한다. 두 DB를 하나로 간주하지 않는다.

## 6. 모델과 권한 경계

- [계정 보관](../src/desktop/vault.ts)은 Electron safeStorage를 쓰고 암호화할 수 없으면 계정 저장을 거부한다. [ChatGPT 로그인](../src/desktop/chatgpt.ts)은 [로컬 앱 인증 절차](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)에 맞춰 기본 브라우저, 임시 루프백 포트, PKCE, 상태값과 nonce, 발급자·대상·서명·만료 검증을 사용한다. 설치 호스트 ID와 계정별 client ID를 유지한다. 갱신 요청은 직렬화한다. 재사용이 불가능해진 토큰과 일시 오류를 구분한다.
- [ChatGPT 플랜](../src/desktop/providers.ts)은 계정별 표시 가능한 모델 순서를 유지한다. 로그인 토큰에 플랜 사용 범위가 있는 경우에만 [Responses API](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference)에 `store: false`, `stream: true`로 요청한다. 완료 이벤트를 받아야 제안으로 인정한다. [통신 모듈](../src/desktop/network.ts)이 허용한 경로만 요청한다. 계정과 플랜을 자동으로 전환하지 않는다.
- [공식 앱 연결](../desktop/delivery.js)은 직접 전달과 도구 연결로 나뉜다. [확장과 설정](../src/subscription/integration.ts)은 이 기기에서 사용하는 앱의 절대 경로로 만든다. [계정 창과 외부 앱 열기](../src/desktop/accounts.ts)는 허용한 주소만 받는다. 0.3 시절 개발자 키 경로는 제거했다. 이전 계정과 이력 형식은 읽을 수 있다.
- `--subscription`을 명시한 [별도 MCP 프로세스](../src/illustrator/server.ts)는 Illustrator 도구 6개와 [요청과 제안](../src/subscription/tools.ts) 2개를 제공한다. `--panel`의 내부 정보에 접근할 수 없다. [전송 세션](../src/subscription/exchange.ts)은 128비트 일회용 코드로 주소와 키를 각각 파생한다. macOS는 사용자 권한으로 제한한 Unix 소켓, Windows는 명명된 파이프를 쓴다. AES-256-GCM으로 요청·응답 방향을 구분한다. 승인된 본문을 한 번 읽고 형식에 맞는 답변 한 건을 받는다. 사용자 검토 전에 같은 검증기를 다시 실행한다. 공식 앱은 간판공방의 계정과 토큰을 공유하지 않는다.
- [상위 모델 제어](../src/desktop/agent.ts)는 화면에서 확인한 요청과 모델에 연결된 일회용 전송 확인을 5분만 유지한다. 변경 결과에 허용된 필드, 명시한 신규 문구와 번호·규격, 대비, 조판 가능성을 검사한다. 모델의 문장을 실행하거나 파일 경로를 받지 않는다. 사용자가 수정안을 반영하고 직접 저장한다.
