<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/signage-mcp-dark.webp">
  <img src="docs/assets/signage-mcp.webp" alt="Signage MCP — 주홍색 돌출 간판에 오른쪽 위를 가리키는 흰 화살표">
</picture>

# Illustrator 간판 도구

**Signage MCP**는 Codex, Claude Code, Antigravity에서 한국어로 간판 시안을 만들고 Adobe Illustrator의 선택 항목을 수정하는 로컬 MCP 서버입니다. 채팅 도구가 서버를 실행합니다. 별도 편집 화면이나 이 프로젝트용 API 키는 필요하지 않습니다.

[내 간판에서 규칙 찾기](#기존-간판에서-디자인-규칙-찾기) · [인쇄용 안내서](docs/guides/setup.pdf) · [휴대폰 안내서](docs/guides/setup-mobile.pdf) · [복사용 문장](docs/guides/setup-prompts.txt) · [GitHub 주소로 설치](#github-주소로-설치하기) · [검증](docs/TEST_REPORT.md)

> **시험판** · Illustrator 없이 연습과 PNG 미리보기를 사용할 수 있습니다. 실제 Illustrator에서 편집 가능한 `.ai` 사본을 저장하고 다시 여는 과정은 아직 검증하지 않았습니다. 고객 도면은 사용하지 마세요.

## 시작하기

**이미 설치했다면 쓰던 Chat을 여세요.** 학습판 0.8.0부터 아래 한 줄로 업데이트합니다. 기존 0.5.0~0.7.0은 [첫 업데이트 문장](docs/UPDATE.md)을 한 번만 보내세요. 저장한 디자인 스킬, 검토표와 수정 이력을 옮길 필요가 없습니다.

> 간판 프로그램 업데이트해 줘.

새 버전을 설치한 경우에만 코덱스를 완전히 종료했다가 **같은 Chat**에서 새 채팅을 여세요. 현재 버전만 알려면 “지금 연결된 간판 프로그램 버전만 알려 줘.”라고 보내세요.

[최신 배포본 받기](https://github.com/JYS1025/signage-mcp/releases/latest) · [업데이트 동작과 복구](docs/UPDATE.md#설치가-멈췄을-때)

**다음에도 이렇게 만들고 싶은 간판을 먼저 고르세요.** 예를 들어 예전에 만든 치과 간판에서 상호가 차지하는 폭이 늘 비슷했다면, 이 비율을 내 디자인 스킬로 저장해 새 시안을 점검할 수 있습니다. 첫날은 마음에 드는 기준 하나를 저장하는 데까지 해 보세요.

**처음이라면 [GitHub 주소와 설치 문장](#github-주소로-설치하기)을 코덱스에 보내세요.** 학습판 ZIP을 따로 받을 필요가 없습니다. 이미 `Chat`을 연결했다면 [기존 간판 고르기](#기존-간판에서-디자인-규칙-찾기)부터, 스킬을 저장했다면 [첫 시안 확인](#저장한-스킬로-첫-시안-확인하기)부터 보세요.

### GitHub 주소로 설치하기

[인쇄용 2쪽](docs/guides/setup.pdf#page=2) · [휴대폰용 3~4쪽](docs/guides/setup-mobile.pdf#page=3) · [설치 명령](#소스에서-시작하기)

1. [컴퓨터용 ChatGPT](https://chatgpt.com/download/)에 로그인하고 왼쪽 위에서 **Codex**를 누르세요. ‘다운로드’에 **간판연습**이라는 빈 폴더를 만드세요.
2. 코덱스에서 [윈도우는 Ctrl + O](https://learn.chatgpt.com/docs/windows/windows-app), [맥은 command + O](https://learn.chatgpt.com/docs/reference/troubleshooting)를 누르세요. 방금 만든 **간판연습**을 고르고 ‘열기’를 누르세요.
3. 그 폴더에서 ‘새 채팅’을 열고 **아래 주소와 문장을 함께** 보내세요. [설치문장.txt](docs/guides/설치문장.txt)를 받으셨다면 그 파일만 열어 내용 전체를 붙여넣어도 됩니다. Git이나 Node.js가 필요할 수 있습니다. 낯선 설치나 보안 경고가 나오면 멈추세요.

```text
https://github.com/JYS1025/signage-mcp
간판 학습판을 설치해 줘. 서브모듈과 함께 받아 README의 chat:setup:learning까지 진행해 줘. 추가 프로그램은 설치 전에 물어봐 줘. 기존 파일과 전역 설정은 그대로 두고 일러스트레이터는 열지 마. 도구 11개를 확인하고 Chat 폴더 위치를 알려 줘.
```

4. **도구 11개**를 확인했다는 답이 나오면 같은 단축키를 누르세요. `간판연습` 안의 **`SignageMCP → Chat`**을 [새 작업 폴더](https://learn.chatgpt.com/docs/projects)로 여세요. 폴더와 도구 이름 `signage-illustrator`를 확인하고 허용하세요.
5. `Chat`에서 **새 채팅**을 누르고 아래 한 줄을 보내세요. [FIRST.txt](docs/guides/FIRST.txt)에도 같은 문장이 있습니다.

> 내 간판으로 디자인 스킬을 먼저 만들고 싶어. 파일은 열지 말고 준비할 일부터 하나씩 알려 줘.

`간판연습`에 생긴 두 폴더는 모두 남겨 두세요. `signage-mcp`는 프로그램과 모델을 보관하고, `SignageMCP`는 채팅 연결과 내 자료를 보관합니다. 매번 여는 폴더는 **`SignageMCP/Chat`**입니다. [자료와 설정이 저장되는 곳](docs/CHAT.md#github-주소로-시작하기)

### 배포 ZIP을 받은 경우

처음 설치할 때 [Mac Apple Silicon](https://github.com/JYS1025/signage-mcp/releases/download/v0.8.0/SignageMCP-0.8.0-mac-arm64.zip) 또는 [Windows x64](https://github.com/JYS1025/signage-mcp/releases/download/v0.8.0/SignageMCP-0.8.0-windows-x64.zip) 중 하나만 받으세요. Windows는 구성 검사까지 마쳤고 Mac 공증과 실제 Illustrator 작업은 미검증입니다.

1. [인쇄용 9쪽](docs/guides/setup.pdf#page=9)이나 [휴대폰용 17~18쪽](docs/guides/setup-mobile.pdf#page=17)을 펴세요. GitHub 주소로 설치했다면 건너뛰세요. 별도로 받은 **SignageMCP** 압축 파일을 새 위치에 모두 푸세요. GitHub의 ‘Download ZIP’에는 연결 프로그램과 서브모듈 내용이 없습니다.
2. Apple Silicon 맥은 `1-Connect.command`, 윈도우 x64는 `1-Connect.cmd`를 한 번 실행하세요. ‘준비 완료’ 또는 ‘이미 준비’가 나오면 그대로 두세요. 보안 경고가 뜨면 멈추세요.
3. [컴퓨터용 ChatGPT](https://chatgpt.com/download/)에 로그인하고 왼쪽 위 **Codex**를 누르세요. 윈도우는 Ctrl + O, 맥은 command + O를 누르고 **SignageMCP 안의 `Chat`**을 여세요. 폴더와 도구 이름 `signage-illustrator`를 확인하고 허용하세요.
4. `Chat`에서 새 채팅을 열고 [첫 질문](docs/guides/FIRST.txt)을 보내세요. 0.8.0은 업데이트를 포함한 도구 11개입니다. 0.7.0은 AI·PDF·PNG, 0.6.0은 PNG만 검토하며 둘 다 도구 10개입니다. 0.5.0은 도구 9개입니다.

## 기존 간판에서 디자인 규칙 찾기

[인쇄용 3~5쪽](docs/guides/setup.pdf#page=3) · [휴대폰용 5~9쪽](docs/guides/setup-mobile.pdf#page=5) · [한 줄씩 복사하기](docs/guides/setup-prompts.txt)

**학습판 0.7.0부터 PDF 호환 `.ai` 사본을 바로 넣을 수 있습니다.** PNG만 된다는 답을 받았다면 [사용 중인 Chat에서 업데이트](docs/UPDATE.md)하세요.

1. **한 업종, 한 종류의 완성본을 고르세요.** 가로세로 비율이 비슷한 치과 벽면 간판 6~10건이면 좋습니다. 한 주문당 한 파일씩 고르세요. 사용 허가를 받은 사본에서 상호와 로고를 가상으로 바꾸고 전화번호와 주소를 지우세요. 파일명, 숨긴 레이어와 다른 면에 남은 고객 정보도 확인하세요.
2. **`SignageMCP/References/치과`에 사본을 넣으세요.** 원본은 그대로 둡니다. 각 업종 폴더 바로 아래에서 한 번에 한 형식만 읽습니다. 채팅에 파일을 올리지 마세요.
3. **`Chat`에서 아래 문장을 보내세요.** PDF 호환으로 저장한 `.ai` 사본은 Illustrator를 켜지 않아도 읽습니다. PDF나 PNG가 있다면 문장의 `.ai`를 해당 형식으로 바꾸세요.

> 치과 폴더의 .ai 사본으로 벽면 간판 검토표만 만들어 줘.

![합성 PDF 검토표 한 칸. 상호 영역과 겹친 문자에서 글꼴과 크기를 확인한 예](docs/evidence/chat/artwork-output.png)

예시에서 **48%**는 화면에 보이는 상호 높이입니다. **53.3%**는 225pt 작업판에 지정한 120pt 글자 크기의 비율입니다. 글자가 도형으로 바뀌어도 배치와 색은 비교할 수 있습니다. 원래 글꼴과 자간은 추정하지 않습니다.

4. **검토표에서 쓸 그림을 고르세요.** `References` 안의 새 검토 폴더에서 `목록.txt`와 검토표를 엽니다. 초록 테두리와 설명이 맞는 서로 다른 작업 5건 이상을 고르세요. 한 파일에서는 한 면만 고릅니다. **검토번호와 고른 그림 번호**를 같은 채팅에 알려 주세요.
5. **반복된 특징 중 원하는 것만 저장하세요.** `후보.txt`에서 따로 남긴 그림에서도 맞았는지 확인하세요. 이번에는 그 파일의 새 **저장번호와 고른 항목 이름**을 알려 주세요. `내-디자인-스킬.txt`에 선택한 항목이 보이면 끝입니다. 다음에 쓸 `검토-`로 시작하는 폴더 이름을 적어 두세요.

**레이어와 자간도 확인하고 싶다면** [Illustrator 객체 검토 방법](docs/AI_REFERENCES.md)을 보세요. 업무 문서가 없는 환경에서 직접 열어 둔 시험용 사본만 읽습니다. 실제 Illustrator에서는 아직 검증 전입니다. 일반 검토에서 읽히지 않는 사본은 [Adobe의 PDF 호환 저장 안내](https://helpx.adobe.com/kr/illustrator/desktop/save-and-export/export-files-to-different-formats/save-artwork-in-illustrator-ai-format.html)도 참고하세요.

![합성 간판 6건 중 4건에서 찾은 규칙을 별도 2건으로 검사해 상호 너비와 배경 밝기를 저장하고 주요 색상 계열은 보류한 예시](docs/assets/skill-check.svg)

위 [합성 시험](scripts/skill-fixtures.mjs)에서는 검증용 두 장 중 한 장의 주요 색상이 나머지와 달랐습니다. 사용자가 고른 두 규칙만 로컬에 저장했습니다. 저장한 스킬은 다른 대화나 새 도면에 자동 적용되지 않습니다. [자료 검토와 저장 절차](docs/REFERENCE_PIPELINE.md)

### 저장한 스킬로 첫 시안 확인하기

**0.8.0 학습판**에서 저장한 기준을 읽고 이번 간판에 쓸 특징을 직접 말해 주세요. 아래는 밝은 바탕을 골랐을 때의 가상 예입니다. 아래 문장으로 시안을 먼저 받아 보세요.

> 가을연습치과 벽면 간판, 가로 4m 세로 90cm. 흰 바탕에 남색 글씨, 상호 크기 설정 80%로 시안 그림만 보여 줘. 적용하지 마.

그림이 나오면 **`내-디자인-스킬.txt` 맨 아래의 비교 문장 한 줄만** 복사해 같은 채팅에 보내세요. 예전 파일에 문장이 없다면 다음 예시의 대괄호를 지우고 실제 검토 폴더 이름을 넣어 주세요.

> 방금 만든 치과 벽면 간판 시안을 [검토 폴더 이름]에 저장한 규칙과 비교해 줘. 적용하지 마.

`References` 안의 새 학습 폴더에서 `추천.txt`를 여세요. **수정 기록이 없어 제안이 보류돼도** 같은 업종·종류·비율 범위라면 ‘기준’과 ‘현재’를 볼 수 있습니다. 차이가 눈에 띄면 한 가지만 고치고 다시 비교하세요.

[인쇄용 6쪽](docs/guides/setup.pdf#page=6)과 [휴대폰용 11~12쪽](docs/guides/setup-mobile.pdf#page=11)의 합성 예시에서는 상호 크기 설정만 80%에서 96%로 바꾸자 간판에서 상호가 차지하는 폭이 54.6%에서 65.5%로 바뀌었습니다. 실제로 읽기 좋은지는 두 그림을 보고 판단하세요.

## 고친 경험을 다음 주문에 쓰기

**0.8.0 학습판**은 이 컴퓨터에서 CLIP으로 그림과 설명을 비교합니다. 상호 너비와 여백 같은 측정값에 장식 밀도, 정보 위계, 색감과 색의 수를 더해 살펴봅니다. 직접 고른 항목만 다음 시안과 비교할 수 있습니다.

> 이전 안보다 로고를 줄인 쪽이 균형이 좋아서 채택했어. 이 치과 벽면 간판의 수정 기록표를 만들어 줘.

열 번째 도구 `signage_memory`는 기록표를 보여 주고 확인을 기다립니다. 다음 주문에서 비교를 요청하면 채택한 사례와 반례를 찾습니다. 두 안 중 하나를 직접 고른 기록이 충분하면 로컬에서 후보의 순서도 다시 계산합니다. 제안을 고르는 단계와 Illustrator에 실제 적용하는 단계는 분리했습니다.

[채팅에 쓸 문장](docs/LEARN.txt) · [전후 그림과 학습 원리](docs/LEARNING.md) · [학습판 빌드](docs/DEVELOPMENT.md#학습판-080) · [검증한 ZIP의 해시](docs/evidence/chat/packages-0.8.0.json)

## 내장 예제로 연습하기

아직 참고할 간판이 없다면 아래 합성 예제로 연습해 보세요. 이 예제는 개인 스킬로 저장하지 않습니다.

### 첫 연습

컴퓨터에서 ChatGPT 앱을 열고 **Codex**를 누르세요. 왼쪽에서 `Chat`을 고른 뒤 **그 폴더 안에서 새 채팅**을 여세요. 화면 아래 입력칸에 다음 한 줄을 쓰고 위쪽 화살표를 한 번 누르세요.

> 치과 벽면 간판 연습 예제 두 장을 그림으로 보여 줘. 일러스트레이터는 열지 마.

그림이나 예제 이름 두 개가 보이면 성공입니다. 다음에 하던 작업을 고치려면 왼쪽에서 전에 나눈 대화 제목을 누르세요. 새 간판은 같은 작업 폴더 안에서 ‘새 채팅’으로 시작하세요.

[인쇄용 10쪽](docs/guides/setup.pdf#page=10) · [휴대폰용 19쪽](docs/guides/setup-mobile.pdf#page=19) · [편집 안내서](docs/guides/editing.pdf) · [편집 예문](docs/guides/editing-prompts.txt)

기본 도구 8개로 치과·학원·병원·매장 [합성 예제 20건](examples/library/report.json)을 검색하고 업종과 간판 종류에 따라 공통점과 예외를 비교할 수 있습니다. [예제 자료실](examples/library/index.html)은 내려받아 브라우저에서 열면 됩니다.

**치과 간판에 왼쪽 로고가 많으면 치과만의 특징일까요?** 이 예제에서는 치과 벽면 5건과 다른 업종의 벽면 8건이 모두 왼쪽 로고를 씁니다. 소스에서 실행하는 `signage_study`는 조건이 같은 다른 업종의 일치 수도 보여 줍니다. [선행 연구와 검증 결과](docs/DESIGN_SKILL_RESEARCH.md)에서 배치별 대표 그림과 작은 표본의 한계를 확인할 수 있습니다.

### 소스에서 시작하기

**GitHub 링크로 학습판 설치를 요청받은 경우** 사용자가 연 빈 폴더에서 아래 순서로 실행합니다. 이미 서브모듈까지 복제한 경우 복제 단계는 생략합니다. Git, Node.js 22.14 또는 24 계열, Corepack 또는 pnpm 10.18.0, curl과 tar가 필요합니다. 설치가 필요한 프로그램은 먼저 사용자에게 설명합니다. 현재 로그인과 전역 설정, 기존 작업 폴더는 그대로 둡니다.

```sh
git clone --recurse-submodules https://github.com/JYS1025/signage-mcp.git signage-mcp
cd signage-mcp
corepack pnpm install --frozen-lockfile --ignore-scripts
corepack pnpm run setup
corepack pnpm run chat:setup:learning
```

이미 복제했다면 저장소 안에서 `git submodule update --init --recursive`로 고정 커밋을 준비합니다. Corepack 대신 설치되어 있는 pnpm 10.18.0을 써도 됩니다. 첫 실행 때 [고정된 공개 모델과 런타임](scripts/prepare-vision.mjs)을 다운로드해 해시를 확인합니다. 고객 자료를 받을 필요가 없습니다. 설치기는 Illustrator를 실행하지 않고 MCP 도구 이름과 도면 입력 형식을 확인합니다.

- **완료** 시 11개가 확인된 경우에만 `SignageMCP/Chat`의 절대 경로와 [첫 질문](docs/guides/FIRST.txt)을 알려 주세요. 사용자에게 폴더 신뢰와 도구 연결 승인을 맡깁니다.
- **충돌** 시 기존 `SignageMCP`, 연결 파일과 자료를 덮어쓰지 마세요. 이미 설치한 경우 [같은 Chat에서 업데이트](docs/UPDATE.md)하세요. 별도 새 설치에는 기존 기록이 자동으로 복사되지 않습니다.
- **기존 8개 도구만 쓰는 개발용 연결**은 마지막 명령 대신 `corepack pnpm run chat:setup`을 실행하고 저장소 루트를 엽니다. 이 경로는 개인 스킬을 저장하지 않습니다.

[도구별 연결 확인](docs/CHAT.md) · [빌드와 테스트](docs/DEVELOPMENT.md) · [GitHub 설치 검증](docs/TEST_REPORT.md#github-설치와-안내서)

## 한 문장으로 세 항목 바꾸기

> 연습용 치과 간판에서 상호는 5% 키우고 로고는 10% 줄여 줘. 전화번호는 작업 도면 기준 오른쪽으로 3mm 옮겨 줘. 전후 그림만 보여 주고 적용은 기다려 줘.

| 변경 전 | 변경 후 |
| :---: | :---: |
| [![기존 크기의 심볼과 서울바른치과 상호, 전화번호](docs/evidence/chat/before.png)](docs/evidence/chat/before.png) | [![상호 105%, 로고 90%, 전화번호 오른쪽 3mm 이동](docs/evidence/chat/after.png)](docs/evidence/chat/after.png) |

두 그림은 [Codex 연습 실행](docs/evidence/chat/codex-0.5.0.json)에서 받은 로컬 PNG입니다. 합성 데이터를 사용했고 문서를 저장하지 않았습니다. [4,000 × 900 mm 새 시안](docs/evidence/chat/new.png)과 [예제 검색 결과](docs/evidence/chat/reference.png)도 볼 수 있습니다.

## 지원 범위와 원본 보호

| 경로 | 확인한 범위 |
| --- | --- |
| 채팅 연결 | Codex CLI와 로컬 모의 응답으로 대화 흐름 검증. Claude Code는 임시 환경에서 연결 확인. Antigravity는 설정 형식 확인 |
| 로컬 시안 | 가로세로비 2.8~7의 가로 간판, 네 업종, 시험용 벡터 심볼과 Pretendard ExtraBold, RGB 미리보기 |
| .ai 참고 자료 | 공개 .ai 6건으로 출력면 읽기와 제외를, 한글 합성 자료로 규칙 저장을 시험. 레이어·그룹·자간 읽기는 모의 Illustrator 객체로 시험 |
| Illustrator | 선택한 문자·벡터 1~4개의 수정 계획과 사본 처리, 새 도면 생성 코드를 모의 환경에서 시험. 실제 Adobe 연결과 제작 출력은 미검증 |
| 배포판 | Apple Silicon Mac에서 압축 해제 후 호출 확인. Windows x64는 파일 구성만 검사. 실계정 모델 호출과 macOS 공증은 미검증 |

실제 편집 경로는 채팅에서 계획을 확인하고, 5분 안에 한 번만 적용을 요청한 뒤 Illustrator에서 승인하도록 설계했습니다. 대상은 새 사본 또는 새 문서입니다. [선택·승인 절차](docs/CHAT.md#권한과-데이터)를 먼저 확인하세요.

채팅에 입력한 정보와 요청한 미리보기는 채팅 서비스가 처리할 수 있습니다. 실제 고객 자료와 계정 정보를 채팅, 공개 이슈, 저장소에 넣지 마세요.

## 개발 문서

[구조](docs/ARCHITECTURE.md) · [개발과 검증](docs/DEVELOPMENT.md) · [기여 안내](CONTRIBUTING.md) · [기능별 한계](docs/GAP_ANALYSIS.md) · [다음 실기 시험](docs/IMPLEMENTATION_PLAN.md) · [기술 결정](docs/DECISIONS.md)

[Illustrator-MCP](https://github.com/axcel-blade/Illustrator-MCP/tree/651cd055cfd15ae5fd51ff7e9a610b1f375f87e8)의 컴파일러와 브리지, JSX를 활용하며 [Pretendard](https://github.com/orioncactus/pretendard/releases/tag/v1.3.9)를 사용합니다. 각 구성 요소의 라이선스와 자체 코드의 공개 조건은 [저작권 및 출처](THIRD_PARTY_NOTICES.md)에 정리했습니다.
