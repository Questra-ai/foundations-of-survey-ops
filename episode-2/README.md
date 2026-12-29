# Episode 2 · The Open Survey Protocol

Start with [the final Episode 1 file](../episode-1/survey.osl). The server reads it once at startup. A client can answer the survey without downloading that file or knowing any OSL.

## Watch one exchange

Run `npm start` from the project root. In a second terminal, create a local test session.

```sh
base=http://127.0.0.1:4317/v1/sessions
first=$(curl -sS "$base/init" -H 'Content-Type: application/json' \
  -d '{"survey":"connected","mode":"test","link":"example-link"}')
echo "$first" | jq .render_packet
```

Find the `oneOf` resource and the value behind “Every week”. Send that code with the token of the screen you just saw.

```sh
bearer=$(jq -r .session_token <<<"$first")
screen=$(jq -r .render_packet.screen_token <<<"$first")
curl -sS "$base/advance" -H 'Content-Type: application/json' \
  -H "Authorization: Bearer $bearer" \
  -d "$(jq -cn --arg token "$screen" \
  '{screen_token:$token,answers:{Q1:"weekly"},idempotency_key:"frequency"}')" | jq .render_packet
```

Q2 arrives as a `manyOf` resource. The words “Every week” are already in the prompt. The choices arrive in display order with “None of these” last. The client sees `exclusive` so it can clear conflicting selections. Piping, shuffling and the screen-out decision stay on the server.

## Follow both paths

Run `npm run demo` for the [curl walkthrough](walkthrough.sh), or run the [Postman collection](activities.postman_collection.json) in order. For just one path use `npm run demo -- complete` or `npm run demo -- screenout`.

| What you send                                                             | What to inspect                                                                     |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| A retry of the exact same advance with the same key                       | The original response. Resume with the bearer and `{}` on `init` before continuing. |
| `{}` on `back`                                                            | A fresh screen token and the previously selected `initial` value.                   |
| `{"Q2":["walking","none"]}` in `answers`                                  | HTTP 422. The session stays on Q2.                                                  |
| `{"Q2":["walking","reading"]}` with the same screen token and a fresh key | A display-only `present` resource. Advance with `answers: {}` to reach `complete`.  |
| `{"Q2":["none"]}` in a second session                                     | Immediate `screened_out`. Both endings disable both navigation actions.             |

Run `npm run answers` to see accepted Q1 strings and Q2 arrays in SQLite. The query filters by the hash of the current survey file. The display, failed attempts and session credentials have no answer rows. Restarting clears sessions and retries. The local file `episode-2/answers.sqlite` persists until you remove it.

## Try the lunch survey

Stop the first server. Run `npm start -- episode-2/lunch.osl` at the repository root. In another terminal, create a session and answer the first question.

```sh
base=http://127.0.0.1:4317/v1/sessions
first=$(curl -sS "$base/init" -H 'Content-Type: application/json' \
  -d '{"survey":"connected","mode":"test","link":"example-link"}')
echo "$first" | jq .render_packet
bearer=$(jq -r .session_token <<<"$first")
screen=$(jq -r .render_packet.screen_token <<<"$first")
curl -sS "$base/advance" -H 'Content-Type: application/json' \
  -H "Authorization: Bearer $bearer" \
  -d "$(jq -cn --arg token "$screen" \
  '{screen_token:$token,answers:{Days:["mon","fri"]},idempotency_key:"days"}')" | jq .
```

The first question is now a `manyOf` named `Days`. The next one is a `oneOf` named `Meal`. Try sending `{"Meal":1}` with the latest tokens to see a meal label in the next prompt. Sending `{"Meal":3}` instead completes the survey early. Start over with `{"Days":["away"]}` for a screen-out. Inspect accepted answers with `npm run answers -- episode-2/lunch.osl`.

## Supported OSL

The server reads one file at startup. For your own survey, copy [lunch.osl](lunch.osl), edit it, then run `npm run check -- my-survey.osl` and `npm start -- my-survey.osl`. Use the same local `connected` survey ID and `example-link` for any file. The request never selects a file on disk. The bundled curl script and Postman collection use the original activities questions.

Write one block per screen, starting with a question or display. A `terminate` runs between screens. Reaching the end completes the survey automatically.

| OSL block | Packet kind | Answer example |
| --- | --- | --- |
| `radio` | `oneOf` | `{"Meal":1}` |
| `checkbox` | `manyOf` | `{"Days":["mon","fri"]}` |
| `display` | `present` | `{}` |
| `terminate` | `terminate` | No further requests are needed. |

- Give each block a unique name starting with a letter, followed by letters, digits or underscores. Use plain single-line wording and static choice lists with string, number or boolean codes. Code types matter.
- Questions are required. Checkboxes support `min`, `max` and `exclusive`. Both kinds support `order = "shuffle"`, `locked` positions and the inline `terminate = true` shorthand.
- In a question prompt, use `${Meal.selected.label}` to insert the label of an earlier radio answer.
- A named exit can be unconditional or use a single comparison like `Meal.value == 3` or `contains(Days.value, "away")`. The exit defaults to `screenOut`. You can set `outcome = complete` and supply a plain `message`.

The lesson omits loops, general expressions, dynamic choices, uploads and other input types. Only local test sessions are available.

## Read the implementation

- [load.mjs](load.mjs) runs OSL diagnostics, checks the lesson subset and associates exits with the preceding screen.
- [survey.mjs](survey.mjs) resolves labels and choice order, validates answers and chooses the next screen.
- [server.mjs](server.mjs) handles the three POST routes, session tokens, Back and exact retries.
- [answers.mjs](answers.mjs) stores accepted answers, grouped by the survey file's hash.
- [The HTTP tests](../tests/lesson.test.mjs) exercise both surveys and check requests and responses against the [published OSP 0.1.0 schemas](https://github.com/Questra-ai/open-survey-protocol/tree/v0.1.0/spec).
