import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { load, readSurvey } from "../episode-2/load.mjs";
import { start } from "../episode-2/server.mjs";
import { openAnswers } from "../episode-2/answers.mjs";
import { checkExchange } from "./contract.mjs";

const source = readSurvey();

test("source diagnostics catch unknown attributes before compilation drops them", async () => {
  await assert.rejects(
    load(source.replace('radio "Q1" {', 'radio "Q1" {\n  extra = "ignored"')),
    /Unknown attribute "extra"/,
  );
});

test("OSL outside the lesson cannot quietly run", async () => {
  for (const other of [
    source + '\ntext "Q3" { prompt = "Why?" }',
    source.replace('radio "Q1" {', 'radio "Q1" {\n  optional = true'),
    source.replace("Q1.selected.label", "Q1.value"),
    source.replace('contains(Q2.value, "none")', 'Q1.value != "weekly"'),
    source.replace("locked = true", 'locked = true, terminate = { message = "Bye" }'),
    source.replace('label = "Walking"', 'label = "Walking", when = Q1.value == "weekly"'),
  ])
    await assert.rejects(load(other), /Outside Episode 2/);
});

async function lesson(t, file) {
  const dir = mkdtempSync(join(tmpdir(), "activities-"));
  const database = join(dir, "test.sqlite");
  const server = await start({ port: 0, database, file });
  const db = openAnswers(database, readSurvey(file));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  let token;
  async function post(route, body, expected = 200) {
    const r = await fetch("http://127.0.0.1:" + server.address().port + "/v1/sessions/" + route, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token && { Authorization: "Bearer " + token }),
      },
      body: JSON.stringify(body),
    });
    const result = await r.json();
    assert.equal(r.status, expected, JSON.stringify(result));
    checkExchange(route, body, r, result);
    if (expected !== 200) return result;
    assert.equal(result.mode, "test");
    assert.equal(result.debug, false);
    token = result.session_token;
    return result.render_packet;
  }
  const q1 = await post("init", { survey: "connected", mode: "test", link: "example-link" });
  const send = (packet, answers, key, status) =>
    post("advance", { screen_token: packet.screen_token, answers, idempotency_key: key }, status);
  return { q1, send, post, db };
}

test("the client gets one resolved question, can correct a 422, and submits nothing on ThankYou", async (t) => {
  const { q1, send, post, db } = await lesson(t);
  assert.equal(q1.resources[0].kind, "oneOf");
  const q2 = await send(q1, { Q1: "weekly" }, "first");
  const [r] = q2.resources;
  assert.equal(r.prompt, "You answered Every week. Which activities have you tried?");
  assert.deepEqual(r.choices.at(-1), { value: "none", label: "None of these", exclusive: true });
  assert.deepEqual(Object.keys(r).sort(), ["choices", "kind", "max", "min", "name", "prompt"]);
  assert.deepEqual(await send(q1, { Q1: "weekly" }, "first"), q2);
  assert.equal((await send(q1, { Q1: "weekly" }, "fresh", 409)).code, "stale_screen");
  for (const [answers, code] of [
    [{ Q1: "weekly" }, "unknown_field"],
    [{ Q2: [] }, "required"],
    [{ Q2: "none" }, "invalid_type"],
    [{ Q2: ["reading", "reading"] }, "invalid_choice"],
    [{ Q2: ["other"] }, "invalid_choice"],
    [{ Q2: ["walking", "none"] }, "constraint_failed"],
  ])
    assert.equal(
      (await send(q2, answers, "reject-" + JSON.stringify(answers), 422)).validation[0].code,
      code,
    );
  assert.deepEqual(await post("init", {}), q2);
  assert.deepEqual(
    db.rows().map((r) => r.question),
    ["Q1"],
  );
  const thanks = await send(q2, { Q2: ["reading", "walking"] }, "correct");
  assert.equal(thanks.resources[0].kind, "present");
  assert.equal(
    (await send(thanks, { ThankYou: true }, "bad", 422)).validation[0].code,
    "unknown_field",
  );
  const done = await send(thanks, {}, "finish");
  assert.equal(done.resources[0].status, "complete");
  assert.deepEqual(done.actions, { advance: false, back: false });
  assert.deepEqual(await send(thanks, {}, "finish"), done);
  assert.equal((await post("back", {}, 400)).code, "session_not_in_progress");
  assert.deepEqual(
    db.rows().map((r) => [r.question, JSON.parse(r.answer_json), r.status]),
    [
      ["Q1", "weekly", "complete"],
      ["Q2", ["reading", "walking"], "complete"],
    ],
  );
});

