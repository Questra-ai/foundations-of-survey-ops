import assert from "node:assert/strict";
import Ajv from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import api from "@questra-ai/open-survey-protocol/openapi.json" with { type: "json" };
import schemas from "@questra-ai/open-survey-protocol/schemas.json" with { type: "json" };

const validator = new Ajv({ strict: false });
addFormats(validator);
validator.addSchema(schemas, "schemas.json");

function check(message, body) {
  const ref = message.content["application/json"].schema.$ref;
  const valid = validator.validate(ref, body);
  assert.ok(valid, ref + " — " + validator.errorsText());
}

// Follow the operation's actual schema references, including error responses.
export function checkExchange(route, request, response, result) {
  const operation = api.paths["/v1/sessions/" + route].post;
  const reply = operation.responses[response.status];
  assert.ok(reply, "Undocumented response status " + response.status);
  assert.match(response.headers.get("content-type"), /^application\/json/);
  assert.equal(response.headers.get("cache-control"), reply.headers["Cache-Control"].schema.const);
  check(operation.requestBody, request);
  check(reply, result);
}
