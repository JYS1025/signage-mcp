# 기능 차이와 재사용 판단

2026-12-15에 고정한 원본, 12월 16일의 기존 앱 0.4와 채팅판 0.5, 12월 18일의 학습판 0.6을 비교한다. [소스 감사](UPSTREAM_AUDIT.md)와 [실행 증거](TEST_REPORT.md)를 함께 본다.

- **Implemented**는 코드가 존재함을, **Source-verified**는 소스에서 동작을 확인했음을 뜻한다.
- **Mock-tested**는 실제 프로세스의 Mock, 메모리 DOM, 합성 레퍼런스 시험에 쓰인다. 로컬 PNG·SQLite·브라우저는 표에 실제 실행 범위를 함께 적었다.
- **Illustrator-tested**는 Adobe 앱에서 직접 열고 확인한 항목에만 쓴다. 이 환경에서는 해당 항목이 없다.
- **Partially verified**는 일부 조건이나 입력만 확인한 경우, **Not implemented**는 미구현, **Blocked**는 외부 조건 때문에 실행하지 못한 경우다.

## 현재의 우선 경로

| 기능 | 재사용과 추가 구현 | 검증 상태 |
|---|---|---|
| [호스트에서 직접 호출](CHAT.md) | 기존 6개 작업을 [공통 서버](../src/illustrator/mcp.ts)로 분리했다. 프로젝트 범위에서 기존 대화와 로그인만 사용한다. | Codex CLI 실제 통신과 모의 모델 기본 2회·배포판 5회 대화, Claude Code 실제 연결, agy 설정 검사. 실계정과 agy 대화 호출은 미검증 |
| 선택·적용 보호 | 기본 확인창, UUID·SHA-256 대조, 한 번 쓰는 계획과 프로세스 간 잠금. 실제 도면의 문자와 그림은 반환하지 않는다. | 메모리 DOM·SDK·프로세스 검사 통과. 실제 승인·호스트 렌더링과 쓰기는 Blocked |
| 설계·예제·스킬 | 입력 양식, 조판·렌더링과 합성 예제 20건의 [검색과 검증](../src/catalog/chat.ts)을 호출한다. 0.5.0 묶음은 [PNG 검토와 선택 저장](../src/catalog/local-study.ts)도 제공한다. | Mac의 Codex 실행기에서 합성 PNG 6건으로 묶음별 SQLite, 후보와 스킬 저장 검증. 개인 자료의 대화 검색·자동 적용, AI 객체 직접 수집과 실제 가족 사례 검증은 남았다. |
| [학습판의 지식 추출](LEARNING.md) | 0.6.0에 로컬 CLIP과 측정값의 교차 확인, 승인한 시각·수치 규칙을 새 시안과 비교하는 기능을 추가했다. | 실제 추론과 합성 PNG 검증. 한글 OCR, 실제 작업물에서 추출한 규칙의 정확도와 스타일 재현성은 미검증 |
| [AI·PDF 도면](AI_REFERENCES.md) | 학습판 0.7.0에서 출력면과 문자 구간을 읽고 상호 글꼴·크기 비율을 검증한다. 사용자가 연 사본은 별도 승인 후 계층과 자간을 읽는다. | 출력면은 합성 시험, 네이티브 객체는 모의 DOM 시험. 실제 Illustrator에서 다중 탭·대체 글꼴·링크·내보내기를 검증해야 한다. |
| [수정 경험](../src/learning/memory.ts) | 명시한 채택·반려·철회와 두 시안의 비교를 기록한다. 유사 주문의 후보를 골라 순위를 다시 학습한다. | Codex CLI와 모의 모델 30턴, 두 선호 방향의 합성 시험. 실제 사본 이력은 Mock-tested. 실사용 제안 효과, 이력 삭제·이전과 다중 사용자 분리는 남아 있다. |
| 배포 | 전용 TypeScript 빌드와 플랫폼별 Node 포함. 데스크톱 UI와 로그인 코드를 제외한다. | Mac 압축본 실행, Windows x64 정적 검사. 실제 배포 서명·공증은 미검증 |

## 기존 앱과 공통 기능의 범위

