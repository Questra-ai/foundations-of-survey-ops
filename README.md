# Foundations of Survey Ops

How does the answer code `weekly` become “You answered Every week” on the next screen? Follow a survey from its source file through a working HTTP session.

1. [Episode 1 · Open Survey Language](episode-1/README.md) — write two questions, pipe a selected label and decide when to screen out.
2. [Episode 2 · Open Survey Protocol](episode-2/README.md) — serve the same file, inspect the render packets, correct an invalid answer and compare two endings.

## Run the recording example

Use Node.js 24.2 or later, npm and Git. In a terminal, run

```sh
git clone https://github.com/Questra-ai/foundations-of-survey-ops.git
cd foundations-of-survey-ops
npm ci
npm run check
npm start
```

The server loads [survey.osl](episode-1/survey.osl) and listens on `http://127.0.0.1:4317`. In a second terminal in the same directory, use Bash, curl and jq to walk through both endings and inspect the accepted answers.

```sh
npm run demo
npm run answers
```

You can also import the [Postman collection](episode-2/activities.postman_collection.json) and run the requests in order. Stop the server with Ctrl+C.

## Try a different survey

[The lunch example](episode-2/lunch.osl) starts with a checkbox, uses numeric meal codes and can end early. Start a new server for that file.

```sh
npm run check -- episode-2/lunch.osl
npm start -- episode-2/lunch.osl
```

Follow the [lunch walkthrough](episode-2/README.md#try-the-lunch-survey), then copy the file and change the questions. You can also run the [inline version of Episode 1](episode-1/inline.osl) with `npm start -- episode-1/inline.osl`.

## What runs locally

The [OSL parser and verifier](https://github.com/Questra-ai/open-survey-language/tree/9cd51fde7614b49b73cc67d65912b573a60fdec8) read the source. The lesson supports a [small subset](episode-2/README.md#supported-osl) of OSL. The client receives one screen at a time. The server keeps the conditions, choice ordering and answer history.

`npm test` runs isolated HTTP sessions. The [contract check](tests/contract.mjs) imports the OpenAPI document and JSON schemas from [`@questra-ai/open-survey-protocol@0.1.0`](https://www.npmjs.com/package/@questra-ai/open-survey-protocol/v/0.1.0). It checks each request and response against the schemas for that operation and HTTP status, along with the response media type and cache policy.

The tests cover the session operations used in Episode 2. The [OSP draft](https://github.com/Questra-ai/open-survey-protocol/blob/v0.1.0/spec/osp.md#versioning) uses protocol version `0`. The `/v1` in the URLs is a fixed route prefix.

Use synthetic answers only. The server runs on loopback, stores answers in a local SQLite file and forgets session credentials on restart. It is intended for a local lesson.

## License

[Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for attribution.
