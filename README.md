# Foundations of Survey Ops

How does the answer code `weekly` turn into the words “You answered Every week” on the next screen? Follow one local-activities survey from the author’s file to the respondent’s screen.

1. [Episode 1 · Open Survey Language](episode-1/README.md) — write two questions, pipe a selected label and decide when to screen out.
2. [Episode 2 · Open Survey Protocol](episode-2/README.md) — run that exact file, inspect a request and its render packet, correct an invalid answer and compare the two endings.

## Run the examples

Use Node.js 24.2 or later, npm and Git. From this directory run

```sh
npm ci
npm run check
npm start
```

In a second terminal in this directory, use Bash, curl and jq to try both paths.

```sh
npm run demo
npm run answers
```

Or import the [Postman collection](episode-2/activities.postman_collection.json) and run it in order. Stop the server with Ctrl+C. Run `npm test` for isolated checks.

## Scope

The [public OSL tools](https://github.com/Questra-ai/open-survey-language) parse and verify the examples. The small local server understands only the final survey in Episode 1. Its four-block input check and three screens are intentionally specific to this lesson. There is no general expression evaluator, survey loader, browser application or hosted service. Use made-up answers only. Everything runs on loopback.
