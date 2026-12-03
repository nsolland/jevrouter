import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { resolveMagpieTarget, resolveSmartGatewayTarget, type MagpieTarget } from "../src/smartgateway.js";
import { executeSelectedMagpie } from "../src/smartgateway-exec.js";
import type { RouteResult } from "../src/types.js";

const candidate = { id: "pool", type: "model", router: { allowed: true, available: true, verified: true, filtered: false, requires_confirmation: false } };
const decision = (patch = {}) => ({ status: "selected", decision: { selected: "pool", candidates: [candidate] }, ...patch }) as unknown as RouteResult;
const target: MagpieTarget = { transport: "magpie", baseUrl: "http://127.0.0.1:3425/v1/", model: "group/pilot" };
const task = { messages: [{ role: "user" as const, content: "ping" }], maxTokens: 16 };

test("native transport is explicit and cannot be mistaken for the old gateway", () => {
  assert.deepEqual(resolveMagpieTarget(decision(), { pool: target }), { ...target, baseUrl: "http://127.0.0.1:3425/v1" });
  assert.equal(resolveSmartGatewayTarget(decision(), { pool: target }), null);
  assert.equal(resolveMagpieTarget(decision(), { pool: { ...target, transport: undefined } as unknown as MagpieTarget }), null);
  for (const baseUrl of ["http://example.com/v1", "http://127.0.0.1/v1?x=y", "http://a:b@127.0.0.1/v1", "http://127.0.0.1/gw/a/v1", "http://127.0.0.1/v1/chat/completions"]) {
    assert.equal(resolveMagpieTarget(decision(), { pool: { ...target, baseUrl } }), null);
  }
  for (const model of ["", "pilot", "group/../pilot", "group/pilot\n", "group/pilot?x"]) {
    assert.equal(resolveMagpieTarget(decision(), { pool: { ...target, model } }), null);
  }
});

test("direct transport rejects unapproved routes before any HTTP call", async () => {
  let calls = 0;
  const fetcher = (async () => { calls++; return new Response(); }) as typeof fetch;
  for (const patch of [{ allowed: false }, { available: false }, { verified: false }, { filtered: true }, { requires_confirmation: true }]) {
    const bad = decision({ decision: { selected: "pool", candidates: [{ ...candidate, router: { ...candidate.router, ...patch } }] } });
    await assert.rejects(executeSelectedMagpie(fetcher, bad, { pool: target }, task), /rejected/);
  }
  await assert.rejects(executeSelectedMagpie(fetcher, decision({ status: "no_decision" }), { pool: target }, task), /rejected/);
  await assert.rejects(executeSelectedMagpie(fetcher, decision(), { pool: { ...target, market: { provider: "nous", reference: target.model, freeOnly: true, evidencePath: "/nonexistent.json" } } }, task), /rejected/);
  await assert.rejects(executeSelectedMagpie(fetcher, decision(), { pool: target }, { ...task, maxTokens: NaN }), /maxTokens/);
  assert.equal(calls, 0);
});

test("one direct local request preserves the selected Magpie model and never invents a price", async () => {
  let calls = 0;
  const server = createServer(async (req, res) => {
    calls++;
    assert.equal(req.url, "/v1/chat/completions");
    assert.equal(req.headers.authorization, "Bearer magpie");
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    assert.equal(body.model, "group/pilot");
    assert.equal(body.max_tokens, 16);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: "verified test response" } }], usage: { prompt_tokens: 7, completion_tokens: 4 } }));
  });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  try {
    const address = server.address() as { port: number };
    const result = await executeSelectedMagpie(fetch, decision(), { pool: { ...target, baseUrl: `http://127.0.0.1:${address.port}/v1` } }, task);
    assert.equal(result.ok, true);
    assert.equal(result.attempt.content, "verified test response");
    assert.equal(result.attempt.promptTokens, 7);
    assert.equal(result.attempt.costUsd, null);
    assert.equal(result.upstreamSelection, "unobserved");
    assert.equal(calls, 1);
  } finally { await new Promise<void>(r => server.close(() => r())); }
});

test("no retry or redirect when the native gateway returns an error", async () => {
  let calls = 0;
  const fetcher = (async (url: unknown, opts: RequestInit) => {
    calls++;
    assert.equal(opts.redirect, "error");
    return new Response(JSON.stringify({ error: "unavailable" }), { status: 503 });
  }) as typeof fetch;
  const result = await executeSelectedMagpie(fetcher, decision(), { pool: target }, task);
  assert.equal(result.ok, false);
  assert.equal(result.attempt.status, 503);
  assert.equal(result.attempt.costUsd, null);
  assert.equal(calls, 1);
});
