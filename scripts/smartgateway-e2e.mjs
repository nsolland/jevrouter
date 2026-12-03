#!/usr/bin/env node
// Real end-to-end SmartGateway run: an unreachable upstream plus a live
// OpenAI-compatible upstream, resolved through the gateway with fallback.
// Requires a live upstream at SMARTGATEWAY_UPSTREAM (default: the Hermes proxy).
import { parseGatewayConfig, SmartGateway, startSmartGateway } from "../dist/smartgateway-server.js";
import { endpointsFor, executeWithFallback } from "../dist/smartgateway-exec.js";

const upstream = process.env.SMARTGATEWAY_UPSTREAM ?? "http://127.0.0.1:8645/v1";
const model = process.env.SMARTGATEWAY_MODEL ?? "upstage/solar-mini4:free";
const config = {
  schema: "smartgateway.config.v1",
  upstreams: {
    dead: { baseUrl: "http://127.0.0.1:9/v1", model: "unreachable", route: "FREE", maxCostUsd: 0, quality: 0.9 },
    live: { baseUrl: upstream, model, route: "FREE", maxCostUsd: 0, quality: 0.5 },
  },
};
const gateway = new SmartGateway(parseGatewayConfig(config), new URL("../.jevrouter/gateway-e2e-ledger.jsonl", import.meta.url).pathname);
const server = await startSmartGateway(gateway, { port: 0, host: "127.0.0.1", ledgerPath: new URL("../.jevrouter/gateway-e2e-ledger.jsonl", import.meta.url).pathname });
const endpoints = [endpointsFor(server.url, "dead"), endpointsFor(server.url, "live")];
const result = await executeWithFallback(fetch, endpoints, { messages: [{ role: "user", content: "Reply with exactly: SMARTGATEWAY_E2E_OK" }], maxTokens: 48 });
console.log(JSON.stringify({
  ok: result.ok, selected: result.selected, fallbackUsed: result.fallbackUsed,
  attempts: result.attempts.map(a => ({ name: a.name, ok: a.ok, status: a.status, latencyMs: a.latencyMs, tokens: a.promptTokens + a.completionTokens, costUsd: a.costUsd })),
  content: result.attempts.find(a => a.ok)?.content,
}, null, 2));
await server.close();
process.exit(result.ok && result.fallbackUsed ? 0 : 1);
