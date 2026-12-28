# 개발과 검증

[프로젝트 소개](../README.md) · [채팅 사용법](CHAT.md) · [기여와 공개 점검](../CONTRIBUTING.md) · [실행 보고서](TEST_REPORT.md)

## 개발 환경 준비

Git으로 복제한 저장소의 루트에서 실행한다. GitHub 소스 ZIP에는 빌드에 필요한 서브모듈 내용이 없다. macOS arm64에서 Node.js 22.14.0과 23.10.0을 사용했다. 재현에는 Node.js 22.14.0, Corepack, pnpm 10.18.0을 권장한다. Node.js 내장 SQLite를 사용한다.

```sh
git submodule update --init --recursive
corepack pnpm install --frozen-lockfile --ignore-scripts
corepack pnpm run setup
corepack pnpm run verify:repo
corepack pnpm run verify
corepack pnpm run verify:sample
corepack pnpm run verify:illustrator
corepack pnpm run format:check
```

- [setup](../scripts/prepare.mjs)은 서브모듈 커밋과 변경 여부를 확인하고 추적 파일만 `.work/`에 복사한다. 사본에 경로와 브리지 단일 실행 패치를 적용해 빌드한다. 이전 빌드에 내용이 다른 파일이 있으면 `.work/old-build-*`에 보관한다. 원본의 설치 스크립트는 실행하지 않는다.
- `verify:repo`로 공개 후보의 파일 목록과 문서 연결을 점검한다. [공개 전 절차](../CONTRIBUTING.md)에서 검사 범위를 확인한다.
- `verify`는 TypeScript 컴파일과 화면 코드 검사, 프로젝트 시험, 고정된 원본 사본의 안전한 단위·보안 시험을 실행한다. `verify:sample`은 PNG 8개, 버전 관계, JSX·HTML, 메모리에서 다시 만든 시험 ZIP을 검사한다. `verify:illustrator`는 메뉴용 ZIP을 다시 생성해 [이전 검증 기록](evidence/desktop/portable.json)과 대조한다. 이 과정에서 Illustrator를 열지 않는다.
- `corepack pnpm run build`로 컴파일만 하거나 `corepack pnpm test`로 빌드된 프로젝트를 시험할 수 있다. `corepack pnpm run doctor`는 현재 환경에서 Illustrator 연결 가능 여부를 확인한다. [audit](../scripts/audit.mjs)은 고정 원본 코드와 모의 MCP의 도구 목록을 대조한다.

### 선택 사항 · Mac 한글 인식

Mac에서 Swift 컴파일러를 쓸 수 있다면 `corepack pnpm run build:ocr`로 로컬 Vision 도우미를 준비한 뒤 `verify`를 실행한다. 이 도우미가 없는 환경에서는 [Vision 전용 시험](../tests/catalog-vision.test.ts) 한 건이 건너뛰어지며 채팅용 빌드에는 영향이 없다.

## 채팅용 빌드와 검증

소스로 채팅을 연결할 때 첫 명령을 사용한다. 두 번째 명령은 Codex CLI가 설치된 환경에서만 실행한다.

```sh
corepack pnpm run chat:setup
corepack pnpm run verify:codex
```

`chat:setup`은 전용 빌드를 실행하고 [.codex/config.toml, .mcp.json, .agents/mcp_config.json](../scripts/chat-workspace.mjs)을 프로젝트 안에 만든다. 기존 설정과 다르면 덮어쓰기 전에 중단한다. 빌드만 필요하면 `corepack pnpm run build:chat`을 쓴다. `node .`은 표준 입출력 모드로 [서버](../src/illustrator/chat.ts)를 시작한다. 평소에는 채팅 도구가 직접 시작하므로 따로 실행할 필요가 없다.

[Codex 검증기](../scripts/check-codex.mjs)는 임시 프로필에서 실행한 실제 CLI에 로컬 합성 응답을 제공한다. 모의 응답으로 확인하는 범위는 도구 연결과 호출 순서, 상태 변화와 결과 검증이다.

### 배포판 만들기

