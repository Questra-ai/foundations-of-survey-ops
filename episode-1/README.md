# Episode 1 · The Open Survey Language

Open [inline.osl](inline.osl) first. If you have the [OSL editor extension](https://github.com/Questra-ai/open-survey-language), type a period after `Q1` inside the second prompt to explore the available properties.

1. In the radio question, find `weekly` and “Every week”. The former is the code the respondent submits. The latter is a label.
2. Follow `${Q1.selected.label}` into the checkbox prompt. Choosing “Every week” makes the next question read “You answered Every week. Which activities have you tried?”
3. Look at `order = "shuffle"` and the last choice. `locked` keeps “None of these” last. `exclusive` means it has to be chosen alone. `terminate = true` ends the survey if it is chosen.
4. Compare [survey.osl](survey.osl). The same screen-out now has its own name, `NoActivities`, and a single condition, `contains(Q2.value, "none")`. Everyone else reaches the thank-you display.

The recording uses earlier spellings. In the current language, write `radio`, `checkbox` and `display` where the recording shows `oneOf`, `manyOf` and `present`. Use `order = "shuffle"` and `locked = true` for the earlier randomize and lock-position settings. The old question names will appear again as **packet kinds** in Episode 2.

## Try it

Change `selected.label` to `selected.lable` in the inline file. Run the verifier from the repository root and read the diagnostic. Restore the spelling and check both files.

```sh
npx --no-install osl-verify episode-1/inline.osl
npm run check
```

[Episode 2](../episode-2/README.md) loads the final file directly. There is no server to start for Episode 1.
