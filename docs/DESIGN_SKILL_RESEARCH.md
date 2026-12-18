# 간판 디자인 스킬 추출의 근거와 검증

2026-12-18 · 비교 기준 [e21f7f6](https://github.com/JYS1025/signage-mcp/tree/e21f7f6fff434fbc21c3400cb843568cfd5d3687) · [구현 경로](REFERENCE_PIPELINE.md) · [실행 기록](TEST_REPORT.md) · [검토한 파일과 커밋](evidence/skill-research/sources.json)

**어떤 특징이 반복되는지, 다른 배치에서도 반복되는지, 다음 주문에도 쓸 것인지**를 나눠서 판단한다. 앞의 두 질문은 그림을 비교하면 근거를 보여 줄 수 있다. 마지막 결정은 작업자가 한다.

기존 [결정 D14](DECISIONS.md)에는 5건과 허용 폭을 초기 가설로 기록했다. [기존 분석기](https://github.com/JYS1025/signage-mcp/blob/e21f7f6fff434fbc21c3400cb843568cfd5d3687/src/catalog/lab.ts#L108-L164)의 최소 5건, 분석 70%, 검증 66%에 대한 논문 근거나 외부 구현을 확인하지 못했다. [Illustrator-MCP](UPSTREAM_AUDIT.md)는 자동화 기반이다. 아래 자료는 이번에 독립적으로 대조한 선행 연구다.

[이어진 실험](LEARNING.md)에서는 이 분석·검증 분할을 유지하며 시각 단서와 치수를 함께 확인했다. 사람이 고른 규칙과 실제로 고친 경험은 따로 저장한다. 두 시안 사이의 명시적인 선택만 순위 학습에 쓰고, 철회된 사례를 뺐을 때 제안이 어떻게 달라지는지 시험했다.

## 실제로 달라진 점

### 흔한 배치를 업종 특성으로 오해하지 않기

[같은 생성기로 만든 20장](../src/catalog/samples.ts) 중 치과 벽면 간판 5장의 규칙을 다른 업종의 벽면 간판 8장에 그대로 대입했다. 다른 업종에서는 목표값이나 허용 폭을 다시 맞추지 않았다.

| 통과한 후보 | 치과 벽면 | 다른 업종 벽면 | 이 실험에서 가능한 해석 |
|---|---:|---:|---|
| 왼쪽 로고 | 5/5 | 8/8 | 생성기가 모든 업종에 부여한 공통 배치 |
| 상호 너비 64.5% ± 9.5%p | 5/5 | 6/8 | 다른 업종에서도 자주 보이는 크기 |
| 밝은 배경 | 5/5 | 6/8 | 다른 업종과 일부 겹침 |
| 주색이 파랑·남색 | 5/5 | 4/8 | 같은 색상 계열을 공유함 |
| 흰색·남색·청록의 정확한 세 색 조합 | 5/5 | 0/8 | 이 비교 표본에서만 차이가 보임 |

다른 업종은 학원 4장, 병원 2장, 매장 2장이다. 종류를 제한하지 않으면 왼쪽 로고는 치과 8/8, 다른 업종 12/12다. 이 수치는 합성 예제의 구성에 따라 정해진다. 실제 치과나 특정 디자이너의 선호로 일반화할 수 없다.

[채팅 분석](../src/catalog/chat.ts)의 `signage_study`에서 업종을 지정하면 [compareDemo](../src/catalog/lab.ts)가 `comparison`을 추가한다. 지정한 종류·분위기 조건을 유지하고, 동일 파일과 재출력 추정본은 비교 집합 사이에서도 제외한다. `total`은 비교 그림 수, `matched`는 일치 수, `unknown`은 미확인 수다. 실제로 다른 수는 `total − matched − unknown`이다. 통과한 후보나 비교 자료가 없으면 `null`이다. 개인 폴더는 검색하지 않는다.

### 한 업종 안에 두 가지 배치가 섞인 경우

아래는 [시험용 한글 PNG 32장](../scripts/skill-fixtures.mjs) 가운데 프로그램이 고른 대표 두 장이다. 배치와 색을 의도적으로 연동했다. 작업자의 취향이나 고객 사례를 반영한 그림이 아니다.

| 배치 1 · 검토표 22번 | 배치 2 · 검토표 11번 |
|---|---|
| ![어두운 바탕 아래쪽에 흰 상호와 왼쪽 심볼을 놓은 시험 간판](evidence/skill-research/layout-22.png) | ![흰 바탕 위쪽에 남색 상호와 왼쪽 심볼을 놓은 시험 간판](evidence/skill-research/layout-11.png) |
| 분석 12장, 별도 확인 4장 | 분석 12장, 별도 확인 4장 |
| 상호 중심이 아래쪽, 어두운 바탕, 흰 주색 | 상호 중심이 위쪽, 밝은 바탕, 남색 주색 |

전체를 한 번에 분석하면 상호 너비·높이, 바깥 여백, 전경 비율, 로고 위치만 통과했다. 배경 밝기는 두 가지가 섞여 탈락했다. **상호 영역만** 보고 나누자 각 배치에서 배경 밝기, 주색 계열과 세 색 조합이 각각 분석 12/12, 검증 4/4로 재현됐다. 두 배치 모두 로고가 왼쪽이었다. 이때 배치별 밝기는 따로 저장할 수 없고 전체에서 통과한 로고 위치는 사용자가 고를 수 있다.

[배치 분석기](../src/catalog/layout-evidence.ts)는 다음 순서로 [로컬 후보표](../src/catalog/local-study.ts)를 보완한다.

1. 검토번호와 그림 번호로 승인한 자료 중 기존 검증기가 남긴 분석용 그림만 사용한다. 검증용 그림은 처음에 고정한다.
2. 상호 사각형을 간판 너비·높이에 대한 비율로 정규화한다. 두 상자의 겹친 면적을 합친 면적으로 나눈 값을 IoU라 하고 `1 − IoU`를 거리로 쓴다. 거리 합이 가장 작은 실제 그림을 대표로 고른다. 임의로 합성한 평균 그림을 만들지 않는다.
3. 분석용 대표 두 장의 모든 조합을 비교해 각 그림에서 더 가까운 대표까지의 거리 합을 최소화한다. 동점은 파일 해시 순으로 결정한다. 한 번에 최대 40장, 분석용 최대 30장이라 대표 후보 쌍은 최대 435개다.
4. 분석과 검증의 모든 그림이 두 대표 중 정확히 하나와만 IoU 0.5를 넘어야 한다. 각 묶음에 분석 3장과 검증 2장 이상이 필요하다. 현재 25% 분할에서는 전체 13장부터 가능하지만 검증 그림이 양쪽에 균형 있게 들어간다는 보장은 없다. 애매한 그림을 버리거나 검증 결과를 본 뒤 다른 조합을 시도하지 않는다.
5. 두 그룹의 로고 위치·배경 밝기·주색 계열·색 조합을 같은 기준으로 각각 검사한다. 양쪽에서 모두 통과한 항목만 공통점과 차이로 표시한다. 색과 로고는 묶음을 만드는 입력에서 제외했다. 픽셀로 상호 영역과 로고를 함께 추정해 측정 오차는 연관될 수 있다.

자료가 부족하거나 두 배치가 분명하지 않으면 대표 그림 한 장의 번호와 비교를 보류한 이유를 보여 준다. 분석에서 값이 다른 사례와 측정하지 못한 사례도 번호로 구분한다. 이 정보는 `후보.txt` 안에만 남는다. 채팅에 로컬 그림이나 분석값을 돌려주지 않는다. 기존에 내려받은 ZIP에는 위 변경이 들어 있지 않다.

### 축소한 그림에서 보조색을 잘못 읽던 원인

[기존 픽셀 분석](https://github.com/JYS1025/signage-mcp/blob/e21f7f6fff434fbc21c3400cb843568cfd5d3687/src/catalog/features.ts#L237-L252)은 배경과 주색에서 충분히 떨어진 색 중 픽셀 수가 많은 것을 먼저 골랐다. 400px 시험 그림 22번에서 경계의 중간색 한 구간은 404픽셀, 실제 청록색 구간은 272픽셀이었다. 상하좌우가 같은 구간인 중심 픽셀만 세면 각각 0개와 160개였다.

[수정한 분석기](../src/catalog/features.ts)는 기존 4비트 채널별 색 구간과 면적·거리·대비 조건을 유지하고 상하좌우가 같은 색 구간인 픽셀 수로 보조색을 고른다. 값도 해당 안쪽 픽셀의 평균으로 구한다. 안쪽이 없는 경우 미확인으로 남긴다. 중간색이 생기는 원리는 [W3C의 알파 합성](https://www.w3.org/TR/compositing-1/#simplealphacompositing), 안쪽을 남기는 연산은 [십자 모양 이웃을 쓰는 침식](https://scikit-image.org/docs/stable/api/skimage.morphology.html#skimage.morphology.erosion)을 참고했다. 이 자료들이 간판 색 추출의 정확도를 보증하지는 않는다.

| 합성 입력과 정답 | 기존 | 수정 후 |
|---|---:|---:|
| 두 배치 400px, 보조색이 설계 RGB와 정확히 일치 | 3/32 | 32/32 |
| 보조색이 없는 두 색 시안, 미확인으로 처리 | 5/12 | 12/12 |
| 회색 면이 있는 시안, `#777777` 확인 | 12/12 | 12/12 |
| 붉은 면이 있는 시안, `#DC614A` 확인 | 12/12 | 12/12 |

아래 세 행은 치과·학원·병원·매장의 서로 다른 합성 도안 4종을 400·1200·2400px로 각각 그린 결과다. 2400px 입력은 검토 과정에서 1200px로 축소했다. 36개 파일에 같은 도안의 해상도 변형이 들어 있다. 1픽셀짜리 실제 장식선도 보류할 수 있고 사진, 그림자, 그라데이션, 투명 소재와 별색은 아직 검증하지 않았다. 새 미리보기에서 얻는 RGB 추정치이며 기존 DB 값을 다시 쓰지 않는다.

## 몇 장이면 충분한가

[감도 시험](../tests/layout-evidence.test.ts)에서 다른 속성과 파일 순서를 고정하고 로고가 왼쪽 또는 오른쪽에 놓이는 모든 배열을 실제 `study`에 넣었다. 각 위치가 독립적이고 확률이 절반인 가상의 조건이다. 분석용에서 최빈값을 정하고 기존 70%·66% 및 최소 일치 수를 그대로 썼다.

| 자료 수 | 필요한 최소 일치 수, 분석과 검증 | 통과한 배열 / 전체 배열 | 우연히 통과한 비율 |
|---:|---|---:|---:|
| 5 | 3/3, 2/2 | 2 / 32 | 6.25% |
| 6 | 3/4, 2/2 | 10 / 64 | 15.63% |
| 8 | 5/6, 2/2 | 14 / 256 | 5.47% |
| 10 | 5/7, 2/3 | 232 / 1,024 | 22.66% |

**5건은 검토를 시작할 하한이다.** 예를 들어 8장에서는 검증 두 장이 모두 맞아야 하고 10장에서는 세 장 중 두 장이면 된다. 숫자를 더 모아도 이 기준의 엄격함이 일정하게 증가하지 않는다. 표의 비율은 특정 이진 속성의 가정 아래 계산했다. 실제 현장 오판율, 미적 품질 점수, 여러 후보를 동시에 검토할 때의 확률로 읽을 수 없다. 기준을 임의로 조절해 기존 기록의 판정을 바꾸지 않았다.

같은 주문의 여러 버전을 다른 사례로 세면 과신이 더 커진다. 현재는 파일 해시와 유사 재출력만 걸러낸다. **같은 주문이나 공통 템플릿에서 나온 변형은 사람이 우선 한 장만 골라야 한다.** 향후 검증에는 [LICA의 템플릿과 레이아웃 구분](https://github.com/lica-world/lica-dataset/blob/b24628f8aee9023d21505031b3dd4fd452a36bdc/README.md#L48-L64)과 [그룹을 겹치지 않게 분리하는 원칙](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.GroupKFold.html)을 적용할 수 있다. 현재 파일 해시 분할을 주문 단위 분할과 동일시하지 않는다.

## 어떤 연구를 어떻게 반영했나

### 가장 가까운 연구

[Adobe Research의 PRISM](https://research.adobe.com/publication/prism-learning-design-knowledge-from-data-for-stylistic-design-improvement/)은 같은 스타일에서도 서로 다른 구성을 찾아 별도의 지식으로 요약한 뒤 디자인 수정에 활용한다. [논문 3절과 4.5절](https://arxiv.org/html/2601.11747v1)을 기준으로 대조했다. 이번 검색에서 저자들이 배포한 공식 구현 저장소는 확인하지 못했다.

| 단계 | PRISM | 이 프로젝트 |
|---|---|---|
| 무엇을 비교하나 | 같은 스타일 태그 안의 그래픽 디자인. Crello 자료로 평가 | 사용자가 업종과 간판 종류를 지정한 한 묶음의 승인된 PNG. 실험 입력은 합성 |
| 유사도를 어떻게 구하나 | 이미지 패치의 의미와 위치 관계를 그래프로 표현하고 최적 수송으로 비교 | 검토한 상호 사각형의 위치와 크기만 비교. 장식, 서체, 입체감을 구별하지 못함 |
| 대표를 어떻게 고르나 | K-medoids로 2~5개 군집을 시험하고 실루엣 점수로 선택 | 분석 자료에서 대표 1개와 후보 쌍을 전수 비교. 겹침과 사례 수가 충분할 때만 두 배치를 제시 |
| 지식을 어떻게 만드나 | 대표에 가까운 사례와 같은 스타일 내 다른 군집을 VLM에 함께 제시해 필수·선택·금지 지침 생성 | 양쪽 모두에서 확인한 관찰값을 비교. 한쪽에서 보이지 않았다는 이유로 금지 규칙을 만들지 않음 |
| 언제 적용하나 | 요약을 검색해 디자인 수정 계획에 사용 | 로컬 검토표에서 확인. 사용자가 전체 후보 중 고른 항목만 저장. 채팅의 새 도면에 자동 반영하지 않음 |

대표 사례와 비교 사례를 함께 보는 원칙을 채택했다. 간판에 쓰는 IoU 0.5, 두 배치 한도, 후보 통과율은 이 프로젝트의 판단이다. PRISM의 성능 수치나 Crello의 평가 결과를 국내 간판의 정확도로 옮길 근거는 없다.

### 서로 다른 증거가 필요한 질문

| 질문 | 근거와 개발 판단 |
|---|---|
| 자주 보이면 이 집만의 스타일인가 | [Dong과 Li의 Emerging Patterns](https://corescholar.libraries.wright.edu/knoesis/403/)는 집단별 출현 비율의 차이를 본다. 여기서는 같은 기준으로 건수만 비교한다. 통계적 유의성이나 원인을 주장하지 않는다. |
| 정렬과 여백을 학습한 뒤 새 규격에 쓸 수 있나 | [O’Donovan 등의 단일 면 레이아웃 연구](https://www.dgp.toronto.edu/~donovan/layout/)는 예시에서 배치 목적함수의 계수를 추정하고 다른 크기로 옮긴다. 우리에게는 여백과 상호 비율을 실제 다른 규격에 적용해 보는 별도 검증이 필요하다. |
| 왜 상호를 키웠는지도 알 수 있나 | [Son 등의 그래픽 디자인 암묵지 연구](https://arxiv.org/abs/2403.06252)는 전문가 10명의 사례 123건에서 요소·행동·목적을 구분했다. 상호가 컸다는 관찰만으로 도로에서 잘 보이게 하려 했다고 기록하지 않는다. |
| 완성본에서 작업 순서를 복원할 수 있나 | [RESOURCE2SKILL](https://arxiv.org/abs/2606.29538)은 동영상, 코드, 글, 산출물이 제공하는 서로 다른 단서와 출처를 결합한다. PNG의 기하, Illustrator의 객체 속성, 사람이 승인한 수정 이유를 분리해 관리하는 방향이다. |
| 색 개수로 가독성을 정할 수 있나 | [원세화·이윤진의 간판 색 연구](https://www.aodr.org/_PR/view/index.php?aidx=26761&bidx=2282)는 참가자 71명이 30쌍을 비교한 실험이다. 건물 한 동의 간판 6개와 외벽 조건이 대상이며 가독성 경향도 외벽에 따라 달랐다. 개별 간판에 일률적으로 색 수 제한을 걸지 않는다. |
| 바깥 여백이 한글 가독성을 설명하나 | [문자 여백과 옥외광고물 연구](https://www.kci.go.kr/kciportal/ci/sereArticleSearch/ciSereArtiView.kci?sereArticleSearchBean.artiId=ART001896875)는 입체문자 옆면, 외벽과 글자 안쪽 빈 공간, 야간 조명의 영향을 다룬다. 현재 여백은 전경 외곽을 제외한 좌우 폭의 평균이다. 자간·글자 속공간·현장 가독성은 별개다. |

## GitHub 구현 대조

선정 기준은 예시에서 규칙을 얻는 직접성, 객체·색·문자 표현, 반례 처리, 근거 보존, 실행 환경이다. 10개 저장소의 기본 브랜치 HEAD를 조사 시점에 한 번 고정하고, 선택한 파일 48개의 Git blob ID를 해당 커밋의 트리와 대조했다. [검토 목록](evidence/skill-research/sources.json)에 경로별 ID를 남겼다. 아래 코드 링크는 고정 커밋이다. 외부 저장소는 정적 검토했고 코드를 실행하거나 패키지에 넣지 않았다.

| 저장소와 확인한 범위 | 확인한 구현 | 이번 결정 |
|---|---|---|
| Microsoft [LayoutPrompter](https://github.com/microsoft/LayoutGeneration/blob/1498ff300710b4fc204aece537582d37ca447fc7/LayoutPrompter/src/selection.py#L135-L157) · MIT · 보관됨 | 콘텐츠 상자의 이진 마스크 IoU로 예시를 선택한다. [후보 순위](https://github.com/microsoft/LayoutGeneration/blob/1498ff300710b4fc204aece537582d37ca447fc7/LayoutPrompter/src/ranker.py#L24-L48)는 정렬·겹침 등을 별도 측정한다. [NeurIPS 논문](https://proceedings.neurips.cc/paper_files/paper/2023/hash/88a129e44f25a571ae8b838057c46855-Abstract-Conference.html) | 단일 상호 상자는 면적으로 바로 계산한다. 유사한 예시를 찾는 기준을 완성도 점수로 쓰지 않는다. |
| CyberAgent [RALF](https://github.com/CyberAgentAILab/RALF/blob/c51db6032acbd0bd0ce72433becce08317e7874d/image2layout/train/models/retrieval/retriever.py#L195-L215) · Apache-2.0 · 보관됨 | 학습용 검색 캐시에서 첫 이웃을 뺀다. 별도로 [관련성과 다양성을 함께 고려하는 MMR](https://github.com/CyberAgentAILab/RALF/blob/c51db6032acbd0bd0ce72433becce08317e7874d/image2layout/train/models/retrieval/reranker.py#L14-L71)도 있다. [연구](https://arxiv.org/abs/2311.13602) | 비교 집합에서 파일 해시와 유사 재출력까지 검사한다. 20장에는 벡터 서버나 재정렬 모델을 추가하지 않았다. |
| CyberAgent [TDC Typography](https://github.com/CyberAgentAILab/tdc-typography-generation/blob/cccab4abc2041bcfb18f299170736fcebe0464c2/src/typography_generation/config/attribute_config.py#L30-L109) · Apache-2.0 · 보관됨 | [문자 스타일 생성 연구](https://arxiv.org/abs/2309.02099)의 글꼴·크기·색·자간·행간을 개별 속성으로 표현한다. | Illustrator에서 검증한 문자 구간 정보가 생기면 별도 필드로 연동한다. 현재 상호 상자의 높이로 폰트 크기를 확정하지 않는다. |
| [LICA](https://github.com/lica-world/lica-dataset/blob/b24628f8aee9023d21505031b3dd4fd452a36bdc/lica_dataset.py#L56-L105) · [CC BY 4.0 표기](https://github.com/lica-world/lica-dataset/blob/b24628f8aee9023d21505031b3dd4fd452a36bdc/LICENSE) | 공통 템플릿과 개별 레이아웃을 구분하고 업종·가로세로비별로 거른다. [데이터 논문](https://arxiv.org/abs/2603.16098) | 다음 검증의 독립 단위에 주문·템플릿을 추가할 근거다. 외부 도안은 내려받지 않았다. |
| [Poster Style Transfer](https://github.com/jiemianduan/poster-style-transfer/blob/b03e603aa4d511b435ddc35f0db28ee9d1607b3d/SKILL.md#L44-L77) · MIT | [상호 비중·레이아웃·색 등 명세](https://github.com/jiemianduan/poster-style-transfer/blob/b03e603aa4d511b435ddc35f0db28ee9d1607b3d/references/poster-style-spec.md#L11-L65)와 유지·조정·교체할 요소를 나눈다. | 한 장에서 발견한 특징은 관찰로 남긴다. 새 고객의 문구와 로고는 별도로 받아야 한다. |
| LangChain [Design Agent](https://github.com/langchain-ai/design-agent/blob/b9661f5bd5fc688dcd9bed37aca62002877d4e0f/skills/brand-design/references/reference-transformations.md#L140-L176) · Apache-2.0 | 원본과 결과의 대조, 단일 검토에서 배운 선택의 근거 보관을 지시한다. | 대표 그림과 예외를 사용자가 볼 수 있게 했다. 시안 하나의 수정 의견을 모든 주문에 적용하지 않는다. |
| [Open Design](https://github.com/nexu-io/open-design/blob/a23b2a34d55db8ffc1159d877993c630c1f55f5f/skills/brand-extract/SKILL.md#L58-L82) · Apache-2.0 | 페이지의 DOM 및 CSS를 실측하고 브랜드 자료를 정리한다. | 간판에서는 Illustrator 원본 객체가 해당 역할을 맡는다. PNG 측정과 원본 속성의 신뢰 수준을 구분한다. 웹 수집은 도입하지 않았다. |
| Google Labs [DESIGN.md](https://github.com/google-labs-code/design.md/blob/326ec860e51fce0241ce4d750df0fe880a374759/docs/spec.md#L4-L18) · Apache-2.0 | 사람이 읽을 설명과 기계가 처리할 디자인 토큰을 나눈다. [검사 명령](https://github.com/google-labs-code/design.md/blob/326ec860e51fce0241ce4d750df0fe880a374759/packages/cli/src/commands/lint.ts#L16-L49)도 별개다. | 기존 `SKILL.md`와 `rules.json`을 유지해 저장 후 재검증한다. [Agent Skills 명세](https://agentskills.io/specification)의 스킬 파일과 목적이 다르다. |
| ECNU [AutoSkill](https://github.com/ECNU-ICALK/AutoSkill/blob/94c47ca488d4ba4117d20272e66d49b9877e68cf/AutoSkill4Doc/stages/extractor.py#L345-L355) | 지지·충돌·제약·변형 관계와 [적용 조건](https://github.com/ECNU-ICALK/AutoSkill/blob/94c47ca488d4ba4117d20272e66d49b9877e68cf/AutoSkill4Doc/stages/extractor.py#L387-L431)을 구분한다. [논문](https://arxiv.org/abs/2603.01145) | 측정 불가와 실제 반례를 구별했다. 적용 조건의 자동 추론과 병합은 보류한다. |
| [XSkill](https://github.com/XSkill-Agent/XSkill/blob/b65192501767f69fac7acc53321ac16e57fca86a/eval/exskill/skill_builder.py#L29-L87) | 실행 이력에서 개별 스킬을 만들고 병합·[작업별 조정](https://github.com/XSkill-Agent/XSkill/blob/b65192501767f69fac7acc53321ac16e57fca86a/eval/exskill/skill_builder.py#L125-L176)을 분리한다. [논문](https://arxiv.org/abs/2603.12056) | 향후 승인된 수정 전후와 채택·반려 사유가 쌓이면 시도할 수 있다. 파일을 외부 모델에 보내는 경로는 추가하지 않았다. |

[AutoSkill의 README](https://github.com/ECNU-ICALK/AutoSkill/blob/94c47ca488d4ba4117d20272e66d49b9877e68cf/README.md#L11-L13)와 [XSkill의 README](https://github.com/XSkill-Agent/XSkill/blob/b65192501767f69fac7acc53321ac16e57fca86a/README.md#L235-L237)는 MIT를 표기하고 있으나 두 커밋의 루트에서 별도 라이선스 파일을 확인하지 못했다. 표의 라이선스는 확인한 파일의 표시다. 데이터·모델의 이용 조건은 따로 검토해야 한다.

## 다음 검증

1. **다른 주문으로 확인한다.** 동의한 비식별 치과·학원 작업 20~30건부터 시작한다. 주문, 공통 원안, 업종, 종류를 로컬에서 표시한다. 같은 주문의 이전 버전과 크기 변형은 한 묶음에 둔다. 비교군이 없는 항목은 해당 묶음의 반복으로만 설명한다.
2. **실제 선택 이유를 받는다.** 작업자가 먼저 대표 그림의 상호·로고·색을 확인한다. 이어서 다음 주문에서도 유지할 이유와 달라져야 하는 조건을 기록한다. 고객 지정색, 지점 공통안, 현장 규격과 개인 취향을 섞지 않는다.
3. **처음 보는 주문으로 비교한다.** 검증용 주문은 규칙 탐색 전에 정하고 계속 제외한다. 같은 의뢰에 기본 시안, 유사 사례만 참고한 시안, 승인한 규칙까지 적용한 시안을 만든다. 제시 순서를 바꿔 규칙 채택률, 수동 변경 횟수, 필수 문구 오류, 배치 오류와 보류 건수를 각각 기록한다. 설계값·수정 이유·낙선 사례를 확보하기 전에는 후보 통과율을 품질 개선으로 해석하지 않는다.

## 재현 방법

[개발 환경](DEVELOPMENT.md)에서 아래 시험은 새 임시 폴더와 합성 자료만 쓴다. 실제 작업물 폴더와 계정은 필요 없다.

```sh
corepack pnpm run build
node --test dist/tests/layout-evidence.test.js tests/chat.test.mjs tests/local-skills.test.mjs
corepack pnpm run verify:codex
```

- [대조군과 소표본](../tests/layout-evidence.test.ts)에서 1,376개의 좌우 배열, 같은 배치에서 색만 달라진 경우, 검증 자료가 부족한 경우, 중복·결측·출처 분리를 확인한다.
- [합성 MCP](../tests/chat.test.mjs)는 다른 업종 12장과 벽면 8장, 분위기 조건 4장, 근거가 부족한 업종을 검사한다.
- [로컬 검토](../tests/local-skills.test.mjs)는 6장 승인 및 선택 저장, 두 배치 32장과 추가 색 시험 36건을 실행한다. 배치별로만 다른 항목의 저장을 거절하며 대표 그림의 픽셀도 대조한다. 과거 값은 기준 커밋의 `features.ts`와 `review-sheet.ts`를 같은 입력에 적용해 측정했다.
- [새 빌드 확인](DEVELOPMENT.md#채팅용-빌드와-검증)에는 두 ZIP의 경로를 명시한다. 인수 없는 `verify:chat`은 보관 중인 배포본 확인용이다.
