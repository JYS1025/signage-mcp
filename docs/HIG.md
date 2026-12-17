# 간판공방 화면 설계

2026-12-16 · 시험판 0.4.0. [처음 켠 화면](evidence/desktop/14-panel.png) · [시안 작업대](evidence/desktop/01-editor.png) · [자료실](evidence/desktop/06-library.png) · [안내서](evidence/desktop/52-guide.png)

부모님이 Illustrator에서 보고 있던 간판의 상호를 바꾸는 일을 첫 동작으로 골랐다. 이전 편집기의 화면 배치, 내비게이션, 색상, 아이콘과 상호작용을 다시 만들었다. 로그인, 요금제 선택, 폴더 등록은 필요할 때 연다. 이름, 색상, 창 크기와 간판 예시 모두 이번 구현에서 정한 초기값이다.

## Apple Human Interface Guidelines를 적용한 곳

| 기준 | 적용과 판단 근거 |
|---|---|
| [Mac 작업 방식](https://developer.apple.com/design/human-interface-guidelines/designing-for-macos), [창](https://developer.apple.com/design/human-interface-guidelines/windows), [패널](https://developer.apple.com/design/human-interface-guidelines/panels) | 한 개의 주 창을 Illustrator 옆의 작은 도우미와 넓은 작업 공간으로 전환한다. 작은 창은 오른쪽에서 시작하며 위에 고정할 수 있다. 큰 창으로 바꾸면 고정을 풀고 각 모드의 위치와 크기를 이번 실행 동안 기억한다. 창 제어는 macOS의 실제 컨트롤이다. Windows에는 시스템 제목 표시줄을 쓴다. |
| [사이드바](https://developer.apple.com/design/human-interface-guidelines/sidebars), [도구 막대](https://developer.apple.com/design/human-interface-guidelines/toolbars) | 도우미에서는 현재 선택과 변경 수치에 집중한다. 넓은 화면에선 왼쪽에 작업·보관함, 중앙에 축척과 시안, 오른쪽에 제작 규격과 색상을 둔다. 두 옆 영역을 각각 접어 화면을 넓힐 수 있다. 저장과 Illustrator 전달은 상단에 남긴다. |
| [검색창](https://developer.apple.com/design/human-interface-guidelines/search-fields) | 자료실 내부에 검색어, 출처, 업종, 색상과 세부 특성 필터를 둔다. 유사 정렬이 켜져 있으면 기준과 해제 동작을 표시한다. 연습·미확인·확인 완료·스킬 사용을 글자로 구분한다. |
| [글자](https://developer.apple.com/design/human-interface-guidelines/typography), [접근성](https://developer.apple.com/design/human-interface-guidelines/accessibility) | 도구는 OS 글꼴과 한글 대체 글꼴, 시안은 별도 조판 글꼴을 사용한다. 밝은 화면과 어두운 화면, 대비 증가, 동작 줄이기, 키보드 포커스, 확대를 지원한다. 아이콘에 이름을 붙이고 상태를 색과 글자로 전달한다. 앱 배경이 바뀌어도 시안의 실제 RGB는 그대로다. |

[메인 프로세스](../src/desktop/main.ts)의 `frame`과 `fitWindow`, [화면 뼈대](../desktop/index.html), [공통 스타일](../desktop/style.css), [도우미 스타일](../desktop/companion.css), [자료실과 시트](../desktop/pages.css)를 함께 본다. Electron의 웹 콘텐츠와 네이티브 창·메뉴를 조합했다. Illustrator에 도킹되는 플러그인은 미구현이다. Apple 디자인 지침을 설계 근거로 삼았고 별도 Apple 평가나 인증을 받지 않았다.

## 직접 따라 해 볼 동작

- [도우미](evidence/desktop/14-panel.png) → 예제로 연습하기 → [세 항목 한꺼번에](evidence/desktop/16-selection.png) → [변경안 보기](evidence/desktop/17-proposal.png) → [연습 적용](evidence/desktop/18-practiced.png). 입력 해석이 어려우면 항목 하나를 눌러 [숫자로 바꾼다](evidence/desktop/19-numeric.png).
- [간판 정보](evidence/desktop/01-editor.png) → [비교](evidence/desktop/04-compare.png) → PNG 저장. 실제 작업 사본에 연결하는 [전달 확인](evidence/desktop/20-handoff.png)은 로컬 계획 단계까지 시험했다.
- [자료 분류](evidence/desktop/07-review.png) → [그룹 찾기](evidence/desktop/10-discovery.png) → [별도 검증 사례](evidence/desktop/11-evidence.png) → [적용 전 비교](evidence/desktop/09-apply.png). Illustrator의 선택 문자에는 [상호 크기 제안](evidence/desktop/21-references.png)만 제공한다.
- 사용 방법에서 [그림으로 따라 하기](evidence/desktop/52-guide.png)를 연다. 안내 창의 문서는 로컬에 포함돼 있다. 스크립트와 Node, 앱의 IPC API가 없고 네트워크가 차단된다. Esc로 닫으면 원래 화면으로 돌아간다.

## 구독 계정 화면

[서비스 선택](evidence/desktop/15-panel-login.png)은 세 서비스 중 하나를 고르는 구역과 다음 동작을 분리했다. 아래 고정 영역은 창을 줄일 때도 로그인과 선택 버튼을 유지한다. ChatGPT의 로그인 완료, [권한 요청](evidence/desktop/63-plan-permission.png), [사용량 안내](evidence/desktop/54-usage-limit.png)를 구별한다. 이미 로그인한 경우 [활성 계정](evidence/desktop/66-account-active.png)과 **사용량 관리**를 표시하고 다른 계정 로그인은 펼쳐서 볼 수 있게 했다. Claude와 Gemini는 계정 정보를 받지 않으므로 선택한 경로만 표시한다. [직접 전달](evidence/desktop/59-chat-paste.png)과 [도구 연결](evidence/desktop/60-claude-brief.png)은 각 단계에서 사용자가 다음에 할 일을 설명한다.

[구독 연결 시험](evidence/desktop/subscription-report.json)은 별도 10개 화면에서 조작부 가로 이탈, 하단 버튼과 WCAG 자동 검사를 포함한다. 어두운 380 × 570 창의 120% 확대 상태에서 [Google 도구](evidence/desktop/64-google-small.png)와 [붙여넣기](evidence/desktop/65-paste-small.png)를 확인했다. 긴 본문은 위아래로 스크롤한다. 선택과 확인 버튼은 계속 보인다.

## 키보드

| Mac | 동작 |
|---|---|
| ⌘⇧0, ⌘1, ⌘2, ⌘3, ⌘4 | 도우미, 시안 만들기, 작업 기록, 자료실, 디자인 스킬 |
| ⌘F, ⌘, | 자료실 검색, AI 연결 |
| ⌘⌥S, ⌘⌥I | 사이드바, 간판 정보 표시 전환 |
| ⌘S, ⌘⇧S | 새 작업으로 시안 저장, 선택한 PNG 저장 |
| ⌘Return | 도우미에서 요청을 변경안으로 확인. 원본에 바로 적용하지 않는다. |
| ⌘=, ⌘-, ⌘0 | 확대, 축소, 기본 배율 |
| 방향키, ⇧방향키 | 자료실 상호 영역에 포커스를 두고 위치와 크기 조절 |

Windows용 메뉴는 ⌘에 Ctrl, ⌥에 Alt를 사용하도록 구성했다. 실제 PC 키 입력은 미검증이다.

## 검증과 한계

[화면 검사 코드](../scripts/check-hig.mjs)가 [26개 화면 상태](evidence/desktop/hig-report.json)를 검사했다. 작은 창 기본 442 × 870, 최소 380 × 570, 작업 공간 기본 1,350 × 886, 최소 980 × 660이다. 화면에 맞춰 줄어들 수 있다. 기본 배율과 125%에서 주요 조작부의 좌우 이탈·잘림, 작은 버튼, 키보드와 메뉴, 새 작업으로 전환할 때 미저장 확인 흐름을 시험했다. [최소 창](evidence/desktop/25-min-panel.png) · [어두운 첫 화면](evidence/desktop/23-dark-home.png) · [어두운 편집기](evidence/desktop/32-dark-editor.png) · [확대 자료실](evidence/desktop/38-zoom-library.png) · [높은 대비](evidence/desktop/44-contrast.png)

axe-core의 WCAG 태그 자동 검사와 이 검사는 모든 시각·입력 조건을 포괄하지 않는다. 실제 VoiceOver 읽기 순서, 다중 모니터·한글 입력기, 부모님의 클릭 정확도, Illustrator와 포커스를 주고받을 때의 동작을 추가 검증한다. [실기 순서](IMPLEMENTATION_PLAN.md)를 따른다.
