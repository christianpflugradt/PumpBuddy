# HTTP API

The renderer talks to the backend through the HTTP API defined in
[`openapi.yaml`](openapi.yaml). The OpenAPI document is the canonical shape of
every path, payload and status code. The backend wire models and the renderer
models are generated from it and are never edited by hand.

Authentication uses a host-bound session cookie. Every route except the health and readiness
probes and sign-in requires a session. Behavior behind the endpoints is specified
by the requirements of the `contract` area.

A change to the backend API surface changes `openapi.yaml` in the same commit.

Clippy pedantic allows at most three bools per struct, which includes the models generated from `openapi.yaml`; group further flags in a nested object when designing a schema.
