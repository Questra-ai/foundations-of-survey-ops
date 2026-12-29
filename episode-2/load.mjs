import { readFileSync } from "node:fs";
import { parseHcl } from "@questra-ai/osl/core";
import { createLanguageService } from "@questra-ai/osl/language-service";
import { z } from "zod";

export function readSurvey(file = new URL("../episode-1/survey.osl", import.meta.url)) {
  return readFileSync(file, "utf8");
}

// The OSL compiler handles syntax. Be explicit about what this lesson can run.
const name = z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/);
const text = z
  .string()
  .refine((s) => s.trim() && !/[$%]\{|[<>*`\n]/.test(s), "Use plain, single-line text");
const choice = z.strictObject({
  value: z.union([z.string().min(1), z.number(), z.boolean()]),
  label: text,
  locked: z.boolean().optional(),
  // The OSL compiler turns the inline shorthand terminate = true into {}.
  terminate: z.strictObject({}).optional(),
});
const list = (item) =>
  z.strictObject({
    kind: z.literal("static"),
    choices: z.array(item).min(1),
  });
const question = { name, prompt: z.string(), order: z.literal("shuffle").optional() };
const count = z.number().int().positive().optional();
const block = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("radio"), ...question, choices: list(choice) }),
  z.strictObject({
    kind: z.literal("checkbox"),
    ...question,
    min: count,
    max: count,
    choices: list(choice.extend({ exclusive: z.boolean().optional() })),
  }),
  z.strictObject({ kind: z.literal("display"), name, content: text }),
  z.strictObject({
    kind: z.literal("terminate"),
    name,
    when: z.string().optional(),
    outcome: z.enum(["screenOut", "complete"]).optional(),
    message: text.optional(),
  }),
]);

function outside(message) {
  throw new Error("Outside Episode 2 — " + message);
}

// Match just the two classroom expressions against earlier choices.
// No arbitrary OSL expressions run here.
function condition(when, questions) {
  if (when === undefined) return () => true;
  const radio = /^(\w+)\.value\s*==\s*(.+)$/.exec(when);
  const check = /^contains\(\s*(\w+)\.value\s*,\s*(.+?)\s*\)$/.exec(when);
  const [, field, literal] = radio ?? check ?? [];
  const q = questions.get(field);
  if (q?.kind === (radio ? "radio" : "checkbox")) {
    const option = q.choices.choices.find((c) => JSON.stringify(c.value) === literal);
    if (option)
      return (answers) =>
        radio ? answers[field] === option.value : answers[field].includes(option.value);
  }
  outside(`unsupported exit condition or unknown choice in ${when}`);
}

export const selectedLabel = /\$\{([A-Za-z]\w*)\.selected\.label\}/g;

export async function load(osl = readSurvey()) {
  // Run the same source diagnostics as osl-verify before looking at compiled blocks.
  const { program, diagnostics } = await createLanguageService(parseHcl).diagnostics(osl);
  const error = diagnostics.find((d) => d.severity === "error");
  if (error) throw new Error(`OSL line ${error.range.start.line + 1} — ${error.message}`);
  if (!program) throw new Error("OSL could not compile.");
  const result = z.array(block).min(1).safeParse(program);
  if (!result.success) {
    const { path, message } = result.error.issues[0];
    outside(`${path.join(".") || "survey"} — ${message}`);
  }

  const pages = [];
  const questions = new Map();
  for (const item of result.data) {
    if (item.kind === "terminate") {
      if (!pages.length) outside("Start with a question or display.");
      pages.at(-1).exits.push({ ...item, matches: condition(item.when, questions) });
      continue;
    }
    if (item.kind !== "display") {
      const plain = item.prompt.replace(selectedLabel, (_, field) => {
        if (questions.get(field)?.kind !== "radio")
          outside(`Expected a previous radio named ${field}`);
        return "label";
      });
      if (!text.safeParse(plain).success) outside(`Check the prompt or pipe in ${item.name}`);
      const options = item.choices.choices;
      if (new Set(options.map((c) => c.value)).size !== options.length)
        outside(`Duplicate choice in ${item.name}`);
      questions.set(item.name, item);
    }
    pages.push({ ...item, exits: [] });
  }
  return pages;
}

if (import.meta.main) {
  const files = process.argv.slice(2);
  if (!files.length)
    files.push("episode-1/inline.osl", "episode-1/survey.osl", "episode-2/lunch.osl");
  for (const file of files) {
    const pages = await load(readSurvey(file));
    console.log(`${file} — valid for Episode 2 (${pages.length} screens)`);
  }
}
