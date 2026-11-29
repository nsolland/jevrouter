import type { RouteResult } from "./types.js";

/** Optional transport descriptor only. No execution, discovery, credentials or fallback. */
export interface SmartGatewayTarget {
  baseUrl: string;
  model: string;
}
export function resolveSmartGatewayTarget(
  result: RouteResult,
  targets: Readonly<Record<string, SmartGatewayTarget>>,
): SmartGatewayTarget | null {
  const selected = result.decision.selected;
  if (result.status !== "selected" || !selected || !Object.hasOwn(targets, selected)) return null;
  const candidate = result.decision.candidates.find(c => c.id === selected);
  if (!candidate || candidate.type !== "model" || !candidate.router.allowed ||
      !candidate.router.available || !candidate.router.verified ||
      candidate.router.filtered || candidate.router.requires_confirmation) return null;
  const target = targets[selected];
  if (!target || typeof target.model !== "string" || !target.model.trim()) return null;
  try {
    const url = new URL(target.baseUrl);
    if (url.protocol !== "http:" || !["127.0.0.1", "[::1]"].includes(url.hostname) ||
        url.username || url.password || url.search || url.hash ||
        !/^\/gw\/[a-zA-Z0-9_-]+\/v1\/?$/.test(url.pathname)) return null;
    return { baseUrl: url.href.replace(/\/$/, ""), model: target.model };
  } catch { return null; }
}