test("Back preserves the order, repipes the new label and replaces the accepted selection", async (t) => {
  const { q1, send, post, db } = await lesson(t);
  const q2 = await send(q1, { Q1: "monthly" });
  await send(q2, { Q2: ["walking"] });
  const previous = await post("back", {});
  assert.deepEqual(previous.resources[0].initial, ["walking"]);
  const first = await post("back", {});
  assert.equal(first.resources[0].initial, "monthly");
  const edited = await send(first, { Q1: "rarely" });
  assert.match(edited.resources[0].prompt, /You answered Rarely/);
  assert.deepEqual(edited.resources[0].choices, q2.resources[0].choices);
  const end = await send(edited, { Q2: ["none"] });
  assert.equal(end.resources[0].status, "screened_out");
  assert.equal(end.resources[0].name, "NoActivities");
  assert.deepEqual(end.actions, { advance: false, back: false });
  assert.deepEqual(
    db.rows().map((r) => JSON.parse(r.answer_json)),
    ["rarely", ["none"]],
  );
});

test("a different file can start with a checkbox and finish on a radio", async (t) => {
  const { q1: days, send, db } = await lesson(t, "episode-2/lunch.osl");
  assert.equal(days.resources[0].kind, "manyOf");
  assert.deepEqual(
    days.resources[0].choices.map((c) => c.value),
    ["mon", "wed", "fri", "away"],
  );
  const tooMany = await send(days, { Days: ["mon", "wed", "fri"] }, "too-many", 422);
  assert.equal(tooMany.validation[0].code, "too_many");
  const meal = await send(days, { Days: ["wed"] });
  assert.equal(
    (await send(meal, { Meal: "1" }, "wrong-type", 422)).validation[0].code,
    "invalid_choice",
  );
  const side = await send(meal, { Meal: 1 });
  assert.equal(side.resources[0].prompt, "What would you like with your Soup &amp; salad?");
  assert.equal(side.actions.advance_label, "Finish");
  const done = await send(side, { Side: "fruit" });
  assert.equal(done.resources[0].status, "complete");
  assert.deepEqual(
    db.rows().map((r) => JSON.parse(r.answer_json)),
    [["wed"], 1, "fruit"],
  );
});

test("an earlier exit after Back drops the later answer", async (t) => {
  const { q1: days, send, post, db } = await lesson(t, "episode-2/lunch.osl");
  const meal = await send(days, { Days: ["mon"] });
  await send(meal, { Meal: 2 });
  await post("back", {});
  const again = await post("back", {});
  const end = await send(again, { Days: ["away"] });
  assert.equal(end.resources[0].status, "screened_out");
  assert.equal(end.resources[0].message, "We'll catch you next time.");
  assert.deepEqual(
    db.rows().map((r) => r.question),
    ["Days"],
  );
});

test("radio equality can finish early with a named completion", async (t) => {
  const { q1: days, send } = await lesson(t, "episode-2/lunch.osl");
  const meal = await send(days, { Days: ["fri"] });
  const end = await send(meal, { Meal: 3 });
  assert.equal(end.resources[0].status, "complete");
  assert.equal(end.resources[0].name, "NoOrder");
  assert.deepEqual(end.actions, { advance: false, back: false });
});

test("the inline Episode 1 exit stays private until the answer is accepted", async (t) => {
  const { q1, send } = await lesson(t, "episode-1/inline.osl");
  const q2 = await send(q1, { Q1: "weekly" });
  assert.deepEqual(q2.resources[0].choices.at(-1), {
    value: "none",
    label: "None of these",
    exclusive: true,
  });
  const end = await send(q2, { Q2: ["none"] });
  assert.equal(end.resources[0].status, "screened_out");
});
