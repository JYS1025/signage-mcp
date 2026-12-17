import axe from "axe-core";
// Drives real Electron windows with a fresh user-data directory. All external AI calls,
// system dialogs and the keychain are replaced in this test process only.
import { SignJWT, exportJWK, generateKeyPair } from "jose";
import { electronTest } from "./qa.mjs";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { unzipSync } from "fflate";
import { PDFDocument, rgb } from "pdf-lib";
import { parseKorean, example } from "../dist/src/brief.js";
import { initialPlan, reviseName } from "../dist/src/design.js";
import { renderLocal } from "../dist/src/render.js";
import { hash, verify } from "../dist/src/checkpoint.js";

const { root: scratch, profile, shots, packed, launch, report: saveReport } = electronTest("ui");
const source = join(scratch, "예제 테스트");
mkdirSync(source, { mode: 0o700 });
const sample = parseKorean(example);
for (const [n, prefix] of [
  "우리들",
  "이든샘",
  "한마음",
  "늘푸른",
  "맑은빛",
  "새아침",
  "연두빛",
  "보라빛",
].entries()) {
  const b = { ...sample, businessName: prefix + "바른치과", productionWidthMm: 3900 + n * 30 };
  const art = renderLocal(reviseName(initialPlan(b), b, 0.92, 22 + n).plan, [1200]);
  writeFileSync(join(source, "합성-치과-" + (n + 1) + ".png"), art.images.get(1200));
}
const pdf = await PDFDocument.create();
for (const name of ["Academy", "Hospital"]) {
  const p = pdf.addPage([1000, 230]);
  p.drawText(name, { x: 118, y: 62, size: 114, color: rgb(0.1, 0.2, 0.4) });
}
writeFileSync(join(source, "교육+의료.pdf"), await pdf.save());
const hashes = () => readdirSync(source).map((f) => hash(readFileSync(join(source, f))));
const originals = hashes();
const errors = [],
  checks = [];
