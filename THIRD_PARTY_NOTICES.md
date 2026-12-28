# 저작권 및 출처

이 프로젝트 자체 코드에는 아직 배포 라이선스를 지정하지 않았습니다. 아래 표기는 각 외부 구성 요소에 적용됩니다. 자체 코드의 재사용 조건은 저장소 소유자가 결정합니다.

## 소스에 포함된 자료

| 구성 요소 | 출처 및 고지 | 사용 범위 |
| --- | --- | --- |
| Illustrator-MCP 1.2.0 | © 2026 AXCEL BLADE · [MIT 원문](https://github.com/axcel-blade/Illustrator-MCP/blob/651cd055cfd15ae5fd51ff7e9a610b1f375f87e8/LICENSE) | [고정 서브모듈](.gitmodules)의 컴파일러, 브리지와 JSX. [패치](patches)는 빌드용 사본에 적용하며 [생성된 JSX](examples/dental/run-signage.jsx)에도 원본 고지를 포함합니다. |
| Pretendard ExtraBold 1.3.9 | © 2021 Kil Hyung-jin · [SIL OFL 1.1](assets/fonts/OFL.txt) | [원본 OTF](assets/fonts/Pretendard-ExtraBold.otf)를 로컬 미리보기와 연습 패키지에 사용합니다. |
| 나눔고딕 | [네이버 나눔글꼴](https://hangeul.naver.com/font) · [SIL OFL 1.1](https://raw.githubusercontent.com/google/fonts/main/ofl/nanumgothic/OFL.txt) | 설치·편집 안내 PDF에 사용한 글꼴의 일부가 내장되어 있습니다. |

이전 데스크톱 앱의 [ChatGPT 로그인 심볼](desktop/chatgpt-logo-white.svg)은 [OpenAI가 제공한 이미지](https://developers.openai.com/assets/siwc/sign-in-buttons/chatgpt-logo-white.svg)입니다. [로그인 버튼](desktop/accounts.js)에 쓰며 채팅판에는 포함하지 않습니다.

## 배포판과 문서

- 실행 의존성의 버전은 [package.json](package.json)과 [잠금 파일](pnpm-lock.yaml)에서 확인할 수 있습니다. [패키지 빌더](scripts/release.mjs)는 실제로 포함된 모듈과 라이선스 파일을 목록으로 만듭니다. 채팅 배포본의 `engine/Third-Party.txt`, `LICENSE.node.txt`와 각 모듈의 고지를 함께 보관하세요.
- Adobe Illustrator는 별도로 설치해야 합니다. Signage MCP는 독립적으로 개발한 프로젝트입니다. Adobe, OpenAI, Anthropic, Google의 공식 제품으로 배포하지 않습니다.
- [편집 전후 PNG](docs/evidence/chat/checks.json)는 합성 예제를 로컬에서 렌더링한 결과입니다. [규칙 검토 도표](docs/assets/skill-check.svg)는 [합성 시험 기록](docs/TEST_REPORT.md)을 요약합니다.

## 학습판 0.7.0의 도면 읽기

- PDF 호환 AI와 PDF를 읽을 때 [PDF.js](https://github.com/mozilla/pdf.js)와 [Canvas](https://github.com/Brooooooklyn/canvas)를 사용합니다. `engine/node_modules/pdfjs-dist`와 `engine/node_modules/@napi-rs/canvas`의 고지, 기본 글꼴과 CMap 고지를 동봉합니다.
- [도면 검토표 예시](docs/evidence/chat/artwork-output.png)는 [합성 도형과 한글 테스트 문구](scripts/artwork-fixtures.mjs)를 그린 검토표의 일부입니다.

## 학습판 0.6.0부터 사용하는 이미지 모델

- [OpenAI CLIP](https://github.com/openai/CLIP/blob/d05afc436d78f1c48dc0dbf8e5980a9d471f35f6/LICENSE)의 [Xenova ONNX 변환본](https://huggingface.co/Xenova/clip-vit-base-patch32/tree/6b7c523703ae26e39be4b03774966f8571c7f523)을 사용합니다. 텍스트 인코더는 빌드 시 정해 둔 문장을 처리할 때만 사용합니다. 배포본에는 이미지 인코더와 문장 벡터, `engine/vision/clip-LICENSE`를 포함합니다.
- ONNX Runtime Web 1.31.1의 실행 모듈과 함께 Microsoft의 [라이선스](https://github.com/microsoft/onnxruntime/blob/v1.31.1/LICENSE)와 [제3자 고지](https://github.com/microsoft/onnxruntime/blob/v1.31.1/ThirdPartyNotices.txt)를 `engine/vision/ort-LICENSE`와 `ort-ThirdPartyNotices.txt`로 제공합니다. [개발용 준비 절차](scripts/prepare-vision.mjs)와 [파일별 해시](src/learning/vision.ts)를 확인할 수 있습니다. 모델 파일은 Git에 포함하지 않습니다.

## README 표지

[주간](docs/assets/signage-mcp.webp)과 [야간](docs/assets/signage-mcp-dark.webp) 표지는 같은 돌출 간판을 서로 다른 조명으로 표현한 AI 생성 이미지입니다. [Order의 Standards](https://order.design/project/standards)에서 타이포그래피를, [studio fnt의 Space K](https://studiofnt.com/Space-K)에서 건축 형태를 그래픽으로 옮기는 방식을 참고했습니다. 화면 구성과 재료 표현은 [Pentagram의 MoMA](https://www.pentagram.com/work/moma/story)와 [DNCO의 Building 12](https://dnco.com/work/building-12-wayfinding)를 참고했습니다. 각 스튜디오의 원본 이미지와 로고는 사용하지 않았습니다.
