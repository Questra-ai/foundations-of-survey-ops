#!/usr/bin/env bash
# Start the lesson with npm start, then run this file in a second terminal.
set -euo pipefail
base="http://127.0.0.1:${PORT:-4317}/v1/sessions"
bearer=""
post() {
  local route=$1 body=$2 expected=${3:-200} result
  local -a headers=(-H 'Content-Type: application/json')
  if [[ -n "$bearer" ]]; then headers+=(-H "Authorization: Bearer $bearer"); fi
  printf '\nPOST %s  %s\n' "$route" "$body" >&2
  result=$(curl -sS "${headers[@]}" -d "$body" -w '\n%{http_code}' "$base/$route")
  status=$(echo "$result" | tail -1)
  response=$(echo "$result" | sed '$d')
  echo "$response" | jq .
  if [[ "$status" != "$expected" ]]; then echo "Unexpected HTTP $status" >&2; exit 1; fi
  if [[ "$status" == 200 ]]; then
    bearer=$(jq -er .session_token <<<"$response")
    screen=$(jq -er .render_packet.screen_token <<<"$response")
  fi
}
advance() {
  request=$(jq -cn --arg s "$screen" --argjson a "$1" --arg k "$2" \
    '{screen_token:$s, answers:$a, idempotency_key:$k}')
  post advance "$request" "${3:-200}"
}
start() {
  bearer=""
  post init '{"survey":"connected","mode":"test","link":"example-link"}'
  advance '{"Q1":"weekly"}' frequency
  jq -e '.render_packet.resources[0] | (.prompt | contains("Every week")) and .choices[-1].exclusive' <<<"$response" >/dev/null
}
terminal() {
  jq -e --arg end "$1" '.render_packet | .resources[0].status == $end and .actions == {advance:false,back:false}' <<<"$response" >/dev/null
}

case "${1:-all}" in all|complete|screenout) ;; *) echo "Choose all, complete or screenout" >&2; exit 2;; esac
if [[ ${1:-all} != screenout ]]; then
  start
  original=$response
  post advance "$request"  # retry the same action
  [[ $response == "$original" ]]
  post init '{}'           # reconcile after a replay
  post back '{}'
  advance '{"Q1":"weekly"}' again
  advance '{"Q2":["walking","none"]}' mixed 422
  jq -e '.validation[0].code == "constraint_failed"' <<<"$response" >/dev/null
  advance '{"Q2":["walking","reading"]}' corrected
  jq -e '.render_packet.resources[0].kind == "present"' <<<"$response" >/dev/null
  advance '{}' finish
  terminal complete
fi
if [[ ${1:-all} != complete ]]; then
  start
  advance '{"Q2":["none"]}' none
  terminal screened_out
fi