Apple Silicon Mac에서 두 플랫폼용 패키지를 만든다. [배포 설정](../scripts/chat-release.mjs)은 패키지 이름과 [Node.js 배포본](https://nodejs.org/dist/v24.24.0/) 해시, [인쇄용 안내서](guides/setup.pdf), [휴대폰 안내서](guides/setup-mobile.pdf), [예문](guides/setup-prompts.txt)을 관리한다. 깨끗한 임시 경로에 컴파일하고 대상별 런타임을 확인한다.

문서를 바꾸면 [GitHub 설치 요청](../README.md#github-주소로-설치하기), [설치문장.txt](guides/설치문장.txt) 전체, 세 안내서와 예문의 주소·명령·대상 폴더를 대조한다. GitHub 설치는 인쇄용 2쪽과 휴대폰용 3~4쪽, ZIP 설치는 인쇄용 9쪽과 휴대폰용 17~18쪽에서 시작한다. [FIRST.txt](guides/FIRST.txt)의 한 줄은 학습판 `Chat`에서 쓴다. [문서 검사](../tests/repository.test.mjs)는 검토표, 후보 저장, 첫 시안 대조 순서와 문서의 이동 링크를 확인한다. GitHub로 설치할 때는 인쇄용 9쪽, 휴대폰용 17쪽에서 시작한다. [검사기](../scripts/check-chat-package.mjs)는 새로 만든 ZIP의 문서를 원본과 비교한다. 기존 `deliverables`의 0.5.0은 당시 ZIP 해시와 당시 안내 파일 3개의 고정 해시로 검사한다.

```sh
corepack pnpm run chat:pack
corepack pnpm run chat:windows
corepack pnpm run verify:chat "Mac ZIP 경로" "Windows ZIP 경로"
```

빌드 결과는 `.work/releases/` 아래 새 폴더에 남는다. 마지막 명령에는 빌드가 출력한 두 ZIP 경로를 순서대로 넣는다. ZIP의 인접한 `.sha256`과 생성 기록도 필요하다. 인수 없는 `verify:chat`은 [기록된 두 ZIP](evidence/chat/packages-0.5.0.json)과 체크섬이 `deliverables/`에 따로 있을 때만 사용한다. 실행 확인은 Mac에 한정되며 Windows 파일은 정적 검사한다.

### 학습판 0.8.0

[GitHub 설치 요청](../README.md#소스에서-시작하기)은 새 빈 폴더에 복제한 다음 의존성과 서브모듈을 준비하고 아래 첫 명령까지 실행한다. 두 번째 명령은 Codex CLI가 있는 개발 환경의 별도 시험이다.

```sh
corepack pnpm run chat:setup:learning
corepack pnpm run verify:github
```

[설치기](../scripts/setup-learning.mjs)가 공개 모델 파일을 받고 SHA-256을 확인한다. 저장소와 같은 상위 폴더에 `SignageMCP/Chat`과 `SignageMCP/References`를 만든다. 사용자 폴더 신뢰나 전역 설정은 바꾸지 않는다. 재실행 시 설치 표식과 문서, 연결 설정이 일치해야 한다. 기존 버전이면 [첫 업데이트 문장](UPDATE.md)을 사용한다. 설치된 프로젝트에 새 설치 명령을 반복하지 않는다. [보호 시험](../tests/source-learning.test.mjs)은 충돌과 링크, 재실행, 연결된 모델 보존을 검사한다. `verify:github`는 임시 프로필과 합성 PNG·PDF로 실행한다. [도면 시험](../tests/artwork.test.mjs)과 [메모리 DOM 시험](../tests/artwork-dom.test.mjs)은 `corepack pnpm run build` 후 `node --test tests/artwork*.test.mjs`로 별도 실행할 수 있다. 도면 검토는 `format`이 있는 0.7.0 이상 학습판의 `signage_local_skills`만 사용한다. 결과는 [검증 기록](evidence/chat/codex-github.json)에 있다.

모델 단독 시험과 ZIP 패키징은 기본 설치와 `setup` 뒤 아래 순서로 진행한다. `vision:setup`과 `chat:setup:learning`은 처음 한 번 [고정한 공개 파일](../scripts/prepare-vision.mjs) 약 200MB를 받아 해시를 검사한다. 별도로 받은 학습판 ZIP에는 실행용 모델이 들어 있다. 모델 파일과 설치본은 Git에 넣지 않는다.

```sh
corepack pnpm run vision:setup
corepack pnpm run verify:vision
corepack pnpm run chat:learning
corepack pnpm run chat:learning:windows
corepack pnpm run verify:learning "<Mac ZIP>" "<Windows ZIP>"
```

마지막 세 명령은 Apple Silicon Mac 기준이다. 배포본은 전용 새 스테이지에서 컴파일한다. 두 빌드의 모델 디렉터리와 고지를 확인하고 Mac ZIP에서 실제 Codex CLI를 임시 프로필과 모의 응답으로 실행한다. 경로 없이 실행하면 [기록한 두 배포본](evidence/chat/packages-0.8.0.json)과 체크섬이 `deliverables`에 있어야 한다. `verify:vision`은 배포 ZIP 없이 합성 자료로 [학습·철회](LEARNING.md)를 시험한다.

`SIGNAGE_VISION_ARCHIVES`는 개발자가 고정 다운로드 7개를 이미 갖고 있을 때만 지정한다. 파일명과 SHA-256은 준비 스크립트를 따른다. 사용자 자료나 설치 폴더를 지정하지 않는다. 텍스트 모델은 빌드 때만 사용한다. 개발용 캐시는 `.work/vision-v1`에 약 100MiB를 쓴다. 독립 개발용 캐시는 `corepack pnpm run vision:clean`으로 지울 수 있다. GitHub 학습판에 연결된 저장소는 이 모델을 실행할 때도 사용하므로 정리를 중단한다. 구성·해시가 달라진 캐시는 보존하며 기존 ZIP이나 `References`를 건드리지 않는다.

### 업데이트 시험과 배포

일반 `pnpm test`의 [업데이트 시험](../tests/update.test.mjs)은 합성 설치와 모의 GitHub 응답만 사용한다. 실제 ZIP을 요구하지 않는다. [배포 간 시험](../scripts/check-update.mjs)은 Apple Silicon Mac에서 실행한다. 고정된 커밋 두 개를 포함하는 Git 이력, 기본 빌드와 모델, `deliverables`에 보관한 이전 Mac ZIP 세 개 및 새 Mac ZIP의 검증값이 필요하다. 개발용 8개 도구 폴더나 사용 중인 Chat을 대상으로 삼지 않는다.

1. 학습판 버전, 실행기 체크, 도구 목록, 안내와 부트스트랩 SHA-256을 맞춘다. 처음 갱신하는 사용자가 오래된 버전에서도 실행할 수 있도록 [업데이트 파일](../scripts/update.mjs)에 설치되지 않은 추가 의존성을 넣지 않는다.
2. 새 Mac·Windows ZIP을 위 절차대로 빌드하고 두 경로로 `verify:learning`을 실행한다. 검증된 ZIP과 체크섬만 배포 폴더에 별도 저장한다. 결과의 `packages` 객체를 `docs/evidence/chat/packages-버전.json`에 기록한다. 이 파일은 배포 태그에 들어가야 한다.
3. `corepack pnpm run verify:update`는 0.6·0.7 소스와 0.5·0.6·0.7 ZIP을 임시 설치해 각각 올린다. 인터넷 대신 검증한 ZIP 바이트를 제공하고 나머지 갱신·실행은 실제 코드로 검사한다. [로컬 결과](evidence/chat/update-0.8.0.json)를 확인한다.
4. 공개 승인을 받은 경우에만 검증한 커밋에 `v버전` 태그의 GitHub Release를 준비한다. 두 ZIP과 각각의 `.sha256`을 초안에 첨부해 크기와 SHA-256을 대조한 뒤 정식으로 게시한다. 고객 파일이나 실행 중인 설치 폴더를 압축하지 않는다.
5. `corepack pnpm run verify:update --published`로 공식 태그의 업데이트 코드를 로컬 파일과 대조한다. 예전 0.6.0 임시 설치에서 실제 공개 배포본을 받아 기존 자료 위치와 추천을 확인한다. 이 명령은 GitHub에 접속한다. 실제 Illustrator를 열지 않는다.

## 예제 자료실 만들기

`corepack pnpm run demo:catalog`는 합성 간판 20건의 SQLite DB를 담은 ZIP과 HTML, 분석 보고서, 연습 스킬을 만든다. `corepack pnpm run test:gallery`는 임시 폴더에서 동일한 자료를 다시 만들고 저장소 예제와 비교한 뒤 설치된 Chrome에서 검색과 비교 화면을 검사한다. SQLite 파일과 Vision 측정값은 실행 환경에 따라 달라질 수 있어 해당 실행의 보고서와 대조한다. 보관한 결과는 `corepack pnpm run test:gallery "생성된 demo 폴더" "signage-examples.zip 경로"`처럼 두 인수를 함께 준다.

## Illustrator 메뉴용 ZIP 만들기

`corepack pnpm run illustrator:pack`으로 [한글 안내](SELECTION_KO.txt)와 두 JSX, 글꼴과 라이선스를 묶는다. `corepack pnpm run verify:illustrator "메뉴 ZIP 경로"`로 지정한 압축본도 대조한다. 선택 도우미의 동작은 [사용 기록](ILLUSTRATOR_COMPANION.md)을 본다. 빈 세션에서 여는 두 버전 시험은 아래 [실기 시험](#실기-시험)을 따른다.

## 이전 데스크톱 앱 유지보수

[독립 앱 0.4](DESKTOP.md)은 보존한 개발 경로다. Apple Silicon Mac에서 `corepack pnpm run desktop:setup`으로 Electron과 Swift Vision 도우미를 준비한다. 앱은 `corepack pnpm run desktop`으로 실행한다. [그림 안내 생성기](../scripts/desktop-manual.mjs)는 개발·배포 때 기존 화면 자료로 동일한 HTML을 만든다. `corepack pnpm run test:guide`는 로컬 Chrome에서 다섯 너비와 인쇄용 A4를 시험한다. 검증 결과를 보관하려면 `SIGNAGE_KEEP_QA=1`을 지정한다. 기존 배포판의 검증 범위는 [실행 기록](TEST_REPORT.md)을 참조한다.

## 격리 시험 키트 만들기

`node dist/src/cli.js kit examples/dental`로 두 버전의 JSX 시험 키트를 만들고 출력된 `zip` 경로를 확인한다. `corepack pnpm run verify:sample "시험 ZIP 경로"`로 보관 중인 키트도 검사한다. 이전 ZIP의 압축 시각이 달라도 SHA-256으로 내용 31개와 목록을 대조한다.

## 프로젝트 용량 관리

루트에서 아래 명령을 사용한다. 빌드나 시험이 진행 중일 때는 조회만 한다.

| 명령                        | 동작                                                                                                                                                              |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `corepack pnpm run storage` | 폴더별 용량과 지울 수 있는 결과를 미리 본다. `node scripts/storage.mjs --json`은 설치 전에도 사용할 수 있다.                                                      |
| `corepack pnpm run clean`   | [생성 기록과 SHA-256](../scripts/workspace.mjs)이 일치하는 `.work/qa`와 `.work/releases`의 임시 결과만 지운다. 다음 Windows 빌드는 빠진 실행 엔진을 다시 내려받는다. |

- **남겨야 하는 새 ZIP·검사 화면은 먼저 별도 위치에 보관한다.** 수정·추가·삭제한 파일, 링크 또는 미완성 결과가 있는 폴더는 건너뛴다. `deliverables`, `output`, `examples`, 설치된 의존성, 앱 사용자 프로필과 `.work/archive`는 정리 범위 밖이다.
- Mac과 Windows 빌드는 ZIP·체크섬·빌드 정보를 남긴다. 앱 내부의 파일 내용·경로·권한·링크 대상이 같고 앞선 결과가 온전하면 ZIP을 재사용한다. 실행이 끝나면 압축 전 설치 폴더와 Swift 모듈 캐시, 시험용 프로필을 제거한다.
- `corepack pnpm run verify:mac "새 ZIP 경로"`로 서명·MCP·앱을 확인하면 임시로 푼 사본도 제거한다. Windows ZIP 검사는 `corepack pnpm run verify:windows "새 ZIP 경로"`다.
- 화면과 보고서가 필요한 시험에만 `SIGNAGE_KEEP_QA=1 corepack pnpm run test:desktop`처럼 지정한다. 일반 사용자는 정리 명령을 실행할 필요가 없다. [관리 시험](../tests/storage.test.mjs) · [검증 보고서](TEST_REPORT.md)

## CLI 기본 시안 생성

```sh
node dist/src/cli.js demo
node dist/src/cli.js demo --brief fixtures/dental.json
node dist/src/cli.js demo --ko "가로 4미터, 세로 90센티짜리 서울바른치과 간판 만들어줘."
```

세 명령은 같은 예시를 각각 다른 새 폴더에 만든다. 출력에 표시되는 `dir`이 결과 경로다. 입력은 [스키마](../src/brief.ts)와 [JSON 예제](../fixtures/dental.json)를 따른다. CLI의 한국어 문법은 치과 예문용이다. 구조화된 입력은 `dental_clinic`, `academy`, `hospital`, `shop`을 지원한다. 로고는 `test-vector`, 글꼴은 `Pretendard-ExtraBold`다. 전화번호는 제공된 경우만 넣는다. 예문의 참고 요청은 CLI에서 실제 자료를 찾지 않아 `referenceSource: "none"`으로 기록된다. 앱은 별도 `studio.json`에 채택한 제안의 출처를 남긴다.

```sh
node dist/src/cli.js verify examples/dental/v002
node dist/src/cli.js restore examples/dental/v001
node dist/src/cli.js kit examples/dental
node dist/src/cli.js refs examples/dental/v002
```

`restore`는 새 폴더를 만들고 해시를 확인한다. `kit`은 내장 시험 사례만 압축한다. `refs`는 합성 자료 세 개와 선택한 시안을 SQLite로 색인한다. 출력된 폴더에 `references.sqlite`와 `retrieval.json`이 있다. 같은 폴더를 사용해 `node dist/src/cli.js search "색인 폴더 경로" --brief fixtures/dental.json`으로 다시 질의한다.

`node dist/src/cli.js stage "허가된 로컬 원본 폴더"`는 AI·PNG·PDF·JPEG를 새 작업 폴더에 복사하고 해시를 대조한다. 원본을 열거나 분석하지 않는다. 이 명령은 사용자가 경로를 명시했을 때만 사용한다. 출력에는 개인정보가 있을 수 있으므로 보관과 접근 권한에 유의한다.

## 실기 시험

선택 수정은 [채팅 실기 시험](IMPLEMENTATION_PLAN.md)으로 확인한다. 아래는 격리된 두 버전 시험이며 문서가 열려 있으면 시작하지 않는다. UUID를 사용하는 이 시안은 Illustrator 24 이상과 정확한 글꼴을 요구한다. 버전별 호환성은 미검증 상태다. 사전 확인은 [사용 안내](ILLUSTRATOR_GUIDE.txt)를 따른다.

- 개발 도구가 없는 컴퓨터에서는 압축을 푼 뒤 빈 Illustrator에서 **파일 → 스크립트 → 기타 스크립트**로 `run-signage.jsx`를 선택한다. 원본 시험 폴더 안에 새 `illustrator-proof-숫자`가 생성되도록 구성했다. 기존 `v001`과 `v002`는 로컬 모의 결과다.
- 개발 환경에서는 Illustrator를 빈 상태로 직접 실행한 후 `node dist/src/cli.js illustrator --brief fixtures/dental.json`을 사용한다. OS 브리지에 자동 실행 권한을 주지 않는다. 이 방식은 첫 실기 PNG를 다시 읽고 수정 계획을 정한다.
- 독립 JSX 실행 기록을 개발 환경에서 읽을 때는 `node dist/src/cli.js check-proof examples/dental "새 illustrator-proof 폴더 경로"`를 사용한다. 이 명령은 Illustrator를 실행하지 않는다. 성공해도 원본 문구, 물리 크기와 편집 가능성을 직접 점검해야 한다.
- 연결 불가 시 종료 코드 2, 입력이나 검사 오류는 1이다. 중단된 실행을 자동 재시도하지 않는다. 기존 작업을 닫거나 덮어쓰지 않는다. **원본 프로젝트의 `test:e2e`, 전체 저장·닫기와 자동 설치 명령을 사용하지 않는다.**
