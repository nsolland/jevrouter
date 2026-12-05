import test from "node:test";
import assert from "node:assert/strict";
import { evaluateTaskFitVsFixedModel, evaluateTaskFitWithFixedFallback } from "../src/compute-task-fit-eval.js";
import type { ModelTaskBenchmark } from "../src/compute-task-fit.js";

const benchmarks: ModelTaskBenchmark[] = [
  { modelId: "big", taskClass: "extract", region: "eu", deploymentMode: "api", acceptedRate: .99, costUsdPerAttempt: 1, p95LatencyMs: 100, sampleSize: 100, evidenceId: "holdout-a" },
  { modelId: "small", taskClass: "extract", region: "no", deploymentMode: "local", acceptedRate: .95, costUsdPerAttempt: .1, p95LatencyMs: 90, sampleSize: 100, evidenceId: "holdout-b" },
];

test("paired replay calculates cost and joules per accepted completion, not token count", () => {
  const result = evaluateTaskFitVsFixedModel([
    { id: "a", task: { taskClass: "extract", minimumQuality: .9 }, outcomes: [
      { modelId: "big", accepted: true, costUsd: 1, energyJoules: 100 },
      { modelId: "small", accepted: true, costUsd: .1, energyJoules: 20 },
    ] },
    { id: "b", task: { taskClass: "extract", minimumQuality: .9 }, outcomes: [
      { modelId: "big", accepted: true, costUsd: 1, energyJoules: 100 },
      { modelId: "small", accepted: false, costUsd: .1, energyJoules: 20 },
    ] },
  ], benchmarks, "big");
  assert.equal(result.fixed.costPerAcceptedUsd, 1);
  assert.equal(result.taskFit.costPerAcceptedUsd, .2);
  assert.equal(result.fixed.joulesPerAccepted, 100);
  assert.equal(result.taskFit.joulesPerAccepted, 40);
  assert.equal(result.executionAuthority, false);
});

test("missing paired evidence rejects rather than manufactures savings", () => {
  assert.throws(() => evaluateTaskFitVsFixedModel([{ id: "a", task: { taskClass: "extract", minimumQuality: .9 }, outcomes: [
    { modelId: "big", accepted: true, costUsd: 1, energyJoules: 100 },
  ] }], benchmarks, "big"), /missing or duplicate paired outcome/);
});

const cohort = [
  { id: "routed", task: { taskClass: "extract", minimumQuality: .9 }, outcomes: [
    { modelId: "big", accepted: false, costUsd: 1, energyJoules: 100 },
    { modelId: "small", accepted: false, costUsd: .1, energyJoules: 20 },
  ] },
  { id: "abstained", task: { taskClass: "unmatched", minimumQuality: .9 }, outcomes: [
    { modelId: "big", accepted: true, costUsd: 8, energyJoules: 800 },
  ] },
];

test("full-cohort replay counts abstentions and one fixed attempt on them", () => {
  const paired = evaluateTaskFitVsFixedModel(cohort, benchmarks, "big");
  const result = evaluateTaskFitWithFixedFallback(cohort, benchmarks, "big");
  assert.equal(paired.evaluatedCases, 1);
  assert.equal(paired.taskFit.costPerAcceptedUsd, null);
  assert.equal(result.evaluatedCases, 2);
  assert.equal(result.abstentions, 1);
  assert.equal(result.taskFitCoverage, .5);
  assert.deepEqual(result.fixed, { completed: 1, totalCostUsd: 9, totalEnergyJoules: 900, costPerAcceptedUsd: 9, joulesPerAccepted: 900 });
  assert.deepEqual(result.taskFitWithFixedFallback, { completed: 1, totalCostUsd: 8.1, totalEnergyJoules: 820, costPerAcceptedUsd: 8.1, joulesPerAccepted: 820 });
  assert.equal(result.executionAuthority, false);
});

test("full-cohort replay rejects missing fallback observations, even on abstentions", () => {
  const missing = [{ ...cohort[1]!, outcomes: [] }];
  assert.equal(evaluateTaskFitVsFixedModel(missing, benchmarks, "big").evaluatedCases, 0);
  assert.throws(() => evaluateTaskFitWithFixedFallback(missing, benchmarks, "big"), /missing or duplicate paired outcome: abstained\/big/);
});

test("full-cohort replay with complete abstention reports zero coverage and equal arms", () => {
  const result = evaluateTaskFitWithFixedFallback([cohort[1]!], benchmarks, "big");
  assert.equal(result.taskFitCoverage, 0);
  assert.deepEqual(result.fixed, result.taskFitWithFixedFallback);
});

test("the full cohort can reverse the cost ranking of the paired subset", () => {
  const expensiveFallback = {
    ...cohort[1]!,
    outcomes: [{ modelId: "big", accepted: true, costUsd: 80, energyJoules: 8000 }],
  };
  const routed = [true, false].map((accepted, index) => ({
    id: "routed-" + index,
    task: { taskClass: "extract", minimumQuality: .9 },
    outcomes: [
      { modelId: "big", accepted: true, costUsd: 1, energyJoules: 100 },
      { modelId: "small", accepted, costUsd: .1, energyJoules: 20 },
    ],
  }));
  const cases = [...routed, expensiveFallback];
  const paired = evaluateTaskFitVsFixedModel(cases, benchmarks, "big");
  assert.equal(paired.fixed.costPerAcceptedUsd, 1);
  assert.equal(paired.taskFit.costPerAcceptedUsd, .2);
  const full = evaluateTaskFitWithFixedFallback(cases, benchmarks, "big");
  assert.equal(full.fixed.costPerAcceptedUsd, 82 / 3);
  assert.equal(full.taskFitWithFixedFallback.costPerAcceptedUsd, 40.1);
  assert.equal(full.taskFitCoverage, 2 / 3);
});
