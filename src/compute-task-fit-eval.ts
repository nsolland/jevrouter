import { recommendModelsForTask, type ComputeTaskRequirement, type ModelTaskBenchmark } from "./compute-task-fit.js";

export interface TaskFitEvaluationCase {
  id: string;
  task: ComputeTaskRequirement;
  /** Outcome measurements on the same frozen task, including failed attempts. */
  outcomes: { modelId: string; accepted: boolean; costUsd: number; energyJoules: number }[];
}

export interface TaskFitArmResult {
  completed: number;
  totalCostUsd: number;
  totalEnergyJoules: number;
  costPerAcceptedUsd: number | null;
  joulesPerAccepted: number | null;
}

/** Offline paired replay; the chosen model MUST have an observed outcome for each case. */
export function evaluateTaskFitVsFixedModel(cases: readonly TaskFitEvaluationCase[], benchmarks: readonly ModelTaskBenchmark[], fixedModelId: string) {
  validateCases(cases, fixedModelId);
  const fixed = { completed: 0, totalCostUsd: 0, totalEnergyJoules: 0 };
  const routed = { completed: 0, totalCostUsd: 0, totalEnergyJoules: 0 };
  let abstentions = 0;
  for (const item of cases) {
    const choice = recommendModelsForTask(item.task, benchmarks);
    if (choice.status !== "candidate") { abstentions++; continue; }
    const chosenId = choice.candidates[0]!.modelId;
    for (const [arm, modelId] of [[fixed, fixedModelId], [routed, chosenId]] as const) {
      recordOutcome(arm, item, modelId);
    }
  }
  return { kind: "paired_offline_replay" as const, evaluatedCases: cases.length - abstentions,
    abstentions, fixed: finish(fixed), taskFit: finish(routed), executionAuthority: false };
}

type Totals = Pick<TaskFitArmResult, "completed" | "totalCostUsd" | "totalEnergyJoules">;

function validateCases(cases: readonly TaskFitEvaluationCase[], fixedModelId: string): void {
  if (!cases.length || !fixedModelId.trim() || new Set(cases.map(c => c.id)).size !== cases.length || cases.some(c => !c.id.trim())) {
    throw new Error("non-empty unique cases and fixed model are required");
  }
}

function recordOutcome(arm: Totals, item: TaskFitEvaluationCase, modelId: string): void {
  const found = item.outcomes.filter(o => o.modelId === modelId);
  if (found.length !== 1) throw new Error(`missing or duplicate paired outcome: ${item.id}/${modelId}`);
  const observation = found[0]!;
  if (![observation.costUsd, observation.energyJoules].every(v => Number.isFinite(v) && v >= 0)) {
    throw new Error(`invalid measured cost or energy: ${item.id}/${modelId}`);
  }
  arm.completed += Number(observation.accepted);
  arm.totalCostUsd += observation.costUsd;
  arm.totalEnergyJoules += observation.energyJoules;
}

function finish(arm: Totals): TaskFitArmResult {
  return {
    ...arm,
    costPerAcceptedUsd: arm.completed ? arm.totalCostUsd / arm.completed : null,
    joulesPerAccepted: arm.completed ? arm.totalEnergyJoules / arm.completed : null,
  };
}


/**
 * Full-cohort offline replay. The fixed model is the preselected baseline and
 * hypothetical fallback, attempted once only when task-fit abstains, never
 * after a routed failure. Its observed outcomes do not establish eligibility,
 * authorization or feasible fallback in production.
 */
export function evaluateTaskFitWithFixedFallback(
  cases: readonly TaskFitEvaluationCase[],
  benchmarks: readonly ModelTaskBenchmark[],
  fixedModelId: string,
) {
  validateCases(cases, fixedModelId);
  const fixed = { completed: 0, totalCostUsd: 0, totalEnergyJoules: 0 };
  const policy = { ...fixed };
  let abstentions = 0;
  for (const item of cases) {
    const choice = recommendModelsForTask(item.task, benchmarks);
    if (choice.status === "abstain") abstentions++;
    const selected = choice.status === "candidate" ? choice.candidates[0]!.modelId : fixedModelId;
    recordOutcome(fixed, item, fixedModelId);
    recordOutcome(policy, item, selected);
  }
  return {
    kind: "full_cohort_offline_replay" as const,
    evaluatedCases: cases.length,
    abstentions,
    taskFitCoverage: (cases.length - abstentions) / cases.length,
    fixed: finish(fixed),
    taskFitWithFixedFallback: finish(policy),
    executionAuthority: false,
  };
}
