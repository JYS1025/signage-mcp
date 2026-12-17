# 내 구독 계정으로 사용하기

**현재 사용법은 [기존 채팅에서 직접 실행](CHAT.md)이다.** Codex, Claude Code, Antigravity(agy) 중 사용하는 제품에서 로그인하고 프로젝트 MCP를 허용한다. 별도 앱의 로그인이나 연결 문장, 키가 필요 없다. 구독의 지원 범위, 사용량과 추가 과금 설정은 각 호스트에서 확인한다. 이 MCP는 계정 선택, 토큰 저장, 모델 API 호출 또는 계정 간 전환을 수행하지 않는다.

## 이전 독립 앱 전용 안내

간판공방 0.4의 **AI 연결**에는 세 서비스만 있다. API 키를 만들거나 입력하는 단계가 없다. 가장 간단한 경로는 ChatGPT를 한 번 연결하고 간판공방에서 요청마다 전송 내용을 확인하는 것이다. 치수 입력, 예제 수정, 간판 생성, 자료실 검색과 스킬 분석은 로그인 없이 이 컴퓨터에서 동작한다.

[도우미의 AI 연결 화면](evidence/desktop/15-panel-login.png) · [그림 안내서](evidence/desktop/52-guide.png) · [전송하는 정보](DESKTOP.md#ai-연결과-요금)

| 사용하는 계정 | 로그인하는 곳 | 수정 제안을 받는 방법 |
|---|---|---|
| ChatGPT | 간판공방의 **Sign in with ChatGPT**로 연 OpenAI 로그인 화면 | 허용된 플랜과 모델을 선택하고 **ChatGPT에 보내기** |
| Claude | [Claude 웹](https://claude.ai/new) 또는 Claude Desktop | **직접 전달**로 답변을 붙여넣거나 **도구 연결**로 Claude Desktop에서 제안 받기 |
| Google | [Gemini 웹](https://gemini.google.com/app) 또는 Antigravity | **직접 전달**로 답변을 붙여넣거나 **도구 연결**로 Antigravity에서 Gemini 모델 선택 |

**사용 한도는 계정마다 다르다.** 간판공방은 한도를 소진하거나 로그인에 실패해도 다른 유료 경로로 전환하지 않는다. 해당 서비스에서 별도로 허용한 크레딧과 추가 사용 설정은 적용될 수 있다. 앱에서 추가 구매를 진행하지 않는다. 부모님은 각자 자신의 계정으로 연결한다.

## ChatGPT로 처음 요청하기

1. 도우미 오른쪽 아래 **AI 연결 → ChatGPT → Sign in with ChatGPT**를 누른다. 기본 브라우저의 OpenAI 화면에서 계정과 워크스페이스를 선택하고 간판공방의 플랜 사용을 허용한다. 앱은 비밀번호를 받지 않는다.
2. [플랜 연결 확인](evidence/desktop/53-plan-welcome.png)이 나오면 **확인**을 누른다. [사용 동의 필요](evidence/desktop/63-plan-permission.png)가 나오면 해당 계정의 **플랜 사용 허용**으로 동의를 다시 요청할 수 있다. 계정이나 조직에서 허용하지 않으면 연결을 중단한다.
3. **예제로 연습하기**에서 “상호를 5% 키워 줘”를 입력하고 **AI 해석**을 누른다. [전송할 정보](evidence/desktop/22-selection-ai.png)를 확인하고 **ChatGPT에 보내기**를 누른다. 변경안과 대상이 맞아야 **연습 적용**을 누른다.
4. [한도 안내](evidence/desktop/54-usage-limit.png)가 보이면 **사용량 관리**에서 앱별 한도와 플랜 설정을 확인한다. 사용을 끝내려면 AI 연결에서 해당 계정의 **로그아웃**을 누른다.

이미 연결한 계정은 [사용 중](evidence/desktop/66-account-active.png)으로 보인다. 다른 서비스를 쓰다가 돌아오면 계정 탭에서 [ChatGPT 선택](evidence/desktop/67-back-chatgpt.png)을 누른다. 다른 사람이 쓸 때는 **다른 계정 추가**를 열어 본인 계정으로 로그인한다. [로그아웃된 계정](evidence/desktop/68-signed-out.png)은 **다시 로그인**으로 같은 연결을 이용한다.

로그인과 플랜 사용 허가는 별개다. 허가된 계정에 한해 OpenAI의 [로컬 앱 절차](https://developers.openai.com/siwc/token-sharing-open-source)에 따라 사용자 계정의 액세스 토큰으로 [모델 목록과 응답](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference)을 요청한다. 구독 경로도 통신에는 Responses API를 사용한다. 개발자용으로 발급한 키를 사용하지 않는다. [플랜과 크레딧 안내](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites) · [내 사용량 설정](https://chatgpt.com/settings/usage)

## Claude와 Gemini에서 직접 전달하기

1. **AI 연결 → [Claude](evidence/desktop/55-claude-signin.png) 또는 [Gemini](evidence/desktop/57-gemini-signin.png) → 직접 전달**을 고른다. **열기**로 공식 사이트에 로그인하고 간판공방으로 돌아와 아래의 **선택** 버튼을 누른다. 선택 표시는 사용할 서비스를 기억한다는 의미다. 로그인 상태는 해당 서비스에서 확인한다.
2. 수정 요청을 쓰고 **AI 해석**에서 전송 내용을 확인한다. **계속 → [요청문 복사하고 열기](evidence/desktop/59-chat-paste.png)**를 누른다. 공식 채팅에 붙여넣는다. 이미지가 있으면 [이미지 복사](evidence/desktop/62-image-handoff.png)를 누르고 같은 대화에 붙여넣은 뒤 전송한다.
3. 채팅 답변 전체를 복사해 간판공방의 빈칸에 붙여넣고 **답변 확인**을 누른다. 형식이 맞지 않으면 채팅에 “처음 요청한 JSON 하나만 다시 보여 줘”라고 입력한다. 유효한 제안만 검토할 수 있다.

**취소**해도 이미 붙여넣었거나 보낸 정보는 회수되지 않는다. 복사한 문구와 미리보기는 사용 중인 클립보드 기록이나 기기 동기화에 남을 수 있다. 고객의 동의와 처리 조건을 확인하기 전에는 연습 자료만 쓴다.

## Claude Desktop 또는 Antigravity에서 도구 연결하기

**도구 연결**은 채팅 답변을 다시 복사할 필요가 없다. 공식 앱에서 먼저 로그인하고 매 요청마다 연결 문장을 그 앱의 새 대화에 붙여넣어 전송한다. 도구를 한 번만 연결해 두면 된다. 간판공방을 먼저 계속 쓸 위치에 둔다. 처음에 확장 설치와 설정 변경이 제한되면 직접 전달로 연습한다.

### Claude Desktop

1. **AI 연결 → Claude → 도구 연결 → [Claude 확장 만들기](evidence/desktop/56-claude-extension.png)**를 누른다. 확인 뒤 폴더에 나타나는 `signage-studio.mcpb`를 두 번 클릭한다.
2. Claude에서 설치를 확인한다. 열리지 않으면 Claude 설정 → 데스크톱 앱 → 확장 관리 → 고급 설정 → 확장 설치에서 같은 파일을 고른다. 기기별로 만드는 로컬 시험 확장이며 서명되지 않았다. 보안 정책을 바꾸지 않는다.
3. **Claude 선택**을 누른다. 확장에는 이 기기의 앱 위치가 들어 있다. 다른 기기로 보낼 때는 그 기기의 앱에서 새로 만든다. 앱을 옮기면 기존 확장을 확인하고 다시 만든다. [Claude Desktop 확장 안내](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop)

Claude 계정과 구독은 공식 Claude에서 사용한다. 간판공방은 다른 앱의 인증 파일을 가져오거나 Claude 세션을 대행하지 않는다. [Anthropic의 인증 및 사용 조건](https://code.claude.com/docs/en/legal-and-compliance) · [Claude 계정 로그인](https://support.claude.com/en/articles/13189465-log-in-to-your-claude-account)

### Google Antigravity

1. **AI 연결 → Gemini → 도구 연결 → [Antigravity에 도구 추가](evidence/desktop/58-google-tools.png)**를 누른다. 표시된 설정 경로와 전체 프로젝트에 적용되는 범위를 확인하고 원하는 경우에만 승인한다.
2. Antigravity의 **Customizations → Installed → MCP Servers**에서 `signage-studio`를 확인한다. 필요하면 진행 중인 작업을 저장하고 공식 앱을 다시 연다. Google 계정으로 로그인해 해당 계정에 제공되는 Gemini 모델을 선택한다. 간판공방에서 **Gemini 선택**을 누른다.
3. 기존 `~/.gemini/config/mcp_config.json`이 있으면 같은 폴더의 `mcp_config.before-signage-….bak`에 기존 바이트를 보존한다. 다른 설정 항목을 유지한다. 같은 이름에 다른 경로가 있거나 설정을 안전하게 해석할 수 없으면 추가를 중단한다. 백업에 다른 도구 정보가 포함될 수 있으므로 공유하지 않는다.

Gemini 웹과 Antigravity의 지원 모델·한도는 다를 수 있다. [Google의 계정 안내](https://antigravity.google/docs/faq/) · [공식 MCP 연결과 설정 범위](https://antigravity.google/docs/mcp/)

### 연결한 도구로 제안 받기

1. **AI 해석** 또는 검토 요청에서 보낼 문구와 그림을 확인한다. **계속 → [연결 문장 복사하고 열기](evidence/desktop/60-claude-brief.png)**를 누른다.
2. 같은 컴퓨터의 공식 앱에서 새 대화에 붙여넣고 보낸다. 요청을 읽고 제안을 제출할 수 있는 일회용 코드가 있으므로 다른 사람에게 보내지 않는다. 이 대화에는 `signage_request`와 `signage_reply`만 필요하다. 다른 도구 호출을 승인할 필요가 없다.
3. 간판공방의 [제안 도착 화면](evidence/desktop/61-suggestion-ready.png)에서 **답변 확인**을 누른다. 남은 시간 안에 확인하지 못하면 요청 내용부터 다시 검토한다. AI가 제안을 보내도 열려 있는 도면은 바뀌지 않는다.
4. **선택 해제**는 간판공방의 선택만 바꾼다. 공식 앱에서 로그아웃하거나 도구를 완전히 제거하려면 해당 앱의 계정 또는 확장·MCP 설정을 이용한다. 기존에 생성한 확장 파일과 설정 사본은 임의로 지우지 않는다.

## 구현과 검증 범위

- 0.3의 키 기반 연결은 세 공급자의 호출 형식을 비교하던 개발 경로다. 0.4에서 배포 대상에서 분리한 뒤 유지보수 과정에서 개발용 호출 코드도 삭제했다. 기존 계정 파일의 키가 있어도 연결 후보로 쓰지 않는다. **이전 키 관리**에서 이 기기의 사본만 선택해 삭제할 수 있다.
- ChatGPT는 [로그인](../src/desktop/chatgpt.ts), [모델 처리](../src/desktop/providers.ts), [허용된 요청 경로](../src/desktop/network.ts)로 분리했다. 거절이나 한도 초과 시 다른 경로로 자동 전환하지 않는다. [오류 처리 지침](https://developers.openai.com/siwc/token-sharing-open-source/errors-and-recovery)
- 두 외부 앱은 [설치 파일 생성기](../src/subscription/integration.ts)와 [로컬 연결](../src/subscription/exchange.ts)을 사용한다. 검토 요청은 5분 이내 한 번의 읽기와 한 번의 유효한 제안에만 쓴다. 앱 종료·취소·계정 변경으로 폐기된다. 코드를 파일명이나 로그에 기록하지 않는다. 로컬 전송은 인증된 암호화를 사용한다. 채팅에 붙여넣은 문장과 외부 서비스의 보관 정책까지 통제할 수는 없다.
- [최근 검증](TEST_REPORT.md)은 임시 프로필에서 주고받은 합성 자료 기준이다. 실제 계정의 승인, 요금과 한도 차감, 공식 앱 안의 확장 설치·채팅 응답, Windows 실행과 Illustrator 실기는 별도 확인이 필요하다.