| 기능 | 재사용과 추가 구현 | 검증 상태 |
|---|---|---|
| 선택 읽기·수정 | 기존 OperationQueue와 OS 실행기를 이용한다. [특화 MCP](ILLUSTRATOR_COMPANION.md)에서 1~4개를 확인하고 현재 앱의 사용자가 승인해야 새 사본에서만 일괄 적용한다. | 실제 Mac 앱과 SDK stdio 통신, 연습 이미지, 메모리 Illustrator DOM 통과. COM·Apple Events·실제 저장은 Blocked |
| 배율·문구·이력 | 새 간판은 실물 mm와 작업 축척을 기록한다. 기존 문서는 작업 mm만 적용한다. [기록 검사](../src/illustrator/history.ts)가 편집본·원본 사본의 해시 변경을 표시하고 PNG 변경 시 조회를 차단한다. | Mock-tested. 실제 도면 UUID 유지·편집 가능성과 실물 치수 확인 필요 |
| 사용자 인터페이스 | [Apple HIG를 참고한 설계](HIG.md)로 작은 도우미와 큰 작업대, 별도 로컬 안내 창, 그림 안내, 설치 없는 [두 자료 비교](evidence/gallery/1340-compare.png)를 구현했다. | Mac 패키지와 Chrome에서 실행. 실제 VoiceOver와 한글 IME 사용자 작업, 도킹 패널과 배포 공증은 남아 있음 |
| 복수 항목 변경과 이미지 비평 | 한글 로컬 지시와 숫자 조절 또는 승인한 외부 모델 제안. 합성 PNG로 전송, 취소, 비교 의견과 명령 거부를 시험했다. | Mock-tested. 실계정 VLM의 품질과 반복 자동 수정·채택은 미검증 또는 미구현 |

## P0 신뢰성

| 필요한 도구 | 원본에서 확인한 기능 | 이번 구현과 검증 | 실기에서 남은 일 |
|---|---|---|---|
| `measure_text` | `estimateBox`와 point text의 geometricBounds 위치 보정 | `src/font.ts:shape`와 `jsx/signage.jsx:Sign.measure`. OTF 측정 실행, 복제 후 윤곽선 측정은 Mock-tested | 실제 서체 버전, 커닝, 재열기 후 외곽 오차 |
| `fit_text_to_box` | 문자 스타일·배치 | `fit`, `nameFit`, `Sign.fit`. 지정 영역을 넘지 않게 크기와 중심을 조절하고 Illustrator 예상 차이 ±4% 이내만 보정. Mock-tested | 다양한 한글·혼합 문자와 글꼴의 허용 오차 보정 |
| `inspect_document_full` | `inspect_document`는 group 재귀와 상한이 일치하지 않음 | `jsx/inventory.jsx:Sign.inventory` 직접 부모 확인, 하위 레이어·그룹·복합 경로 순회, 페이지 콜백, UUID·수량·잘림 대조. 모의 5,103개 통과 | Adobe 컬렉션별 자식 포함 규칙과 대형 파일 메모리·시간 확인 |
| `update_by_uuid` | `MCP.find`는 UUID 지원, `update_elements`는 이름 단위로 여러 개 갱신 | `Sign.one`, `Sign.revise`. 두 버전 시험은 이름 유일성과 UUID로 상호 한 개만 수정한다. 도우미는 `Guide.changeCopy`로 복사본의 단일 UUID를 각각 대조한다. Mock-tested | AI 저장·복사·재열기 후 UUID 안정성. 불일치 시 중단 유지 |
| `check_korean_fonts` | `check_fonts`, `resolveFont`는 후보 대체 가능 | 번들 해시·글리프 ID, `Sign.guards`의 정확한 이름과 문자별 `Sign.checkFont`. 폰트 누락·대체 재현. Partially verified | 설치 서체 전체 목록과 버전, Illustrator 렌더링에서의 실제 누락 글리프 판별 |
| `create_scaled_document` | 포인트 단위 변환, 디렉터리별 문서 생성 | `dimensions`와 `compileChecked`에서 실물과 문서 단위 분리, 4m·10m 시험. Mock-tested | mm 환산과 아트보드의 실기 일치, 출력소 배율 계약 |
| `verify_required_content` | `executePlan`의 이름 집합·경고 검사 | `inspectContent`와 `Sign.inspect`가 상호·입력된 번호·위치·경계·글꼴·불투명도·심볼·색을 확인. Mock-tested | 여러 줄 문자, 주소, 지정 로고 파일은 미지원. 이 입력은 허용하지 않음 |
| `save_checkpoint` | 플랜 저장과 실행 기록 | `seal`, `verify`, `restore`로 버전 파일 목록·해시·계획 재컴파일·재평가. 로컬 실행. `Sign.checkpoint`의 실파일 저장은 Blocked | 실기 결과를 `check-proof`와 수동 편집 시험으로 대조 |

위 명칭은 요구 기능을 가리킨다. 새 MCP 도구 8개를 원본 서버에 등록했다는 뜻은 아니다. 독립 실행 JSX 및 상위 TypeScript 모듈에서 제공한다.

## P1 시안 품질과 이전 상태

