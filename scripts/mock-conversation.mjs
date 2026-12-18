// Test-only loopback fixture for Codex. Respond with a fixed sequence, never an executable command.
// Require a synthetic selection and an explicit second user turn before returning a practice ticket.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
export const questions = [
  "연습 간판에서 상호를 5% 키우고 로고를 10% 줄이고 전화번호는 오른쪽 3mm 옮긴 전후 그림을 보여줘. 적용은 기다려 줘.",
  "이 변경안으로 연습 적용해 줘.",
];
export const prepareQuestion = "내 치과 폴더의 벽면 간판 PNG로 검토표만 만들어 줘. 스킬은 아직 저장하지 마.";
export async function offlineConversation() {
  let scripted, observed;
  let step = 0,
    ticket;
  const path = "/" + randomUUID() + "/v1";
  function response(body) {
    const { tools, input, model } = body;
    assert.equal(model, "offline");
    const namespace = tools.find((t) => t.name === "mcp__signage_illustrator" && t.type === "namespace")?.name;
    assert(namespace, "Codex에 간판 도구가 없습니다.");
    const last = input.at(-1);
    const data = () => JSON.parse(last.output.find((v) => v.text?.startsWith("{")).text);
    const id = ++step;
    const call = (name, args) => ({
      type: "function_call",
      id: "fc_" + id,
      call_id: "call_" + id,
      namespace,
      name,
      arguments: JSON.stringify(args),
      status: "completed",
    });
    const say = (text) => ({
      type: "message",
      id: "msg_" + id,
      role: "assistant",
      status: "completed",
      content: [{ type: "output_text", text }],
    });
    if (id > 11 && scripted) {
      assert(["signage_memory", "signage_plan_new"].includes(scripted.tool));
      if (!scripted.called) {
        assert(JSON.stringify(last).includes(scripted.question));
        scripted.called = true;
        return call(scripted.tool, scripted.args);
      }
      assert(last.output.every((x) => x.type === "input_text"));
      observed = data();
      scripted = undefined;
      return say(observed.message ?? "변경안을 검토해 주세요.");
    }
    switch (id) {
      case 1:
        assert(JSON.stringify(last).includes(questions[0]));
        return call("signage_selection", { practice: true });
      case 2: {
        const s = data();
        assert(s.practice && s.selection);
        return call("signage_plan_edit", {
          selection: s.selection,
          includePreview: true,
          edits: [
            { key: "B", scale: 105 },
            { key: "A", scale: 90 },
            { key: "C", dxMm: 3 },
          ],
        });
      }
      case 3: {
        const plan = data();
        assert(plan.ticket && plan.practice && !plan.needsIllustrator);
        assert.equal(plan.actions.length, 3);
        assert.equal(last.output.filter((v) => v.type === "input_image").length, 2);
        ticket = plan.ticket;
        return say("연습안은 상호 105%, 로고 90%, 전화번호 오른쪽 3mm입니다. 이 안을 연습 적용할까요?");
      }
      case 4:
        assert(ticket && JSON.stringify(last).includes(questions[1]));
        return call("signage_apply", { ticket });
      case 5:
        assert.deepEqual(data(), { operation: "practice", practice: true, illustrator: false, filesCreated: 0 });
        return say("연습 적용을 마쳤습니다.");
      case 6:
        assert(JSON.stringify(last).includes(prepareQuestion));
        return call("signage_local_skills", { action: "prepare", category: "dental_clinic", kind: "wall" });
      case 7:
      case 9:
      case 11: {
        const result = data();
        assert(last.output.every((x) => x.type === "input_text"));
        // The Codex host may add its own duration as a separate text block.
        assert.equal(last.output.filter((x) => x.text.startsWith("{")).length, 1);
        for (const item of last.output.filter((x) => !x.text.startsWith("{")))
          assert.match(item.text, /^Wall time: [\d.]+ seconds\nOutput:$/);
        const expected = {
          7: ["stage", "folder", "message"],
          9: ["stage", "published", "message"],
          11: ["stage", "applied", "installed", "productionApproved", "message"],
        };
        assert.deepEqual(Object.keys(result).sort(), expected[id].sort());
        assert.doesNotMatch(
          JSON.stringify(result),
          /검증용-|연습치과|data:image|\.sqlite|\d+%|(?:검토|저장)번호 \d+/i
        );
        assert.equal(result.stage, { 7: "review", 9: "candidate", 11: "saved" }[id]);
        return say(result.message);
      }
      case 8:
      case 10: {
        const inputText = JSON.stringify(last);
        const code = Number((id === 8 ? /검토번호 (\d{6})/ : /저장번호 (\d{6})/).exec(inputText)?.[1]);
        assert(Number.isInteger(code));
        if (id === 8) {
          assert(inputText.includes("1, 2, 3, 4, 5, 6번"));
          return call("signage_local_skills", { action: "study", code, approved: [1, 2, 3, 4, 5, 6] });
        }
        assert(inputText.includes("상호 너비와 배경 밝기"));
        return call("signage_local_skills", {
          action: "save",
          code,
          keys: ["width", "tone"],
          ...(inputText.includes("정보 위계만") ? { visual: ["emphasis"] } : {}),
        });
      }
      default:
        throw Error("예상하지 않은 대화 요청입니다.");
    }
  }
  const http = createServer(async (req, res) => {
    if (req.method !== "POST" || req.url !== path + "/responses") {
      res.writeHead(404).end();
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    const item = response(body);
    const header = { id: "resp_" + step, model: body.model, object: "response" };
    const event = (type, fields) =>
      res.write("event: " + type + "\ndata: " + JSON.stringify({ type, ...fields }) + "\n\n");
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
    event("response.created", { response: { ...header, status: "in_progress", output: [] } });
    event("response.output_item.added", {
      output_index: 0,
      item: { ...item, status: "in_progress", ...(item.type === "message" ? { content: [] } : { arguments: "" }) },
    });
    event("response.output_item.done", { output_index: 0, item });
    event("response.completed", {
      response: {
        ...header,
        status: "completed",
        output: [item],
        usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 },
      },
    });
    res.end();
  });
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  http.unref();
  return {
    url: "http://127.0.0.1:" + http.address().port + path,
    steps: () => step,
    plan(tool, args, question) {
      assert(step >= 11 && !scripted);
      observed = undefined;
      scripted = { tool, args, question };
    },
    observed() {
      assert(!scripted && observed);
      return observed;
    },
    close() {
      http.close();
      http.closeAllConnections();
    },
  };
}
