import { marketAllows, type MarketGate } from "./model-market.js";
import type { RouteResult } from "./types.js";

/** Optional transport descriptor only. No execution, discovery, credentials or fallback. */
export interface SmartGatewayTarget {
  baseUrl: string;
  model: string;
  market?: MarketGate;
}
function selectedTarget<T extends SmartGatewayTarget>(
  result: RouteResult, targets: Readonly<Record<string, T>>,
): T | null {
  const selected = result?.decision?.selected;
  if (result?.status !== "selected" || !selected || !targets || !Object.hasOwn(targets, selected) || !Array.isArray(result.decision.candidates)) return null;
  const candidate = result.decision.candidates.find(c => c.id === selected);
  if (!candidate || candidate.type !== "model" || !candidate.router || candidate.router.allowed !== true ||
      candidate.router.available !== true || candidate.router.verified !== true ||
      candidate.router.filtered !== false || candidate.router.requires_confirmation !== false) return null;
  const target = targets[selected];
  if (!target || typeof target.model !== "string" || !target.model.trim()) return null;
  if (target.market && (target.market.reference !== target.model || !marketAllows(target.market))) return null;
  return target;
}

export function resolveSmartGatewayTarget(result: RouteResult, targets: Readonly<Record<string, SmartGatewayTarget>>): SmartGatewayTarget | null {
  const target = selectedTarget(result, targets);
  if (!target) return null;
  try {
    const url = new URL(target.baseUrl);
    if (url.protocol !== "http:" || !["127.0.0.1", "[::1]"].includes(url.hostname) ||
        url.username || url.password || url.search || url.hash ||
        !/^\/gw\/[a-zA-Z0-9_-]+\/v1\/?$/.test(url.pathname)) return null;
    return { baseUrl: url.href.replace(/\/$/, ""), model: target.model };
  } catch { return null; }
}

/** Explicitly configured native Magpie transport. The selected model may be a
 * named Magpie pool; its membership, quota and billing remain Magpie's job.
 * This does not verify upstream membership or grant spending authority. */
export interface MagpieTarget extends SmartGatewayTarget {
  transport: "magpie";
}
export function resolveMagpieTarget(
  result: RouteResult, targets: Readonly<Record<string, MagpieTarget>>,
): MagpieTarget | null {
  const target = selectedTarget(result, targets);
  if (!target || target.transport !== "magpie" ||
      !/^[A-Za-z0-9_.:-]+\/[A-Za-z0-9_./:@+-]+$/.test(target.model) ||
      target.model.includes("..")) return null;
  try {
    const url = new URL(target.baseUrl);
    if (url.protocol !== "http:" || !["127.0.0.1", "[::1]"].includes(url.hostname) ||
        url.username || url.password || url.search || url.hash ||
        !/^\/v1\/?$/.test(url.pathname)) return null;
    return { transport: "magpie", baseUrl: url.href.replace(/\/$/, ""), model: target.model };
  } catch { return null; }
}
