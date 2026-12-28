import { readFileSync } from "node:fs";
import { compileHcl, verifyProgram } from "@questra-ai/osl/core";
import { z } from "zod";

export const source = readFileSync(new URL("../episode-1/survey.osl", import.meta.url), "utf8");

// The public verifier knows all of OSL. This demo knows one sequence of four
// blocks. Reject extra blocks, properties, expressions and dynamic choices.
const text = z
  .string()
  .refine((s) => s.trim() && !/[$%]\{|[<>*_`~\[\]\n]/.test(s), "Expected single-line plain text");
export const pipe = "${Q1.selected.label}";
const choice = (value) => z.strictObject({ value: z.literal(value), label: text });
const choices = (items) => z.strictObject({ kind: z.literal("static"), choices: z.tuple(items) });
const lesson = z.tuple([
  z.strictObject({
    kind: z.literal("radio"),
    name: z.literal("Q1"),
    prompt: text,
    choices: choices([choice("weekly"), choice("monthly"), choice("rarely")]),
  }),
  z.strictObject({
    kind: z.literal("checkbox"),
    name: z.literal("Q2"),
    prompt: z
      .string()
      .refine(
        (s) => s.includes(pipe) && text.safeParse(s.replace(pipe, "")).success,
        "Only the Q1 selected label can be piped here",
      ),
    min: z.literal(1),
    max: z.literal(3),
    order: z.literal("shuffle"),
    choices: choices([
      choice("walking"),
      choice("cycling"),
      choice("reading"),
      choice("none").extend({
        exclusive: z.literal(true),
        locked: z.literal(true),
      }),
    ]),
  }),
  z.strictObject({
    kind: z.literal("terminate"),
    name: z.literal("NoActivities"),
    when: z.literal('contains(Q2.value, "none")'),
  }),
  z.strictObject({ kind: z.literal("display"), name: z.literal("ThankYou"), content: text }),
]);

export async function load(osl = source) {
  const { program, error } = await compileHcl(osl);
  if (!program) throw new Error("OSL could not compile: " + JSON.stringify(error));
  const result = lesson.safeParse(program);
  if (!result.success) {
    const { path, message } = result.error.issues[0];
    throw new Error(`Outside Episode 2 at ${path.join(".") || "survey"}: ${message}`);
  }
  const { triage } = verifyProgram(program);
  if (triage.length) throw new Error("OSL verification failed: " + JSON.stringify(triage));
  const [frequency, activities, exit, thanks] = result.data;
  return { frequency, activities, exit, thanks };
}

if (import.meta.main) {
  await load();
  console.log("Episode 2 can serve this survey.");
}