const passed = (label) => {
  checks.push(label);
  console.log("✓ " + label);
};
const clients = async () => {
  const { app, page } = await launch(errors);
  await app.evaluate(
    ({ shell, dialog, safeStorage }, f) => {
      const hub = (globalThis.testDesk = { events: [], source: f.source, folder: f.scratch, login: false });
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [hub.source] });
      dialog.showSaveDialog = async (_win, args) => ({
        canceled: false,
        filePath: hub.folder + "/test." + args.filters[0].extensions[0],
      });
      shell.openPath = async () => {
        throw Error("Unexpected folder request");
      };
      shell.openExternal = async (url) => {
        const u = new URL(url);
        if (u.origin !== "https://auth.openai.com" || !u.searchParams.has("state")) throw Error();
        hub.login = true;
        hub.localAuth = url;
      };
      safeStorage.isEncryptionAvailable = () => true;
      safeStorage.encryptString = (s) => Buffer.from(s).reverse();
      safeStorage.decryptString = (b) => Buffer.from(b).reverse().toString();
      globalThis.fetch = async (url, init) => {
        const endpoint = new URL(url);
        const service = endpoint.hostname;
        if (endpoint.origin === "https://auth.openai.com") {
          const issuer = endpoint.origin;
          const allowed = {
            "/.well-known/openid-configuration": {
              issuer,
              authorization_endpoint: issuer + "/api/accounts/authorize",
              token_endpoint: issuer + "/api/accounts/oauth/token",
              jwks_uri: issuer + "/.well-known/jwks.json",
              revocation_endpoint: issuer + "/api/accounts/oauth/revoke",
            },
            "/.well-known/jwks.json": { keys: [hub.publicKey] },
            "/api/accounts/oauth/token": hub.fakeToken,
            "/api/accounts/oauth/revoke": { revoked: true },
          };
          if (allowed[endpoint.pathname]) return Response.json(allowed[endpoint.pathname]);
          throw Error("unexpected auth call");
        }
        if (
          endpoint.origin !== "https://api.openai.com" ||
          init.headers.Authorization !== "Bearer ui-test-token-only"
        )
          throw Error("unexpected service or key");

        const method = init.method ?? "GET",
          body = init.body ?? "";
        const record = {
          service,
          method,
          hasPhone: body.includes("02-0000-0000"),
          hasName: body.includes("바른수학학원"),
          image: body.includes("base64"),
          plan: body.includes("집계"),
          label: body.includes("눈에 보이는"),
          selection: body.includes("선택 항목을 수정할 계획"),
          visual: body.includes("시각 검토만 한다"),
          leaked: /서울바른치과|02-0000-0000|local:business-name|연습용 치과 간판|심볼 레이어/.test(body),
        };
        hub.events.push(record);
        if (method === "GET" && endpoint.pathname === "/v1/models")
          return Response.json({
            models: [
              { slug: "chatgpt-local", display_name: "연습 계정 · 모의 모델", visibility: "list" },
              { slug: "hidden", visibility: "hide" },
            ],
          });
        if (endpoint.pathname !== "/v1/responses" || !JSON.parse(body).stream || JSON.parse(body).store !== false)
          throw Error();
        if (hub.limit)
          return Response.json({ error: { code: "subscription_sharing_usage_limit_exceeded" } }, { status: 429 });
        const reply = record.visual
          ? {
              choice: "unclear",
              findings: [
                {
                  topic: "legibility",
                  note: "모의 검토 예시입니다. 축소된 간판에서 상호와 전화번호 사이를 다시 확인해 주세요.",
                },
              ],
            }
          : record.selection
            ? { edits: [{ key: "B", scale: 105 }] }
            : record.label
              ? {
                  category: "dental_clinic",
                  logo: "left",
                  kind: "wall",
                  mood: "clean",
                  title: [0.26, 0.25, 0.65, 0.5],
                  nameLength: 7,
                  tags: [],
                }
              : record.plan
                ? { summary: "상호 비율과 색상 검토", tests: ["height", "palette"] }
                : { summary: "로고를 줄이고 자간을 조절했습니다.", changes: { logoPercent: 90, tracking: 32 } };
        const stream = [
          { type: "response.output_text.delta", delta: JSON.stringify(reply) },
          { type: "response.completed", response: { status: "completed" } },
        ]
          .map((v) => "data: " + JSON.stringify(v) + "\n\n")
          .join("");
        return new Response(stream, { headers: { "content-type": "text/event-stream" } });
      };
    },
    { source, scratch }
  );
  return { app, page };
};
let { app, page } = await clients();
const press = async (n) => page.getByRole("button", { name: n, exact: true }).last().click();
const click = (s) => page.locator(s).first().click();
const see = async (content) => page.getByText(content, { exact: false }).first().waitFor();
const accountScreens = [];
const shot = async (name) => {
  await page.waitForTimeout(140);
  await page.screenshot({ path: join(shots, name + ".png"), scale: "css" });
  if (/^(?:53|54|63|66|67|68)-/.test(name)) {
    if (!accountScreens.length) await page.evaluate(axe.source);
    const results = await page.evaluate(async () => {
      const issues = await window.axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      });
      return [...issues.violations, ...issues.incomplete].map((x) => [
        x.id,
        x.nodes[0]?.target,
        x.nodes[0]?.failureSummary,
      ]);
    });
    assert.deepEqual(results, [], name);
    accountScreens.push(name);
  }
};
const key = (k) => page.keyboard.press(k);
const events = () => app.evaluate(() => globalThis.testDesk.events);
const sized = async (w, h) =>
  app.evaluate(
    ({ BrowserWindow }, [width, height]) => BrowserWindow.getAllWindows()[0].setContentSize(width, height),
    [w, h]
  );
