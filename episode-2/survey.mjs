import { randomInt } from "node:crypto";
import { pipe } from "./load.mjs";

// Only three screens. Each case projects the fields a client needs to draw it.
export function screen(survey, session) {
  const { frequency, activities, exit, thanks } = survey;
  const { page, answers, choices } = session;
  switch (page) {
    case "frequency":
      return {
        kind: "oneOf",
        name: frequency.name,
        prompt: frequency.prompt,
        choices: frequency.choices.choices.map(({ value, label }) => ({ value, label })),
        initial: answers.Q1,
      };
    case "activities": {
      const selected = frequency.choices.choices.find((c) => c.value === answers.Q1);
      return {
        kind: "manyOf",
        name: activities.name,
        prompt: activities.prompt.replace(pipe, () => selected.label),
        choices,
        min: activities.min,
        max: activities.max,
        initial: answers.Q2,
      };
    }
    case "thanks":
      return { kind: "present", name: thanks.name, content: thanks.content };
    case "screened_out":
      return {
        kind: "terminate",
        name: exit.name,
        status: page,
        code: "screenOut",
        message: "Thank you",
      };
    case "complete":
      return {
        kind: "terminate",
        name: "completion",
        status: page,
        code: page,
        message: "Thank you",
      };
    default:
      throw new Error("Unknown lesson screen");
  }
}

// Shuffle once per session. Only the final, locked choice stays put.
export function activityChoices({ activities }) {
  const choices = activities.choices.choices.map(({ value, label, exclusive }) =>
    exclusive ? { value, label, exclusive } : { value, label },
  );
  for (let i = choices.length - 2; i > 0; i--) {
    const j = randomInt(i + 1);
    [choices[i], choices[j]] = [choices[j], choices[i]];
  }
  return choices;
}

// A failed check returns a field error without changing the current screen.
export function advance(survey, session, answers) {
  const field = { frequency: "Q1", activities: "Q2" }[session.page];
  const extra = Object.keys(answers).find((key) => key !== field);
  if (extra !== undefined)
    return { field: extra, code: "unknown_field", message: "This field is not on this screen." };
  if (session.page === "thanks") return { page: "complete" };

  const value = answers[field];
  const reject = (code, message) => ({ field, code, message });
  if (value === undefined) return reject("required", "Please answer this question.");
  if (field === "Q1") {
    if (typeof value !== "string") return reject("invalid_type", "Choose one answer.");
    if (!survey.frequency.choices.choices.some((c) => c.value === value))
      return reject("invalid_choice", "Choose a frequency shown here.");
    return { page: "activities", field, value };
  }

  if (!Array.isArray(value) || value.some((v) => typeof v !== "string"))
    return reject("invalid_type", "Send a list of activities.");
  if (!value.length) return reject("required", "Choose at least one option.");
  if (
    new Set(value).size !== value.length ||
    value.some((v) => !session.choices.some((c) => c.value === v))
  )
    return reject("invalid_choice", "Choose each listed activity at most once.");
  if (value.includes("none") && value.length > 1)
    return reject("constraint_failed", "Choose None of these by itself, or choose activities.");
  if (value.length < survey.activities.min) return reject("too_few", "Select more activities.");
  if (value.length > survey.activities.max) return reject("too_many", "Select fewer activities.");

  // This is the single contains(Q2.value, "none") rule in survey.osl.
  return { page: value.includes("none") ? "screened_out" : "thanks", field, value };
}
