# SmartGateway

One local, OpenAI-compatible entry point to authorized model capacity, with fallback and a
cost/latency ledger. Own the infrastructure: the route decision names a loopback endpoint
`/gw/<name>/v1`; this server holds the upstream mapping, the model id and any credential
**env-var name** — never a secret value.

## Why

`resolveSmartGatewayTarget` maps a verified Jev route decision to a transport descriptor but
performs no execution. SmartGateway is the execution layer: it forwards inference, measures
latency/tokens/cost, records every call, and fails over to the next authorized endpoint.

## Config (`smartgateway.config.v1`)

```json
{
  "schema": "smartgateway.config.v1",
  "upstreams": {
    "nous-step": { "baseUrl": "http://127.0.0.1:8645/v1", "model": "stepfun/step-3.7-flash:free", "route": "FREE", "maxCostUsd": 0, "quality": 0.6 },
    "nous-solar": { "baseUrl": "http://127.0.0.1:8645/v1", "model": "upstage/solar-mini4:free", "route": "FREE", "maxCostUsd": 0, "quality": 0.5 }
  }
}
```

Fail-closed rules: `https:` or loopback `http:` only; no credentials in the URL; `FREE`/`INCLUDED`
routes must declare `maxCostUsd: 0`; `apiKeyEnv` (optional) is an env-var **name**. The upstream
base can be the Hermes OAuth proxy (`hermes proxy start`, default port 8645), so no key is
copied into config or argv.

## Commands

```bash
# Serve the multiplexer on loopback (clients point at http://127.0.0.1:8797/gw/<name>/v1)
node dist/cli.js gateway serve --config examples/smartgateway.config.json --port 8797 --ledger .jevrouter/gateway-ledger.jsonl

# Run one real task through the gateway with dynamic selection + fallback
node dist/cli.js gateway run --config examples/smartgateway.config.json --base http://127.0.0.1:8797 \
  --request "Reply with exactly: SMARTGATEWAY_OK" --max-tokens 64 --max-cost 0

# Summarize the realized ledger
node dist/cli.js gateway ledger --path .jevrouter/gateway-ledger.jsonl

# Reproducible real end-to-end check (unreachable upstream + live upstream, expects fallback)
node scripts/smartgateway-e2e.mjs
```

## Selection and fallback

`SmartGateway.select` filters by route, cost ceiling and minimum quality, then orders cheapest-first
(PERFORMANCE orders by quality). `gateway run` passes the first selection through the existing
`resolveSmartGatewayTarget` contract, then `executeWithFallback` tries each endpoint in order and
returns the first success; `fallbackUsed` is true when the primary failed.

## Client surfaces

Any OpenAI client can use it: Hermes, DSH, CAI, Synapse, an SDK, or plain HTTP. Point `base_url`
at `http://127.0.0.1:8797/gw/<name>/v1` with any placeholder bearer.

## Ledger

Every call appends one JSONL row (`ts`, `name`, `model`, `route`, `ok`, `status`, `latencyMs`,
`promptTokens`, `completionTokens`, `costUsd`, `requestDigest`). `GET /gw/_ledger` returns the last
512 in-memory entries. Realized cost is recorded from upstream usage, not assumed.
