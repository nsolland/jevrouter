import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveSmartGatewayTarget } from "../src/smartgateway.js";
import type { RouteResult } from "../src/types.js";

const candidate = { id: "fast", type: "model", router: { allowed: true, available: true, verified: true, filtered: false, requires_confirmation: false } };
const result = (overrides = {}) => ({status:"selected", decision:{selected:"fast", candidates:[candidate]}, ...overrides}) as unknown as RouteResult;
const target = {baseUrl:"http://127.0.0.1:8080/gw/fast/v1/",model:"fast"};
test("maps only explicit selected model", () => {
  assert.deepEqual(resolveSmartGatewayTarget(result(), {fast:target}), {baseUrl:"http://127.0.0.1:8080/gw/fast/v1",model:"fast"});
  assert.equal(resolveSmartGatewayTarget(result(), {other:target}), null);
});
test("rejects unapproved, unverified, unavailable or nonmodel selections", () => {
  for (const patch of [{allowed:false},{available:false},{verified:false},{filtered:true},{requires_confirmation:true}]) {
    assert.equal(resolveSmartGatewayTarget(result({decision:{selected:"fast", candidates:[{...candidate,router:{...candidate.router,...patch}}]}}),{fast:target}),null);
  }
  assert.equal(resolveSmartGatewayTarget(result({status:"needs_confirmation"}),{fast:target}),null);
  assert.equal(resolveSmartGatewayTarget(result({decision:{selected:"fast",candidates:[{...candidate,type:"cli"}]}}),{fast:target}),null);
});
test("rejects remote, credentialed and unified endpoints", () => {
  for (const baseUrl of ["http://example.com/gw/a/v1","http://127.0.0.1:8080/unified/v1","http://a:b@127.0.0.1/gw/a/v1","http://127.0.0.1/gw/a/v1?x=y","file:///gw/a/v1"]) {
    assert.equal(resolveSmartGatewayTarget(result(),{fast:{...target,baseUrl}}),null);
  }
});

test("configured market gate vetoes selected model when catalog is absent",()=>{
 assert.equal(resolveSmartGatewayTarget(result(),{fast:{...target,market:{provider:"nous",reference:"fast",freeOnly:true,evidencePath:"/nonexistent-model-market.json"}}}),null);
});
