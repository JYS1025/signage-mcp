<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/signage-mcp-dark.webp">
  <img src="docs/assets/signage-mcp.webp" alt="Signage MCP — 주홍색 돌출 간판에 오른쪽 위를 가리키는 흰 화살표">
</picture>

# Illustrator 간판 도구

**Signage MCP**는 Codex, Claude Code, Antigravity에서 한국어로 간판 시안을 만들고 Adobe Illustrator의 선택 항목을 수정하는 로컬 MCP 서버입니다. 채팅 도구가 서버를 실행합니다. 별도 편집 화면이나 이 프로젝트용 API 키는 필요하지 않습니다.

[설치 안내서](docs/guides/setup.pdf) · [예문](docs/guides/setup-prompts.txt) · [소스 설치](#소스에서-시작하기) · [구조](docs/ARCHITECTURE.md) · [검증](docs/TEST_REPORT.md)

> **시험판** · Illustrator 없이 연습과 PNG 미리보기를 사용할 수 있습니다. 실제 Illustrator에서 편집 가능한 `.ai` 사본을 저장하고 다시 여는 과정은 아직 검증하지 않았습니다. 고객 도면은 사용하지 마세요.

## 한 문장으로 세 항목 바꾸기

> 연습용 치과 간판에서 상호는 5% 키우고 로고는 10% 줄여 줘. 전화번호는 작업 도면 기준 오른쪽으로 3mm 옮겨 줘. 전후 그림만 보여 주고 적용은 기다려 줘.

| 변경 전 | 변경 후 |
| :---: | :---: |
| [![기존 크기의 심볼과 서울바른치과 상호, 전화번호](docs/evidence/chat/before.png)](docs/evidence/chat/before.png) | [![상호 105%, 로고 90%, 전화번호 오른쪽 3mm 이동](docs/evidence/chat/after.png)](docs/evidence/chat/after.png) |

두 그림은 [Codex 연습 실행](docs/evidence/chat/codex-0.5.0.json)에서 받은 로컬 PNG입니다. 합성 데이터를 사용했고 문서를 저장하지 않았습니다. [4,000 × 900 mm 새 시안](docs/evidence/chat/new.png)과 [예제 검색 결과](docs/evidence/chat/reference.png)도 볼 수 있습니다.

## 시작하기

### 배포 ZIP을 받은 경우

1. **SignageMCP 0.5.0** 압축을 모두 풀고 폴더를 보관할 위치에 둡니다. Mac은 `1-Connect.command`, Windows는 `1-Connect.cmd`를 한 번 실행합니다.
2. 사용 중인 채팅 도구에서 **`Chat` 폴더만** 엽니다. 연결 설정을 확인하고 `signage-illustrator`를 허용한 뒤 새 대화를 시작합니다.
3. “Illustrator를 실행하지 말고 간판 도구의 연결 상태만 확인해 줘.”라고 입력합니다. 연결되면 위의 연습 문장을 사용하세요.

[7쪽 설치 안내서](docs/guides/setup.pdf)는 설치부터 내 자료 검토와 스킬 저장까지 다룹니다. [3쪽 편집 안내서](docs/guides/editing.pdf)와 [편집 예문](docs/guides/editing-prompts.txt)은 선택한 글자를 바꾸는 연습용입니다.

### 소스에서 시작하기

Git으로 복제한 저장소의 루트에서 실행합니다. Node.js 22.14.0, Corepack, pnpm 10.18.0 기준입니다. 위의 설치용 ZIP과 런타임은 이 저장소에 포함하지 않습니다.

```sh
git submodule update --init --recursive
corepack pnpm install --frozen-lockfile --ignore-scripts
corepack pnpm run setup
corepack pnpm run chat:setup
```

채팅 도구에서 **저장소 루트**를 열고 프로젝트 연결을 허용하세요. `chat:setup`은 이 폴더에만 설정을 만듭니다. 기존 설정과 다르면 중단합니다. [도구별 연결 확인](docs/CHAT.md) · [빌드와 테스트](docs/DEVELOPMENT.md)

## 기존 간판에서 디자인 규칙 찾기

기본 도구 8개로 치과·학원·병원·매장 [합성 예제 20건](examples/library/report.json)을 검색하고 업종과 간판 종류에 따라 공통점과 예외를 비교할 수 있습니다. [예제 자료실](examples/library/index.html)은 내려받아 브라우저에서 열면 됩니다.

**0.5.0 배포판**에는 직접 준비한 비식별 PNG를 검토하는 아홉 번째 도구가 있습니다. `Chat` 옆 `References`의 업종 폴더에 사본을 넣고 검토표에서 상호 위치와 분류를 확인합니다. 서로 다른 작업을 5건 이상 선택하면 일부를 검증용으로 남겨 규칙이 반복되는지 확인합니다.

![합성 간판 6건 중 4건에서 찾은 규칙을 별도 2건으로 검사해 상호 너비와 배경 밝기를 저장하고 주요 색상 계열은 보류한 예시](docs/assets/skill-check.svg)

위 [합성 시험](scripts/skill-fixtures.mjs)에서는 검증용 두 장 중 한 장의 주요 색상이 나머지와 달랐습니다. 사용자가 고른 두 규칙만 로컬에 저장했습니다. 저장한 스킬은 다른 대화나 새 도면에 자동 적용되지 않습니다. [자료 검토와 저장 절차](docs/REFERENCE_PIPELINE.md)

## 지원 범위와 원본 보호

| 경로 | 확인한 범위 |
| --- | --- |
| 채팅 연결 | Codex CLI와 로컬 모의 응답으로 대화 흐름 검증. Claude Code는 임시 환경에서 연결 확인. Antigravity는 설정 형식 확인 |
| 로컬 시안 | 가로세로비 2.8~7의 가로 간판, 네 업종, 시험용 벡터 심볼과 Pretendard ExtraBold, RGB 미리보기 |
| Illustrator | 선택한 문자·벡터 1~4개의 수정 계획과 사본 처리, 새 도면 생성 코드를 모의 환경에서 시험. 실제 Adobe 연결과 제작 출력은 미검증 |
| 배포판 | Apple Silicon Mac에서 압축 해제 후 호출 확인. Windows x64는 파일 구성만 검사. 실계정 모델 호출과 macOS 공증은 미검증 |

실제 편집 경로는 채팅에서 계획을 확인하고, 5분 안에 한 번만 적용을 요청한 뒤 Illustrator에서 승인하도록 설계했습니다. 대상은 새 사본 또는 새 문서입니다. [선택·승인 절차](docs/CHAT.md#권한과-데이터)를 먼저 확인하세요.

채팅에 입력한 정보와 요청한 미리보기는 채팅 서비스가 처리할 수 있습니다. 실제 고객 자료와 계정 정보를 채팅, 공개 이슈, 저장소에 넣지 마세요.

## 개발 문서

[개발과 검증](docs/DEVELOPMENT.md) · [기여 안내](CONTRIBUTING.md) · [기능별 한계](docs/GAP_ANALYSIS.md) · [다음 실기 시험](docs/IMPLEMENTATION_PLAN.md) · [기술 결정](docs/DECISIONS.md)

[Illustrator-MCP](https://github.com/axcel-blade/Illustrator-MCP/tree/651cd055cfd15ae5fd51ff7e9a610b1f375f87e8)의 컴파일러와 브리지, JSX를 활용하며 [Pretendard](https://github.com/orioncactus/pretendard/releases/tag/v1.3.9)를 사용합니다. 각 구성 요소의 라이선스와 자체 코드의 공개 조건은 [저작권 및 출처](THIRD_PARTY_NOTICES.md)에 정리했습니다.
