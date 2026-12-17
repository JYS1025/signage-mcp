# Illustrator-MCP 독립 감사

2026-12-15 기준. [원본 고정 커밋](https://github.com/axcel-blade/Illustrator-MCP/tree/651cd055cfd15ae5fd51ff7e9a610b1f375f87e8)과 [로컬 서브모듈](../vendor/Illustrator-MCP)을 기준으로 한다. 이 문서의 `src/`와 `illustrator-scripts/` 경로 및 행 번호는 모두 이 커밋의 파일에 해당한다. 별도 표기가 없는 소스 판단은 **Source-verified**다.

## 결론

라이선스와 기술 구성이 재사용에 적합하다. 구조화 설계와 도형 생성, MCP 호출, 브리지는 유지한다. 사업장 원본을 열거나 완성본을 확정하는 권한을 일반 MCP 명령에 위임하기에는 검증이 부족하다. 간판용 실행기는 새 파일, 정확히 한 개의 대상, 경고 없는 실행, 저장 전후의 실측과 복사본 검사로 범위를 좁혔다. Adobe 앱이 없어 **Illustrator-tested** 항목은 0건이다.

## 확보한 버전과 범위

| 항목 | 독립 확인 결과 |
|---|---|
| 접근 | GitHub 원격 조회, clone과 submodule 등록 성공. 로컬 Git 최상위는 비어 있던 작업 폴더에 초기화했고 공개 원격을 추가하지 않았다. |
| main, v1.2.0 | `651cd055cfd15ae5fd51ff7e9a610b1f375f87e8`, 2026-11-23. 원격 HEAD, main, `v1.2.0^{}`가 같은 커밋을 가리킨다. 주석 태그 객체 자체는 `f019599ed8304964e13d9eac99f1ed00ab5c5586`이다. `origin/develop`의 `5f44ebf`와 트리 차이 없음 |
| 최근 변경 | `f3317b0`에 `save_file`, `open_file`, `03e087f`에 단위·E2E 시험, `cf30b5a`에 파일 메뉴 도구와 검증, `65538b0` 릴리스. [변경 이력](https://github.com/axcel-blade/Illustrator-MCP/blob/651cd055cfd15ae5fd51ff7e9a610b1f375f87e8/CHANGELOG.md)에는 31.0 시험과 문서 고정 문제 수정도 기록됨 |
| 패키지 | `illustrator-ai-mcp` 1.2.0, ESM, Node ≥20, pnpm 10.18.0, TypeScript 5.9.3. MIT © 2026 AXCEL BLADE. [라이선스](https://github.com/axcel-blade/Illustrator-MCP/blob/651cd055cfd15ae5fd51ff7e9a610b1f375f87e8/LICENSE)와 [패키지](https://github.com/axcel-blade/Illustrator-MCP/blob/651cd055cfd15ae5fd51ff7e9a610b1f375f87e8/package.json) |
| 직접 실행 의존성 | `@modelcontextprotocol/sdk` 1.32.2, `zod` 3.25.76. 개발 의존성은 TypeScript, @types/node, ESLint 계열, tsx, Vitest 3.2.4. 패키지의 빌드 허용 목록은 esbuild. 설치 시 생명주기 스크립트를 모두 껐다. |
| 분석 범위 | 추적 파일 202개 전부의 SHA-256과 크기, TS·JS AST, JSX 문법과 연산, 저장·닫기 등 부수 효과 위치의 자동 조사. `src` TS 55개, JSX 11개. 핵심 경로와 설치·검증 코드는 별도 수동 검토했다. 전체 파일을 한 줄씩 수동 인증했다는 의미는 없다. |
| 재현 자료 | [감사 스크립트](../scripts/audit.mjs), [파일별 목록과 런타임 인벤토리](evidence/upstream.json), [통합 재현 시험](../tests/upstream.test.ts) |

### 소스 구성과 실제 등록

`src/index.ts`가 설정을 읽고 `server.ts`에서 브리지, 플랜 저장소, 디자인 시스템과 작업 큐를 공유한다. `src/mcp`가 도구·리소스·프롬프트를 등록한다. `src/design-engine`은 분류, 템플릿, 레이아웃, 스타일, 변형, 수정과 정량 분석을 담당한다. `src/schemas`와 `src/utils`에 검증, 경로, 단위와 색 처리가 있다. `src/illustrator/bridge`는 실행기와 스크립트 조립을 분리한다. `illustrator-scripts`에는 공통 기반, 문서, 도형, 문자, 객체, 레이어, 내보내기, 디자인, 고급 편집, 확장 기능, 제작 지원과 OS별 실행기가 있다. `data`와 `templates`는 예시·디자인 지식이며 가족 작업물이 아니다. `scripts`, `installers`, `.github`, `tests`는 배포·검증, `docs`, `examples`, `site`는 설명 및 사용 예시다.

원본 파일 인벤토리와 별개로 경로 패치 복사본에서 공식 SDK의 stdio 클라이언트를 실제 연결했다. 어댑터는 Mock으로 고정했다.

| 조사 | 결과 | 의미 |
|---|---:|---|
| `tools/list`와 `docs/TOOLS.md`의 이름 | 208 / 208 | 양방향 차집합 0. 등록 여부만 검증 |
| JSX `MCP.ops`와 `ALLOWED_OPS` | 131 / 131 | JS VM에서 로드한 함수 이름과 허용 목록 일치. 앱 실행 결과는 별도 |
| 백그라운드 선택 가능한 도구 | 30 | 입력 스키마의 boolean 필드 기준 |
| 리소스와 URI 템플릿 | 15 + 1 | 동적 URI의 개별 결과 전체를 세지 않음 |
| 프롬프트 | 17 | 런타임 합계. 릴리스의 추가 개수와 구별 |
| `list_templates` | 26개 템플릿, 15개 스타일 | 가로형 한글 치과 간판의 자동 완성도는 보장하지 않음 |

### 빌드와 테스트

- 원본에서 `pnpm install --frozen-lockfile --ignore-scripts`와 `build`, `typecheck`, `lint`가 성공했다. 기본 빌드는 `tsc -p tsconfig.build.json`이다. 래퍼 빌드는 타입을 직접 재사용하기 위해 선언 파일도 출력한다.
- `vitest.config.ts`가 `tests/unit`과 `tests/security`만 선택함을 확인했다. 원본은 12파일 140개 중 133개 통과, 7개 실패. macOS에서 Windows 드라이브와 역슬래시가 상대 파일명의 일부로 인식되는 문제가 공통 원인이었다. 실제 다른 드라이브에 쓰기가 가능했다는 뜻이 아니다. [실패 목록](evidence/upstream-tests.txt)
- [POSIX 패치](../patches/0001-posix-paths.patch)는 비 Windows에서 해당 형식을 거절한다. 추적 파일을 복사한 빌드에만 적용했다. 같은 테스트 파일을 바꾸지 않고 140개 전부 통과했다. [통과 기록](evidence/patched-tests.txt)
- 별도의 패치 복사본에 `@vitest/coverage-v8@3.2.4`를 추가해 `src/**/*.ts` 55파일을 측정했다. 줄 6,027/6,779 (88.90%), 분기 1,600/2,009 (79.64%), 함수 403/567 (71.07%). 컴파일러 줄 99.28%, 수정기 82.94%, Mock 92.59%, AppleScript 26.92%, COM 33.33%, 탐지기 17.16%. 이 측정에는 JSX와 Illustrator 엔진이 들어가지 않는다. [상세 커버리지](evidence/coverage.json)
- 원본 CI `.github/workflows/ci.yml`은 Windows와 Node 20/22를 사용한다. [원본 테스트 보고서](https://github.com/axcel-blade/Illustrator-MCP/blob/651cd055cfd15ae5fd51ff7e9a610b1f375f87e8/docs/TEST_REPORT.md)는 Windows 11, Illustrator 30.8.2, COM 결과다. 변경 이력의 일부 시험은 31.0이다. 이번 환경의 독립적인 실기 검증으로 집계하지 않았다.

## 실행 경로와 보호가 필요한 부분

| 경로 | 확인 내용과 채택 범위 |
|---|---|
| `bridge.ts`, `queue.ts`, `script-builder.ts` | 한 연산씩 직렬화하고 허용된 JSX를 조합한다. `toJsxLiteral`은 비 ASCII 및 구분 문자를 이스케이프한다. 여러 MCP 호출 전체가 단일 트랜잭션이 되지는 않는다. 타임아웃은 Illustrator 내부 연산 취소를 보장하지 않는다. |
| `com-adapter.ts`, `run-jsx.ps1` | Windows의 PowerShell에서 COM의 `DoJavaScriptFile` 호출. 프로세스 단위 실행 정책 인자가 있다. 이 Mac에서 실행하지 않았다. |
| `applescript-adapter.ts`, `run-jsx.applescript` | macOS는 osascript와 System Events, Adobe 번들 ID를 사용한다. 권한이나 설치 이름에 따라 연결이 실패할 수 있다. 자동 실행을 껐다. Linux용 네이티브 경로는 없다. |
| `detect.ts`, `src/config/index.ts` | 기본 설치 위치와 프로세스, Windows 등록을 점검한다. 비표준 위치와 다른 프로세스명은 놓칠 수 있다. 기본 `autoLaunch`는 true다. Node 버전 표기와 달리 환경 파일 파서 `util.parseEnv`는 초기 Node 20에서 없을 수 있다. |
| `bootstrap.jsx:359–396` | 문서 이름을 못 찾으면 경고를 남기고 활성 문서를 쓸 수 있다. 동명 문서와 다중 사용자 세션에 취약한 방식이다. 새 실행기는 기존 문서 0개, 소유 문서 1개, 객체와 파일 경로 일치를 요구한다. |
| `src/transport/http.ts`, `src/utils/paths.ts` | HTTP에는 토큰 또는 비밀 경로 검사가 있다. 루프백은 설정에 따라 무인증 가능하다. 공유 컨텍스트, 로컬 파일과 경로 유출을 피하기 위해 stdio만 쓴다. 원본의 문자열 기반 경로 경계만으로 심볼릭 링크의 실제 목적지를 보증할 수 없다. 서버마다 새 로컬 작업 폴더를 배정한다. |
| `src/illustrator/bridge/mock-adapter.ts` | 일부 객체를 메모리에 기록하고 여러 미구현 동작에는 인자를 돌려준다. 글자 추정과 부분 갱신 범위에 한계가 있다. Mock의 성공 응답은 파일 생성, 자간 적용, 서체, PNG 근거가 되지 않는다. |

### 실행하지 않은 스크립트

1. `tests/e2e/suite.mjs:30–32`의 `closeAll`은 열린 문서 수만큼 `save: false`를 넘긴다. `tests/e2e/lib.mjs:9`에서 어댑터가 auto로 지정되므로 셸 환경변수만으로 격리를 기대할 수 없다. `file-menu.mjs:55,71–73`의 전체 저장과 전체 닫기도 업무 세션에서 위험하다. integration과 E2E 전체를 제외했다.
2. `installers/macos/install.sh:88–121`와 `installers/windows/install.ps1:189–226`은 릴리스 다운로드, 체크섬 자산이 있을 때의 검사, 필요시 소스 빌드, 설치 폴더의 보존 목록 외 정리와 MCP 클라이언트 등록을 포함한다. macOS 설치기는 기존 사용자 CLI 등록도 수정할 수 있다. 별도 `scripts/install.sh:33–40`의 인용되지 않은 heredoc에는 JS 템플릿 표현식이 있어 셸 치환 오류 가능성이 있다. 이 항목은 정적 판단이다.
3. 앱 설치, 보안 경고 해제, 시스템 전역 글꼴 설치, 자동 실행 등록, 원격 연결, 고객 파일 업로드는 수행하지 않았다. 사용 중인 문서가 있는 기기에서 일괄 테스트를 권하지 않는다.

## 이전 분석의 보정과 검증 근거

| 쟁점 | 소스와 재현 결과 |
|---|---|
| 한글 폭 | `src/design-engine/compiler.ts:66–103`의 `estimateBox`는 지정 폭이 없는 문구의 최장 행 UTF-16 길이 × 크기 × 0.55, 높이는 행 수 × 크기 × 1.2다. 상대 위치와 후속 참조 박스, 세로 기준에 영향이 있다. `validator/validate.ts`는 영역이 없는 point text를 실제 잉크 폭으로 검사하지 않는다. `typography.jsx:70–93`는 스타일 적용 후 `geometricBounds`를 사용하여 좌·중·우 앵커와 y를 맞춘다. 이 보정은 이미 계산한 다른 요소의 위치나 글리프 외곽까지 다시 계산하지 않는다. 이번 v002의 추정 폭 481.933pt, 로컬 OTF 외곽 773.575pt. |
| 문서와 폰트 크기 | `src/mcp/tools/document.ts:61`의 16,383pt는 약 5,779.56 mm다. `src/schemas/design-plan.ts:101,142,163`은 폰트 1~1,296pt, 문서 치수는 양수다. `design.jsx:25–32`는 별도 생성 경로다. 과대 문서가 플랜 검증과 컴파일을 통과하는 사례를 재현했다. 모든 Illustrator 문서의 물리적 한계로 해석하면 안 된다. |
| 객체 식별 | `bootstrap.jsx:258–280` 내부 `MCP.find`는 index도 받는다. `src/mcp/tools/common.ts:137–146`의 공개 TargetSchema는 selection, 이름·레이어, UUID가 중심이다. `findOne`은 첫 객체를 고르며 `design.jsx:78–112`는 이름과 레이어로 일치한 전체를 순회한다. 실패 시 잠금 복구가 보장되지 않는다. 명시된 플랜 요소의 이름 중복은 거절하지만 자동 생성된 Background와의 충돌은 재현했다. |
| 추출 범위 | `src/mcp/tools/document.ts:215`는 기본 500, 최대 5,000이다. `document.jsx:262–279`는 최상위 레이어 항목을 수집하며 별도 하위 레이어 순회가 없다. `bootstrap.jsx:290–326`의 그룹 재귀는 바깥 limit에 포함되지 않는다. `deep=true`이면 `truncated`가 거짓으로 남는 사례를 JS VM에서 재현했다. 기본 문자 속성은 전체 범위를 대표하며 서식 구간별 기록이 아니다. |
| 부분 실패와 저장 | `compiler.ts:167` 기본 `stopOnError=false`. `src/mcp/tools/design.ts:46–116`에서 누락 이미지를 대체할 수 있고 폰트 및 개별 실패를 경고로 처리한다. `markExecuted`가 최종 검증보다 먼저다. 한도 2,000개의 얕은 이름 대조 뒤 `saveAs`가 있으면 실패도 저장 호출에 도달한다. 실제 파일을 쓰지 않는 어댑터 시험으로 재현했다. |
| 서체와 잘림 | `typography.jsx:10–65`는 가족명 매칭, 후보 대체 또는 기본 글꼴 유지와 경고가 가능하다. `extended.jsx`의 `MCP.overflows`는 영역 문자의 행·문자 수 휴리스틱이다. 본 시험은 단일 행 point text에 한한다. 원래 문구, 문자별 PostScript 이름·크기·자간과 복제 아웃라인 경계를 함께 확인한다. |
| 색상과 제작 | `src/utils/colors.ts:27`, `bootstrap.jsx:98–139`는 수식 기반 변환이다. CMYK 필드는 얻을 수 있으나 별색의 기본 표현은 이름과 바탕색 위주이며 농도·ICC 처리가 부족하다. `production.jsx:192–250`은 서체, 링크, 낮은 유효 PPI, 헤어라인, 빈 문자 등 점검이 있으나 경로 20,000개와 이슈 300건 등 한도와 예외 건너뛰기가 있다. `forPrint:false` 통과를 인쇄 승인으로 쓰지 않는다. |
| 내보내기 | `export.jsx`의 래스터 배율 제한은 776%다. `src/mcp/tools/export.ts:8,22–37` 미리보기 상한은 8 MiB다. PDF/EPS처럼 saveAs를 쓰는 경로와 SVG 내보내기에서 대상 파일이 바뀔 수 있어 이번 흐름에서는 사용하지 않았다. |
| 수정과 버전 | `revision.ts:80,125`의 구조화 수정과 diff는 재사용 가능하다. 자연어는 영문 키워드 중심이며 설계 변경 전체가 부분 DOM 갱신에 대응하지 않는다. 플랜 저장소의 `versions(id).length + 1`은 중간 버전 삭제 시 충돌 가능성이 있다. `markExecuted`는 실파일의 해시나 재열기 확인을 담지 않는다. |
| 비평 | `composition/analyzer.ts:55`는 수치 기반 분석이다. `src/mcp/tools/design.ts:286–340`의 `critique_design`은 PNG 확인 자료와 체크리스트를 외부 클라이언트에 맡긴다. Mock에서는 이미지 unavailable을 직접 확인했다. `improve_design`은 기본 dryRun이 false이며 점수가 낮아져도 자동 원복 보장이 없다. 두 로컬 시안을 같은 원본 분석기에 넣으면 모두 100점이었다. 점수만으로 개선 여부를 가릴 수 없었다. |

## 선택 수정용 브리지 재검토 · 2026-12-16

기본 소스 감사 이후 Illustrator 내의 선택을 직접 다루게 되어 [두 번째 패치](../patches/0002-bridge-once.patch)를 추가했다. 대상은 복사한 빌드 경로뿐이다. 서브모듈은 같은 SHA를 유지한다.

- 원본의 Windows 런너는 호출 시그니처 예외에서 두 번째 실행을 시도한다. 일부 변경이 먼저 반영된 경우에 대비해 `DoJavaScriptFile` 호출을 한 번만 허용했다. `-NoLaunch`에서는 실행 중인 COM 객체만 가져온다. 새 프로세스를 생성하는 분기는 프로젝트에서 사용하지 않는다. PowerShell 실행 정책 우회 인수는 제거했다. 실행이 차단된 PC에서는 정책을 낮추지 않고 [Illustrator 메뉴용 묶음](DEVELOPMENT.md#illustrator-메뉴용-zip-만들기)으로 시험할 수 있다.
- Mac과 Windows 어댑터 모두 한글 JSX에 UTF-8 BOM을 사용하며 임시 스크립트를 배타적으로 쓴다. AppleScript의 대기 시간은 145초로 명시했다. 프로세스의 시간 제한은 Illustrator 내부 작업 취소를 보장하지 않는다.
- 안전한 [준비 절차](../scripts/prepare.mjs)가 패치 적용과 단일 호출을 확인하고 Windows 런너의 줄 바꿈을 복원한다. 두 패치를 함께 적용하고 [140개 테스트](evidence/desktop/patched-tests.txt)가 통과했다. 앞의 커버리지는 첫 경로 패치 상태의 측정이다. [자체 회귀 시험](../tests/assistant-jsx.test.ts)은 JSX와 런너 소스, 모의 DOM을 검증한다. COM과 AppleScript를 실제 Illustrator에 연결한 기록은 없다.

## Adobe와 보조 프로젝트 비교

- **Adobe 공식** [Illustrator 개발자 페이지](https://developer.adobe.com/illustrator/)와 [스크립트 실행 안내](https://helpx.adobe.com/illustrator/desktop/automate-visualize-data/automate-actions/install-and-run-scripts.html)는 스크립팅과 파일 메뉴에서 다른 스크립트를 선택하는 경로의 근거다.
- **Adobe 공식 MCP** [소개](https://helpx.adobe.com/illustrator/desktop/connect-with-other-apps-and-tools/about-using-ai-tools-with-illustrator.html), [연결](https://helpx.adobe.com/illustrator/desktop/connect-with-other-apps-and-tools/connect-illustrator-to-ai-tools.html), [지원 작업](https://helpx.adobe.com/illustrator/desktop/connect-with-other-apps-and-tools/work-with-illustrator-documents-from-ai-tools.html)은 2026-08-18 갱신본이다. 같은 기기의 최신 Illustrator (Beta)와 데스크톱 AI 도구, 설치별 URL과 인증 키를 안내한다. 40개 도구·동작의 범위에 문서·아트보드·레이어·그룹 조작, 객체 속성 조회, 미리보기, 간단한 문자 편집, PNG·JPEG·SVG·PDF 내보내기가 있다. 숫자로 된 최소 Beta 빌드, AI 저장과 재열기 UUID 보존, 문자별 실측·아웃라인 검증은 이 공개 목록에서 확인하지 못했다. 지원 불가로 단정하지 않는다.
- **일반판과 구분** [공식 릴리스 노트](https://helpx.adobe.com/illustrator/desktop/new-features/release-notes.html)와 [신기능](https://helpx.adobe.com/illustrator/desktop/new-features/whats-new.html)의 확인 가능한 항목은 2026년 11월 Illustrator 31.0이다. 공식 Beta MCP의 최소 버전으로 해석하지 않는다. 부모님 환경에서 Beta 설치를 전제하지 않는다.
- **대형 캔버스** [Adobe 생성 안내](https://helpx.adobe.com/illustrator/desktop/add-and-import-files/start-a-new-file/create-files-on-large-canvases.html), [FAQ](https://helpx.adobe.com/illustrator/desktop/add-and-import-files/start-a-new-file/large-canvas-faq.html)에서 2,270인치 정사각형, 기본 래스터 효과 36 ppi, 구버전 및 Acrobat 1.5 이하 호환에서 1/10 크기로 보일 위험을 확인했다. 간판 예제는 명시적 1/10 축척과 검증 가능한 일반 캔버스를 사용한다.
- **커뮤니티 문서** [docsforadobe 가이드](https://github.com/docsforadobe/illustrator-scripting-guide)는 커뮤니티 유지 자료다. [PageItem](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/)의 UUID 추가 시점 24.0, [Document](https://ai-scripting.docsforadobe.dev/jsobjref/Document/)의 saveAs, [TextFrameItem](https://ai-scripting.docsforadobe.dev/jsobjref/TextFrameItem/)의 createOutline, [CharacterAttributes](https://ai-scripting.docsforadobe.dev/jsobjref/CharacterAttributes/)의 자간 단위, [GroupItem](https://ai-scripting.docsforadobe.dev/jsobjref/GroupItem/)과 [CompoundPathItem](https://ai-scripting.docsforadobe.dev/jsobjref/CompoundPathItem/)의 컨테이너별 경로 차이를 참고했다. UUID의 재열기 지속성은 실기 가설이다.
- **보조 후보** [jinkeda/Illustrator_MCP](https://github.com/jinkeda/Illustrator_MCP)의 Python·WebSocket·CEP 방식은 관찰과 수정 설계에 참고할 수 있다. 패널과 런타임, 서명되지 않은 확장 로딩 설정의 추가 부담 때문에 설치하지 않았다. [creold 스크립트](https://github.com/creold/illustrator-scripts), [Adobe CEP 샘플](https://github.com/Adobe-CEP/Samples)은 참고 후보로만 살폈으며 코드를 포함하지 않았다.

실제 시험 범위와 미해결 조건은 [검증 보고서](TEST_REPORT.md), 도구별 재사용 판단은 [기능 차이](GAP_ANALYSIS.md)에 정리했다.
