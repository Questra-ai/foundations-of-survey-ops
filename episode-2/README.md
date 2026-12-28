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

## Read the implementation

- [load.mjs](load.mjs) checks the four blocks and their allowed properties. You can change plain wording and restart. Adding another question, a different condition, or even switching to the inline variant fails before the server listens.
- [survey.mjs](survey.mjs) shows the three screens, the selected-label substitution, the one shuffle, validation and the one conditional exit. This is the entire survey logic.
- [server.mjs](server.mjs) handles init, advance, back and exact-request retries for local test sessions. [answers.mjs](answers.mjs) holds the SQL demonstration.

There is no support for arbitrary logic, loops, other input types, uploads or additional surveys. Session tokens are local and temporary. Use synthetic data and keep the server on loopback.
