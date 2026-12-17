# 기여 및 공개 전 점검

현재 주 사용 경로는 [채팅용 MCP](docs/CHAT.md)입니다. 소스를 설치하려면 [개발 환경 준비](docs/DEVELOPMENT.md#개발-환경-준비)부터 진행하세요. 일반 회귀 시험에는 Adobe 계정과 실제 문서가 필요 없습니다.

## 어디를 바꾸면 되나요?

| 작업 | 진입점 |
| --- | --- |
| 채팅 도구와 연결 설정 | [서버](src/illustrator/chat.ts), [설정 생성기](scripts/chat-workspace.mjs), [채팅 지침](docs/CHAT_RULES.md) |
| Illustrator 선택과 승인 | [세션](src/illustrator/session.ts), [JSX](jsx), [검증 계획](docs/IMPLEMENTATION_PLAN.md) |
| 간판 규격과 렌더링 | [의뢰서](src/brief.ts), [시안 설계](src/design.ts), [로컬 렌더러](src/render.ts), [평가](src/quality.ts) |
| 자료 검토와 디자인 스킬 | [예제 검색](src/catalog/chat.ts), [사용자 승인](src/catalog/local-study.ts), [분석](src/catalog/lab.ts) |
| 배포와 글꼴 | [배포 설정](scripts/chat-release.mjs), [빌더](scripts/package-chat.mjs), [외부 구성 요소](THIRD_PARTY_NOTICES.md) |

원본 서브모듈은 고정한 상태로 두고 보완 사항은 [패치](patches)나 래퍼로 관리합니다. 새로운 문서 작업은 임의 JSX 실행 없이 구조화된 입력과 검증을 거쳐야 합니다. 실제 변경은 대상이 하나로 확정되고 Illustrator에서 사용자가 승인한 새 사본에서만 진행합니다.

## 변경 후 확인

```sh
corepack pnpm run verify:repo
corepack pnpm run verify
corepack pnpm run verify:sample
corepack pnpm run verify:illustrator
corepack pnpm run format:check
```

채팅 연결을 바꿨다면 Codex CLI가 설치된 환경에서 `corepack pnpm run verify:codex`도 실행합니다. 합성 입력, 모의 응답, Illustrator 실기를 구분해 실행한 명령과 결과를 기록하세요. 화면과 간판 비교는 비식별 합성 자료로만 재현하세요.

**원본 저장소의 `test:e2e` 계열, `test:integration`, 설치 스크립트를 실행하지 마세요.** 열어 둔 문서가 저장 없이 닫힐 수 있습니다. [원본 감사](docs/UPSTREAM_AUDIT.md)와 [격리 실기 절차](docs/DEVELOPMENT.md#실기-시험)를 확인하세요.

## GitHub에 올리기 전

1. `git status --short`로 변경 범위를 확인하고 `corepack pnpm run verify:repo`를 실행합니다. 이 명령은 추적 중인 파일과 Git 제외 규칙을 통과한 새 파일을 읽습니다. 네트워크 접속이나 스테이징은 하지 않습니다.
2. 이미지·PDF·HTML·시험 기록은 직접 확인합니다. 고객의 상호, 연락처, 도면, 폴더명, 계정 정보와 토큰은 공개하지 않습니다. 고객 자료가 들어간 설치 폴더를 다시 압축하지 마세요.
3. 검토한 소스와 문서만 스테이징한 뒤 아래 명령으로 실제 커밋 후보를 확인합니다. `--staged`는 Git 인덱스의 파일 내용을 검사하므로 작업 파일을 고쳤다면 다시 스테이징해야 합니다.

```sh
git diff --cached --stat
git diff --cached --check
corepack pnpm run verify:repo --staged
```

[공개 검사](scripts/check-repo.mjs)는 제외 파일의 강제 등록, 일부 자격 증명·컴퓨터 경로 패턴, 서브모듈 커밋, 문서의 로컬 링크와 단순 제목 앵커를 검사합니다. 이미지의 내용이나 과거 커밋까지 검사하지 않습니다. 공개 범위와 [자체 코드 라이선스](THIRD_PARTY_NOTICES.md)는 소유자가 결정합니다.

- 안내 자료와 검증용 그림은 저장소 안의 [상대 경로](https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax#relative-links)로 연결합니다.
- ZIP과 체크섬은 소스에서 제외합니다. 배포를 정한 경우 [새로 빌드하고 검증한 패키지](docs/DEVELOPMENT.md#채팅용-빌드와-검증)를 [GitHub Releases](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github#distributing-large-binaries)에 별도로 첨부할 수 있습니다.
- 오류를 공유할 때는 운영체제와 버전, 실행한 명령, 재현용 합성 입력, 기대한 결과와 실제 결과를 적습니다. 보안 문제나 비밀 정보가 담긴 기록은 공개 이슈에 올리지 마세요.
