import { randomInt } from "node:crypto";
import { selectedLabel } from "./load.mjs";

// Shuffle only the unlocked positions, once per interview. Send the final order.
export function choicesFor(page) {
  if (page.kind === "display") return;
  const entries = page.choices.choices;
  const choices = entries.map(({ value, label, exclusive }) => ({
    value,
    label: content(label),
    ...(exclusive && { exclusive }),
  }));
  if (page.order === "shuffle") {
    const slots = entries.flatMap((c, i) => (c.locked ? [] : [i]));
    while (slots.length > 1) {
      const j = slots[randomInt(slots.length)];
      const i = slots.pop();
      [choices[i], choices[j]] = [choices[j], choices[i]];
    }
  }
  return choices;
}

// Lesson wording is plain text. OSP content fields hold HTML fragments.
const content = (text) => text.replaceAll("&", "&amp;");

export function screen(pages, session) {
  const { index, answers, end } = session;
  if (end) return end;
  const page = pages[index];
  const { kind, name } = page;
  if (kind === "display") return { kind: "present", name, content: content(page.content) };
  const prompt = page.prompt.replace(selectedLabel, (_, field) => {
    const question = pages.find((q) => q.name === field);
    return question.choices.choices.find((c) => c.value === answers[field]).label;
  });
  return {
    kind: kind === "radio" ? "oneOf" : "manyOf",
    name,
    prompt: content(prompt),
    choices: session.choices[index],
    ...(kind === "checkbox" && { min: page.min ?? 1, max: page.max }),
    initial: answers[name],
  };
}

function validate(page, answers) {
  const field = page.kind === "display" ? undefined : page.name;
  const extra = Object.keys(answers).find((key) => key !== field);
  if (extra !== undefined)
    return { field: extra, code: "unknown_field", message: "This field is not on this screen." };
  if (!field) return;

  const reject = (code, message) => ({ field, code, message });
  if (!Object.hasOwn(answers, field)) return reject("required", "Please answer this question.");
  const answer = answers[field];
  const many = page.kind === "checkbox";
  const picks = many ? answer : [answer];
  if (
    !Array.isArray(picks) ||
    picks.some((v) => !["string", "number", "boolean"].includes(typeof v))
  )
    return reject("invalid_type", many ? "Send a list of codes." : "Choose one answer.");
  if (!picks.length) return reject("required", "Choose at least one option.");
  const options = page.choices.choices;
  if (
    new Set(picks).size !== picks.length ||
    picks.some((v) => !options.some((c) => c.value === v))
  )
    return reject("invalid_choice", "Choose each listed option at most once.");
  if (picks.length > 1 && options.some((c) => c.exclusive && picks.includes(c.value)))
    return reject("constraint_failed", "An exclusive option must be chosen by itself.");
  if (picks.length < page.min) return reject("too_few", "Select more options.");
  if (picks.length > page.max) return reject("too_many", "Select fewer options.");
}

function terminal({ name, outcome = "screenOut", message = "Thank you" }) {
  return {
    kind: "terminate",
    name,
    code: outcome,
    message: content(message),
    status: outcome === "complete" ? "complete" : "screened_out",
  };
}

// A failed answer leaves the same screen available for correction.
export function advance(pages, session, answers) {
  const page = pages[session.index];
  const error = validate(page, answers);
  if (error) return error;

  const answer = answers[page.name];
  if (page.kind !== "display") {
    session.answers[page.name] = answer;
    const picks = page.kind === "radio" ? [answer] : answer;
    if (page.choices.choices.some((c) => c.terminate && picks.includes(c.value)))
      session.end = terminal(page);
  }
  const exit = page.exits.find((rule) => rule.matches(session.answers));
  if (!session.end && exit) session.end = terminal(exit);
  session.index++;
  if (!session.end && session.index === pages.length)
    session.end = terminal({ name: "completion", outcome: "complete" });
  // Going back and taking an earlier exit must not retain later answers.
  if (session.end) {
    for (const later of pages.slice(session.index)) delete session.answers[later.name];
  }
}
