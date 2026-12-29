# Open Survey Protocol snapshot

The [OpenAPI document](openapi.json) and [JSON Schema definitions](schemas.json) are unmodified copies from `Questra-ai/open-survey-protocol` at commit `5e69844a9110c9c46a2c940938fe2d0f7a90db8c`. The files came from `spec/` and the [notice](NOTICE) came from the repository root. They are distributed under the [Apache License 2.0](../../LICENSE).

This snapshot describes draft protocol version `0`. The `/v1` route prefix is part of the URL. It does not specify the protocol version.

The [contract check](../../tests/contract.mjs) looks up each operation and HTTP status in OpenAPI, then validates the actual JSON messages against the referenced schemas. It checks the response media type and cache policy too. No registry package or additional repository access is needed for OSP.

When updating this snapshot, copy both files and the notice from the same upstream commit, update the commit above and run `npm test`. Keep both JSON files together so their relative references resolve.
