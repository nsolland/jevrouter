import { createHash, verify } from "node:crypto";
export interface FreeLlmCapacityLead {
 source: "freellmapi"; reference: string; sourceUrl: string; upstreamRevision: string;
 observedAt: string; kind: "model"; advertised: "free_or_trial_unverified";
 status: "discovered"; authority: "none";
}

const sourceUrl = "https://api.freellmapi.co/v1/latest";
const upstreamRevision = "5a3abac8b4286cdfdc6dd53f1b99290cc804be2d";
// Public Ed25519 verification key from upstream server/src/services/catalog-sync.ts.
const publicKey = "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAq9yv4+3EeyMHKsfVYBhkcz1lYgIXSUeHNnN6tNgYX3k=\n-----END PUBLIC KEY-----\n";
export function parseFreeLlmCatalog(bytes: Buffer, signature: string, now: Date, key = publicKey): FreeLlmCapacityLead[] {
  if (bytes.length > 2_000_000 || !/^[A-Za-z0-9+/]{86}==$/.test(signature) || !verify(null, bytes, key, Buffer.from(signature, "base64"))) throw new Error("invalid catalog signature");
  const payload = JSON.parse(bytes.toString("utf8"));
  const time = Date.parse(payload.generatedAt);
  if (payload.tier !== "monthly" || !Array.isArray(payload.models) || !Number.isFinite(time) || time > +now || +now-time > 60*86400000) throw new Error("invalid or stale catalog");
  const seen = new Set<string>();
  const leads: FreeLlmCapacityLead[] = [];
  for (const row of payload.models) {
    if (!row || row.enabled !== true || (row.modality != null && row.modality !== "text") || typeof row.platform !== "string" || typeof row.modelId !== "string" || !row.platform.trim() || !row.modelId.trim() || row.platform.length > 100 || row.modelId.length > 250) continue;
    const reference = row.platform + "/" + row.modelId;
    if (seen.has(reference)) continue;
    seen.add(reference);
    leads.push({source:"freellmapi", reference, sourceUrl, upstreamRevision, observedAt:new Date(time).toISOString(),kind:"model",advertised:"free_or_trial_unverified",status:"discovered",authority:"none"});
  }
  return leads;
}
export async function discoverFreeLlmCatalog(fetcher: typeof fetch = fetch, now = new Date(), timeoutMs = 12000) {
  try {
    const response = await fetcher(sourceUrl, {redirect:"error",signal:AbortSignal.timeout(timeoutMs)});
    if (!response.ok || !response.body) throw new Error("catalog unavailable");
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = []; let size = 0;
    try { for (;;) { const part = await reader.read(); if (part.done) break; size += part.value.length; if(size > 2_000_000) throw new Error("catalog too large"); chunks.push(part.value); } }
    finally { await reader.cancel(); }
    const bytes = Buffer.concat(chunks);
    const leads = parseFreeLlmCatalog(bytes,response.headers.get("x-catalog-signature")??"",now);
    return {source:"freellmapi",status:"ok" as const,records:leads.length,digest:createHash("sha256").update(bytes).digest("hex"),leads};
  } catch { return {source:"freellmapi",status:"unavailable" as const,records:0,leads:[]}; }
}
