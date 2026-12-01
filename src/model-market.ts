/** Speider official catalog evidence can only veto, never authorize a route. */
import {createHash} from "node:crypto";
const urls = {nous:"https://inference-api.nousresearch.com/v1/models",openrouter:"https://openrouter.ai/api/v1/models"} as const;
export type MarketGate = {provider:keyof typeof urls; reference:string; evidence:unknown; freeOnly:boolean; now?:Date};
export function marketAllows(g:MarketGate):boolean {
  try {
    const e=g.evidence as Record<string,unknown>;
    const now=+(g.now??new Date());
    const t=Date.parse(String(e.retrieved_at));
    if(e.schema!=="model-market-catalog.v1" || !Object.hasOwn(urls,g.provider) ||
       e.provider!==g.provider || e.source_surface_locator!==urls[g.provider] || e.authority!=="none" ||
       !Number.isFinite(now)||!Number.isFinite(t)||t>now||now-t>3600000 ||
       typeof e.raw_payload_utf8!=="string" || Buffer.byteLength(e.raw_payload_utf8)>12000000 ||
       createHash("sha256").update(e.raw_payload_utf8).digest("hex")!==e.content_digest) return false;
    const rows=JSON.parse(e.raw_payload_utf8).data;
    if(!Array.isArray(rows)||!rows.length) return false;
    const ids=new Set<string>();
    for(const row of rows) {if(!row||typeof row.id!=="string"||!row.id||ids.has(row.id)||!row.pricing||typeof row.pricing!=="object")return false;ids.add(row.id);}
    const row=rows.find(r=>r.id===g.reference);
    if(!row||g.reference.startsWith("~")||/contributor/i.test(g.reference+" "+String(row.name??"")))return false;
    if(row.expiration_date!==null&&row.expiration_date!==undefined) {
      const expiry=Date.parse(String(row.expiration_date)); if(!Number.isFinite(expiry)||expiry<=now)return false;
    }
    const valid=(v:unknown)=> (typeof v==="number"||typeof v==="string"&&v.trim()!=="")&&Number.isFinite(Number(v))&&Number(v)>=0;
    if(!valid(row.pricing.prompt)||!valid(row.pricing.completion))return false;
    return !g.freeOnly || (Number(row.pricing.prompt)===0&&Number(row.pricing.completion)===0);
  }catch{return false;}
}