| 필요한 도구 | 재사용과 추가 구현 | 상태 |
|---|---|---|
| `extract_text_runs` | 기존 `MCP.info`에 연속 문자별 폰트·크기·자간·행간·채우기 구간과 별색 농도 추가 | Mock-tested. 세로 문자, 대체 글리프, 특수 효과 전부를 보장하지 않음 |
| `measure_glyph_bounds` | `Sign.measure`로 텍스트 한 줄 전체의 윤곽선을 재고 복제본을 정리. 로컬에서는 각 글리프 외곽과 위치 사용 | Partially verified. 실기에서 개별 글리프 좌표는 미구현 |
| `export_multiscale_preview` | `export_png` 재사용과 로컬 벡터 렌더러의 2,400·1,200·400·160px 출력 | 로컬 PNG 8장 생성, Adobe 내보내기는 Blocked |
| `create_signage_template` | 원본 구조화 플랜에 가로형 4개 업종의 시험 심볼과 공통 조판. 세 레이어, 베지어 곡선 3개, point text와 선택 전화번호 | Mock-tested. 사용자 `.ait` 교체 영역 매핑은 Not implemented |
| `signage_preflight` | `preflight_document`와 간판별 기하·내용·픽셀 검증을 결합 | Partially verified. 실물 공정·ICC·재단선·최소 획 기준은 미확정 |
| `compare_rendered_versions` | 양쪽 여백, 실제 색 영역, 축소 글자 높이, 1,200px 전후 픽셀 차이 및 HTML 비교·PNG 저장 | 로컬 PNG 디코딩, 오프라인 브라우저 실행. 선택한 PNG의 AI 요청은 Mock-tested. 실계정 VLM 평가는 미검증 |
| `restore_checkpoint` | 검증된 버전만 새 경로에 배타적으로 복사하고 동일 해시 확인 | 로컬 실행. 이미 열려 있는 Illustrator에 덮어쓰지 않음 |

## P2 자료 활용과 최종 제품

| 범위 | 현재 | 제약과 다음 작업 |
|---|---|---|
| A. 폴더 등록 | [등록기](../src/catalog/import.ts)와 [디코더](../src/catalog/decode.ts)가 로컬 복사본 해시를 확인하고 PNG·JPEG·다중 PDF와 PDF 호환 AI 데이터를 페이지별로 분석한다. 사용자 수정과 이미지 분석을 분리한다. | 로컬 실측 및 호환 PDF 메모리 시험. 실제 가족 AI 파일과 비호환 AI의 객체 분석은 Blocked. |
| B. 색인과 유사 시안 | [SQLite 자료실](../src/catalog/catalog.ts)에서 분류·특성·태그·사용 동의 필터, 유사도와 근거 표시, 다시 열기와 제외를 구현했다. 기기 내 Vision 특징 벡터와 휘도·비율·색 등을 결합한다. | 연습 20건, 네 질의, 실제 Mac에서 확인. 실사용 선호도와 대규모 성능 미검증. |
| 아웃라인 글자와 서체 후보 | [Vision OCR](../src/catalog/ocr.ts)로 미리보기에서 업종과 상호 글자 수를 추정한다. 원문은 보관하지 않는다. | Partially verified. 개별 벡터와 글자 매칭, 원본 서체 후보 계산은 Not implemented. |
| C. 디자인 스킬 | [분석기](../src/catalog/lab.ts)가 업종별 그룹과 세부 차이를 찾고, 중복 제거 후 10개 항목을 검증한다. 근거 이미지와 예외를 확인하고 항목별로 승인·중지·재등록할 수 있다. | 실제 앱에서 합성 자료로 등록·적용·근거 철회까지 확인. 실제 가족 스킬 0건. 편집용 고객 템플릿 별도 개발 필요. |
| D. 상위 에이전트 | [한국어 의도와 제한된 제안](../src/desktop/agent.ts), [ChatGPT 플랜](../src/desktop/providers.ts)과 [Claude·Gemini 공식 앱 전달](SUBSCRIPTIONS.md). 선택한 자료의 분류와 집계 기반 규칙 검사 선택. | 모의 로그인과 실제 별도 MCP 프로세스 왕복 확인. 공식 앱에서의 설치와 실제 계정 로그인·가용 모델·사용량·응답 품질 미검증. 임의 스크립트나 파일 명령은 제외. |
| E. 관찰과 개선 | 초안과 수정안의 글리프·PNG 검사. [참고 배치 적용](../src/catalog/agent.ts)은 2회까지 비율을 측정·조정하고 제안 전후를 비교한다. | 로컬 실행. 전송 동의 후 [검토 의견](../src/desktop/visual.ts)까지 모의 검증. 실계정·Illustrator 이미지와 자율 채택, 제작 승인은 미검증. |
| F. 독립 앱 | 한국어 Electron 앱과 내장 실행 환경, 폴더 등록, 분류·스킬 탭, 작업 기록·비교·열기, PNG 저장과 실기용 JSX ZIP을 구현했다. [배포본 시험](evidence/desktop/qa-report.json) 참조. | Apple Silicon macOS 15.2 실행 확인. Windows x64 ZIP은 정적 검사만 통과. Apple 공증, Intel Mac 빌드, 음성 입력, 업데이트와 인쇄 제작용 PDF는 Not implemented. |

## 제작용 확정을 막는 조건

실제 Illustrator 검증, 입력 문구·규격 승인, 글꼴과 로고 사용 권한, 출력소의 소재·색상·재단 조건이 필요하다. 시험용 `outline-review.ai`는 실기 경로의 두 번째 버전을 곡선화한 검토 대상이다. 코드 어디에서도 제작 승인 상태를 참으로 만들지 않는다.
