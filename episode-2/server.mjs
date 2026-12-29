import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { load, readSurvey } from "./load.mjs";
import { openAnswers } from "./answers.mjs";
import { choicesFor, advance, screen } from "./survey.mjs";

function result(survey, session) {
  const resource = screen(survey, session);
  const done = resource.kind === "terminate";
  const { index } = session;
  return {
    session_token: session.token,
    mode: "test",
    debug: false,
    render_packet: {
      screen_token: session.screen,
      screen_index: index,
      ...(!done && { page_id: survey[index].pageId }),
      resources: [resource],
      actions: {
        advance: !done,
        back: !done && index > 0,
        ...(!done && { advance_label: index === survey.length - 1 ? "Finish" : "Next" }),
        ...(!done && index > 0 && { back_label: "Back" }),
      },
    },
  };
}

const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const createFields = ["survey", "link", "mode", "locale"];

export async function start({ port = 4317, database, file } = {}) {
  const source = readSurvey(file);
  const survey = await load(source);
  // Keep the page IDs from the recorded walkthrough for the bundled example.
  const recorded = file ? {} : { Q1: "frequency", Q2: "activities", ThankYou: "thanks" };
  for (const page of survey)
    page.pageId = Object.hasOwn(recorded, page.name) ? recorded[page.name] : page.name;
  const db = openAnswers(database, source);
  const sessions = new Map();

  const server = createServer(async (req, res) => {
    function send(status, body) {
      res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(body));
    }
    const error = (status, code, message) => send(status, { code, message });
    const invalid = () => error(400, "invalid_request", "Check the request body.");
    const validation = (entry) =>
      send(422, {
        code: "validation_failed",
        message: "Please check your answers.",
        validation: [entry],
      });
    if (req.method !== "POST" || !/^\/v1\/sessions\/(init|advance|back)$/.test(req.url))
      return error(404, "x_not_found", "Unknown lesson endpoint.");
    const action = req.url.split("/").at(-1);
    let raw = "",
      body;
    try {
      req.setEncoding("utf8");
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 16384) return invalid();
      }
      body = JSON.parse(raw);
    } catch {
      return invalid();
    }
    if (!object(body)) return invalid();

    const auth = req.headers.authorization;
    if (action === "init" && auth === undefined && "survey" in body) {
      if (sessions.size >= 100)
        return error(503, "x_lesson_full", "Restart this demo after 100 sessions.");
      if (createFields.some((k) => k in body && (typeof body[k] !== "string" || !body[k])))
        return invalid();
      if (
        body.survey !== "connected" ||
        (body.mode ?? "test") !== "test" ||
        (body.link ?? "example-link") !== "example-link"
      )
        return error(401, "invalid_link", "Use the local test survey.");
      const session = {
        id: randomUUID(),
        token: randomUUID(),
        screen: randomUUID(),
        index: 0,
        choices: survey.map(choicesFor),
        answers: Object.create(null),
        retries: new Map(),
      };
      sessions.set(session.token, session);
      return send(200, result(survey, session));
    }
    if (action === "init" && auth && "survey" in body)
      return error(400, "ambiguous_credentials", "Resume with the bearer alone.");
    const token = auth?.match(/^Bearer (\S+)$/i)?.[1];
    const session = sessions.get(token);
    if (!session) return error(401, "unauthorized", "Start a new test session.");
    if (createFields.some((k) => k in body)) return invalid();
    if (action === "init") return send(200, result(survey, session));

    const key = body.idempotency_key;
    if (action === "advance") {
      if (
        typeof body.screen_token !== "string" ||
        !object(body.answers) ||
        (key !== undefined && typeof key !== "string")
      )
        return invalid();
      const retry = session.retries.get(key);
      if (retry) return retry.raw === raw ? send(200, retry.response) : invalid();
    }
    if (session.end) return error(400, "session_not_in_progress", "This session has ended.");

    if (session.retries.size >= 200)
      return error(409, "x_lesson_limit", "Start a new demo session.");
    if (action === "back") {
      if (session.index === 0) return error(409, "back_unavailable", "Already at the start.");
      session.index--;
    } else {
      if (body.screen_token !== session.screen)
        return error(409, "stale_screen", "Resume the current screen.");
      if ("confirm" in body || "optOut" in body) return invalid();
      const problem = advance(survey, session, body.answers);
      if (problem) return validation(problem);
      db.save(session);
    }
    session.screen = randomUUID();
    const response = result(survey, session);
    if (action === "advance" && key !== undefined) session.retries.set(key, { raw, response });
    send(200, response);
  });
  server.on("close", () => db.close());
  await new Promise((resolve, reject) =>
    server.once("error", reject).listen(port, "127.0.0.1", resolve),
  );
  return server;
}

if (import.meta.main) {
  const server = await start({ file: process.argv[2] });
  console.log(`Episode 2 is listening at http://127.0.0.1:${server.address().port}`);
}