const waitDone = async () => page.locator("dialog.waiting").waitFor({ state: "detached" });
const chooseTab = (tab) => click("[data-tab=" + tab + "]");
const waitDoc = async () => {
  await waitDone();
  await see("저장됨");
};
try {
  await page.locator("#companion").waitFor();
  await shot("14-panel");
  await click("#float");
  assert(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isAlwaysOnTop()));
  await click("#float");
  await click("#panel-account");
  await see("Sign in with ChatGPT");
  await shot("15-panel-login");
  await key("Escape");
  await click("#practice");
  await page.locator("#sampleRequest").waitFor();
  await click("#sampleRequest");
  await shot("16-selection");
  await click("#localRequest");
  await see("변경할 항목");
  await see("크기 105%");
  await see("오른쪽 3 mm");
  assert.equal(await page.locator(".change-line").count(), 3);
  await shot("17-proposal");
  await click("#panelApply");
  await see("연습을 마쳤습니다");
  assert.equal(await page.locator(".panel-art img").count(), 2);
  const previews = await page.locator(".panel-art img").evaluateAll((list) => list.map((i) => i.src));
  assert.notEqual(previews[0], previews[1]);
  await shot("18-practiced");
  await click("#moreEdits");
  await page.locator(".obj").nth(1).click();
  await page.locator("input[name=scale]").fill("108");
  await shot("19-numeric");
  await page.getByRole("dialog").getByRole("button", { name: "변경안 보기" }).click();
  await see("크기 108%");
  await press("수정하기");
  await page.locator("#directive").fill("상호명을 삭제하고 저장");
  await click("#localRequest");
  await see("요청을 정확히 해석하지");
  await key("Escape");
  await press("처음으로");
  assert.equal((await events()).length, 0);
  assert(!existsSync(join(profile, "Illustrator")));
  await click("#panel-design");
  await sized(1350, 886);
  passed("Illustrator 도우미 창 고정, 비공개 MCP 연습, 세 항목 제안과 수치 조절, 미지원 요청 거부");
  assert(await page.locator("#sign").evaluate((i) => i.naturalWidth === 1200));
  assert.equal(
    await page.evaluate(() => typeof window.require + ":" + typeof window.process),
    "undefined:undefined"
  );
  await shot("01-editor");
  await sized(1050, 708);
  await shot("02-small");
  assert(
    await page.evaluate(
      () =>
        document.getElementById("fine").getBoundingClientRect().bottom <=
        document.querySelector(".aside-actions").getBoundingClientRect().top + 5
    )
  );
  await sized(1350, 886);
  passed("앱 시작, 작은 창과 큰 창, 로컬 시안 및 렌더러 격리");
  await click("#account");
  await shot("03-login");
  await press("Sign in with ChatGPT");
  await see("기본 브라우저에서");
  assert(await app.evaluate(() => globalThis.testDesk.login));
  await press("취소");
  await see("로그인을 취소");
  await key("Escape");
  await click("#sectors label:nth-child(2)");
  await page.locator("#phone").fill("0200000000");
  await key("Tab");
  assert.equal(await page.locator("#phone").inputValue(), "02-0000-0000");
  await click("#generate");
  await waitDoc();
  await click("[data-version=compare]");
  await shot("04-compare");
  assert.equal(await page.locator(".duo img").count(), 2);
  const coords = await page
    .locator(".duo img")
    .evaluateAll((imgs) => imgs.map((img) => img.getBoundingClientRect().x));
  assert.equal(coords[0], coords[1]);
  await click("[data-version=v002]");
  await click("#far");
  await click("#far");
  await click("#save");
  await see("픽셀 PNG를 저장");
  const file = join(scratch, "test.png"),
    zip = join(scratch, "test.zip");
  const before = hash(readFileSync(file));
  assert.equal(PNG.sync.read(readFileSync(file)).width, 2400);
  await click("#save");
  await see("같은 이름의 파일");
  await key("Escape");
  assert.equal(hash(readFileSync(file)), before);
  await click("#illustrator");
  await press("새 문서로 보내기");
  await see("새 도면 확인");
  await shot("20-handoff");
  await press("시안으로 돌아가기");
  await click("#illustrator");
  await press("시험용 ZIP 저장");
  await see("ZIP을 저장");
  const archive = unzipSync(readFileSync(zip));
  assert(archive["signage-trial/run-signage.jsx"]);
  assert(archive["signage-trial/review.html"]);
  assert(!Object.keys(archive).some((f) => /\.ai$|accounts|\.sqlite/.test(f)));
  const work = join(
    profile,
    "Projects",
    readdirSync(join(profile, "Projects")).find((n) => n.startsWith("mock-"))
  );
  assert.equal(verify(join(work, "v001")).sha256, verify(join(work, "v002")).parentSha256);
  assert.equal((await events()).length, 0);
  passed("로그인 취소, 학원·연락처 생성, 두 버전, PNG·ZIP 내보내기, 덮어쓰기 차단");
  await click("#account");
  assert.equal(await page.locator("input[type=password]").count(), 0);
  assert.equal(await page.locator(".provider-tab").count(), 3);
  assert.equal(await page.getByRole("button", { name: "OpenAI API" }).count(), 0);
  await app.evaluate(() => {
    globalThis.testDesk.localAuth = null;
  });
  await press("Sign in with ChatGPT");
  await see("기본 브라우저에서");
  const auth = new URL(await app.evaluate(() => globalThis.testDesk.localAuth));
  assert.equal(auth.searchParams.get("client_id"), "dynamic_agent_client");
  assert(auth.searchParams.get("scope").includes("chatgpt.tokens.use.direct"));
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const authorize = async (auth, grant) => {
    const identity = await new SignJWT({ email: "test@example.invalid", nonce: auth.searchParams.get("nonce") })
      .setProtectedHeader({ alg: "RS256", kid: "test" })
      .setAudience("oaiapp_test")
      .setIssuer("https://auth.openai.com")
      .setIssuedAt()
      .setSubject("ui-proof")
      .setExpirationTime("10m")
      .sign(privateKey);
    await app.evaluate((_, data) => Object.assign(globalThis.testDesk, data) && true, {
      publicKey: { ...(await exportJWK(publicKey)), kid: "test", alg: "RS256", use: "sig" },
      fakeToken: {
        access_token: "ui-test-token-only",
        refresh_token: "ui-test-refresh-only",
        token_type: "Bearer",
        id_token: identity,
        scope: grant ? auth.searchParams.get("scope") : "openid profile email offline_access",
        expires_in: 3600,
      },
    });
    const loopback = new URL(auth.searchParams.get("redirect_uri"));
    assert.equal(loopback.hostname, "127.0.0.1");
    assert.equal(loopback.protocol, "http:");
    loopback.search = new URLSearchParams({
      code: "only-synthetic",
      ...(!grant ? { client_id: "oaiapp_test" } : {}),
      state: auth.searchParams.get("state"),
    });
    const received = await fetch(loopback, { redirect: "error" });
    assert.equal(received.status, 200);
    await received.text();
  };
  await authorize(auth, false);
  await see("사용 동의 필요");
  await shot("63-plan-permission");
  assert.equal((await events()).length, 0);
  const blocked = await page.evaluate(async () => (await window.atelier.models()).ok);
  assert.equal(blocked, false);
  assert.equal((await events()).length, 0);
  await press("플랜 사용 허용");
  await see("기본 브라우저에서");
  const consent = new URL(await app.evaluate(() => globalThis.testDesk.localAuth));
  assert.equal(consent.searchParams.get("client_id"), "oaiapp_test");
  assert.equal(consent.searchParams.get("prompt"), "consent");
  assert.equal(consent.searchParams.get("ext_agent_host_id"), auth.searchParams.get("ext_agent_host_id"));
  assert.notEqual(auth.searchParams.get("state"), consent.searchParams.get("state"));
  await authorize(consent, true);
  await see("ChatGPT 플랜을 연결했어요");
  await shot("53-plan-welcome");
  await press("확인");
  await page.locator(".account-sheet").waitFor({ state: "detached" });
  await see("ChatGPT 플랜 사용 중");
  await click("#account");
  await page.locator("dialog .profile").waitFor();
  await shot("66-account-active");
  assert.equal(await page.getByRole("button", { name: "Sign in with ChatGPT" }).count(), 0);
  await click("dialog .extra-account summary");
  assert.equal(await page.getByRole("button", { name: "Sign in with ChatGPT" }).count(), 1);
  await press("Claude");
  await press("Claude 선택");
  await see("Claude · 직접 전달");
  await click("#account");
  await press("ChatGPT");
  await shot("67-back-chatgpt");
  await press("ChatGPT 선택");
  await see("ChatGPT 플랜 사용 중");
  assert.equal(await app.evaluate(() => globalThis.testDesk.localAuth), consent.href);
  assert.equal((await events()).length, 0);
  assert(!readFileSync(join(profile, "Private/accounts.v1")).includes("ui-test-token-only"));
  assert(!(await page.content().then((html) => html.includes("ui-test-token-only"))));
  await page.locator("#prompt").fill("로고를 줄이고 간격도 조절해 줘");
  await click("#ask");
  await see("전송할 전체 문장");
  await shot("05-consent");
  assert.equal((await events()).length, 1);
  await press("취소");
  await page.waitForTimeout(100);
  assert.equal((await events()).length, 1);
  await click("#ask");
  await press("ChatGPT에 보내기");
  await see("AI 제안 검토");
  assert.equal(await page.locator("#logoPercent").inputValue(), "100");
  await press("입력에 반영");
  await page.waitForTimeout(300);
  assert.equal(await page.locator("#logoPercent").inputValue(), "90");
  const sent = (await events()).at(-1);
  assert.equal(sent.method, "POST");
  assert(!sent.image && !sent.hasName && !sent.hasPhone);
  await click("#generate");
  await waitDoc();
  await click("#checks");
  await see("ChatGPT · chatgpt-local에서 반영한 항목");
  await press("이전 작업과 비교");
  await see("달라진 항목");
  await shot("12-history");
  await press("현재 작업 유지");
  const frozen = (await events()).length;
  await press("AI로 비교");
  await see("위쪽 원안과 아래쪽 수정안");
  await shot("49-visual-consent");
  await press("취소");
  assert.equal((await events()).length, frozen);
  await press("AI로 비교");
  await press("ChatGPT에 보내기");
  await see("모의 검토 예시입니다.");
  await shot("50-visual-comment");
  const seen = (await events()).at(-1);
  assert(seen.visual && seen.image && !seen.hasName && !seen.hasPhone);
  await press("완료");
  await key("Escape");
  await page.locator("#attach").check();
  await click("#ask");
  await see("이미지에 보이는");
  await press("ChatGPT에 보내기");
  await see("AI 제안 검토");
  await key("Escape");
  assert((await events()).at(-1).image);
  await app.evaluate(() => {
    globalThis.testDesk.limit = true;
  });
  const usageStart = (await events()).length;
  await click("#ask");
  await press("ChatGPT에 보내기");
  await see("사용 한도에 도달했어요");
  assert(await page.locator("dialog").getByRole("button", { name: "사용량 관리" }).isVisible());
  await shot("54-usage-limit");
  await key("Escape");
  assert.equal((await events()).length, usageStart + 1);
  await app.evaluate(() => {
    globalThis.testDesk.limit = false;
  });
  passed("ChatGPT 플랜 재동의·콜백과 계정 전환, 모델 선택, 전송 취소·이미지 첨부와 한도 초과 시 추가 요청 차단");
  await chooseTab("library");
  await press("연습 자료 불러오기");
  await waitDone();
  await page.waitForSelector(".asset");
  await page.waitForTimeout(300);
  await click("#companionReturn");
  await press("새 간판");
  await click("#companionReturn");
  await page.locator("#companion").waitFor();
  if (await page.locator("#practice").isVisible()) await click("#practice");
  else {
    await press("처음으로");
    await click("#practice");
  }
  await press("참고 자료와 스킬");
  await page.locator(".inspire-item").first().waitFor();
  await shot("21-references");
  await page.locator(".inspire-item button:enabled").first().click();
  await see("변경할 항목");
  await press("수정하기");
  await page.locator("#directive").fill("상호명을 조금 키워 줘");
  await click("#aiInterpret");
  await see("선택 항목의 종류");
  await shot("22-selection-ai");
  await press("ChatGPT에 보내기");
  await see("크기 105%");
  assert((await events()).at(-1).selection);
  assert(!(await events()).at(-1).leaked);
  await press("수정하기");
  await press("처음으로");
  await click("#panel-library");
  passed("새 문서 전달 계획, 선택 문자의 참고 사례 검색, 수치 제안과 AI 전송 시 자동 문구 제거");
  await chooseTab("editor");
  await click("#reference");
  await see("현재 시안과 비슷한 자료");
  if (process.platform === "darwin") await see("이미지 특징");
  assert((await page.locator(".asset strong").first().textContent()).includes("학원"));
  await shot("06-library");
  await page.locator(".asset").first().click();
  await see("유사 자료 검색 근거");
  await key("Escape");
  await press("유사도 정렬 해제");
  await page.locator("input[type=search]").fill("학원 수학");
  await see("1건 · 최근");
  assert.equal(await page.locator(".asset").count(), 1);
  await press("초기화");
  await press("폴더 등록");
  await waitDone();
  await see("폴더 분석 결과");
  await see("미리보기 10건");
  await key("Escape");
  assert.deepEqual(hashes(), originals);
  await page.locator(".filters select").nth(1).selectOption("dental_clinic");
  await see("8건 · 최근");
  for (let i = 0; i < 8; i++) {
    await page.locator(".asset").nth(i).click();
    await see("분류와 상호 영역 확인");
    if (i === 0) {
      await press("AI로 분류 제안");
      await see("이미지에 보이는");
      await press("ChatGPT에 보내기");
      await see("AI 제안 · 확인 전");
      const coords = await page.locator(".crop img").boundingBox();
      await page.mouse.move(coords.x + coords.width * 0.25, coords.y + coords.height * 0.25);
      await page.mouse.down();
      await page.mouse.move(coords.x + coords.width * 0.91, coords.y + coords.height * 0.75, { steps: 4 });
      await page.mouse.up();
      await see("상호 너비 66");
      assert.equal(await page.evaluate(() => window.getSelection().toString()), "");
      const bounds = page.locator(".title-region");
      const baseline = await bounds.boundingBox();
      await key("ArrowRight");
      assert((await bounds.boundingBox()).x > baseline.x);
      await key("ArrowLeft");
      await key("Shift+ArrowLeft");
      assert((await bounds.boundingBox()).width < baseline.width);
      await key("Shift+ArrowRight");
      await see("상호 너비 66");
      await shot("07-review");
    }
    await page.getByLabel("이 자료의 상호 영역", { exact: false }).check();
    await press("분류 저장");
    await page.locator("dialog.wide").waitFor({ state: "detached" });
    await see("스킬 사용 동의 " + (i + 1) + "건");
  }
  assert((await events()).at(-1).image && (await events()).at(-1).label);
  passed("폴더·멀티페이지 PDF 등록, 검색, 원본 불변, AI 분류 제안, 상호 드래그 검토와 동의");
  await chooseTab("skills");
  await press("분석할 그룹 찾기");
  await see("치과 · 8건");
  await shot("10-discovery");
  await press("분석 보기");
  await see("상호 너비");
  await page.locator(".scope select").nth(1).selectOption("dental_clinic");
  await press("규칙 찾기");
  await see("치과 · 8건");
  await shot("08-skills");
  await press("상호 너비 사례 보기");
  await see("규칙을 뒷받침하는 사례");
  assert.equal(await page.locator(".evidence-card").count(), 8);
  await shot("11-evidence");
  await key("Escape");
  await press("AI에 검토 요청");
  await see("분석 그룹에서 집계");
  await press("ChatGPT에 보내기");
  await see("AI가 우선 선택한 항목");
  const log = (await events()).at(-1);
  assert(log.plan && !log.image && !log.hasPhone && !log.hasName);
  await page.getByLabel("상호 높이", { exact: true }).check();
  await page.getByLabel("상호 너비", { exact: true }).check();
  await press("선택한 스킬 등록");
  await press("등록");
  await see("근거 8건");
  assert.equal(readdirSync(join(profile, "Library", "DesignSkills")).length, 1);
  await press("시안에 적용");
  await see("현재 업종에 맞는 스킬");
  await key("Escape");
  await chooseTab("editor");
  await click("#sectors label:nth-child(1)");
  await page.locator("#businessName").fill("서울바른치과");
  await page.locator("#phone").fill("");
  await chooseTab("skills");
  await press("시안에 적용");
  await see("디자인 제안");
  await shot("09-apply");
  await press("입력에 반영");
  assert(Number(await page.locator("#namePercent").inputValue()) < 100);
  await chooseTab("editor");
  await click("#generate");
  await waitDoc();
  await click("#checks");
  await page
    .getByRole("dialog")
    .getByText(/디자인 스킬 [0-9a-f]+에서 반영한 항목/)
    .waitFor();
  await key("Escape");
  await chooseTab("history");
  await page.waitForSelector(".record");
  assert.equal(await page.locator(".record").count(), 3);
  await page.locator(".record").last().click();
  assert.equal(await page.locator("#businessName").inputValue(), "바른수학학원");
  passed("집계 검토, 선택 승인과 파일 저장, 다른 업종 적용 거부, 적용 전 비교와 작업 복원");
  await click("#account");
  await press("로그아웃");
  await press("로그아웃");
  await waitDone();
  await see("로그아웃됨");
  await shot("68-signed-out");
  assert(await page.getByRole("button", { name: "다시 로그인", exact: true }).isVisible());
  await key("Escape");
  assert.deepEqual(errors, []);
  const requests = await events();
  await app.close();
  // Two provenance-labelled fixture previews, never a fake .ai file. Simulate a missing native file.
  const stamp = "20261215001429-sample",
    sampleDir = join(profile, "Illustrator", "session-" + stamp);
  mkdirSync(sampleDir, { recursive: true });
  const a = readFileSync("examples/dental/v001/preview-1200.png"),
    b = readFileSync("examples/dental/v002/preview-1200.png");
  writeFileSync(join(sampleDir, "before.png"), a, { flag: "wx" });
  writeFileSync(join(sampleDir, "after.png"), b, { flag: "wx" });
  writeFileSync(
    join(sampleDir, "receipt.json"),
    JSON.stringify({
      operation: "copy",
      approvedForProduction: false,
      version: "합성 기록 시험",
      file: "edit-" + stamp + ".ai",
      created: Date.now(),
      after: hash(b),
      before: hash(a),
      sha256: hash("absent"),
      sourceSha256: hash("absent-base"),
      changes: [{ key: "B", scale: 105 }],
    }),
    { flag: "wx" }
  );
  // The mock cipher is only installed after startup. No real keychain call should touch mock data on restart.
  const account = join(profile, "Private/accounts.v1");
  assert(existsSync(account));
  const { unlinkSync } = await import("node:fs");
  unlinkSync(account);
  ({ app, page } = await clients());
  await click("#panel-design");
  await chooseTab("history");
  await page.waitForSelector(".record");
  assert.equal(await page.locator(".record").count(), 4);
  await click(".snapshot-record");
  await see("파일 확인 필요");
  await see("합성 기록 시험");
  assert.equal(await page.locator("dialog .diff-pair img").count(), 2);
  await shot("51-synthetic-history");
  await press("자료실에 보관");
  await press("취소");
  await press("완료");
  writeFileSync(join(sampleDir, "after.png"), a);
  await click(".snapshot-record");
  await see("Illustrator 기록과 파일이 일치하지");
  await key("Escape");
  assert(!readdirSync(sampleDir).some((x) => /\.ai$/i.test(x)));
  passed("시각 비교 사전 확인, 모의 의견과 비적용, 합성 작업 기록의 AI 부재 및 PNG 교체 감지");
  await chooseTab("skills");
  await see("근거 8건");
  await chooseTab("library");
  await see("내 자료 10건");
  await chooseTab("editor");
  await click("#reference");
  await see("현재 시안과 비슷한 내 자료");
  await see("10건 · 현재 시안과 비슷한 순서");
  const origin = page.locator(".filters select").first();
  assert.equal(await origin.inputValue(), "local");
  await shot("13-personal");
  await origin.selectOption("demo");
  await see("20건 · 현재 시안과 비슷한 순서");
  await origin.selectOption("");
  await see("30건 · 현재 시안과 비슷한 순서");
  await chooseTab("editor");
  await chooseTab("library");
  await see("내 자료 10건");
  assert.deepEqual(hashes(), originals);
  assert.deepEqual(errors, []);
  assert.equal((await events()).length, 0);
  passed("앱 재실행 후 작업·스킬·자료 유지와 무전송 시작, 내 자료 우선 추천과 출처 변경");
  await page.locator(".filters select").first().selectOption("local");
  await page.locator(".filters select").nth(1).selectOption("dental_clinic");
  await see("8건 · 최근");
  await page.locator(".asset").first().click();
  await press("자료실에서 제외");
  await press("취소");
  await press("자료실에서 제외");
  await press("자료실에서 제외");
  await see("내 자료 9건");
  await press("등록 기록");
  await press("기록 지우기");
  await press("기록 지우기");
  await page.getByRole("button", { name: "등록 기록" }).waitFor({ state: "detached" });
  await chooseTab("skills");
  await see("근거가 바뀌었어요");
  assert.equal(await page.getByRole("button", { name: "시안에 적용" }).count(), 0);
  assert.deepEqual(hashes(), originals);
  assert.deepEqual(errors, []);
  assert.equal((await events()).length, 0);
  passed("자료 제외 취소와 확정, 등록 이력 제거, 원본 보존과 기존 스킬 적용 차단");
  assert.equal(accountScreens.length, 6);
  const report = {
    mode: packed ? "packaged" : "development",
    checks,
    renderErrors: errors,
    contacts: requests.length,
    network: "local-loopback-and-injected-fixtures-only",
    openAiPlanFlows: true,
    accountScreens,
    switchingWithoutLogin: true,
    realModelRequests: 0,
    developerApiKeys: 0,
    realClipboard: false,
    realAccounts: false,
    illustrator: false,
    sourceUnchanged: true,
  };
  saveReport("qa-report.json", report);
} catch (e) {
  if (!page.isClosed()) {
    await shot("failure");
    console.log("dialogs", await page.locator("dialog").allInnerTexts(), errors);
  }
  throw e;
} finally {
  await app.close();
}
