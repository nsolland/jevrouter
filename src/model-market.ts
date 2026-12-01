/** Speider official catalog evidence can only veto, never authorize a route. */
import {createHash} from "node:crypto";
import {openSync, fstatSync, readFileSync, closeSync} from "node:fs";
const urls = {nous:"https://inference-api.nousresearch.com/v1/models",openrouter:"https://openrouter.ai/api/v1/models"} as const;
export type MarketGate = {provider:keyof typeof urls; reference:string; evidence?:unknown; evidencePath?:string; freeOnly:boolean; maxInputUsdPerMillion?:number; maxOutputUsdPerMillion?:number; now?:Date};
function readMarketRows(g:Pick<MarketGate,"provider"|"evidence"|"evidencePath"|"now">): any[] | null {
  try {
    let evidence=g.evidence;
    if(g.evidencePath!==undefined) {
      if(evidence!==undefined || typeof g.evidencePath!=="string" || !g.evidencePath.startsWith("/"))return null;
      const fd=openSync(g.evidencePath,"r");
      try {const stat=fstatSync(fd);if(!stat.isFile()||stat.size>25000000)return null;
        evidence=JSON.parse(readFileSync(fd,"utf8"));
      }finally{closeSync(fd);}
    }
    const e=evidence as Record<string,unknown>;
    const now=+(g.now??new Date());
    const t=Date.parse(String(e.retrieved_at));
    if(e.schema!=="model-market-catalog.v1" || !Object.hasOwn(urls,g.provider) ||
       e.provider!==g.provider || e.source_surface_locator!==urls[g.provider] || e.authority!=="none" ||
       !Number.isFinite(now)||!Number.isFinite(t)||t>now||now-t>3600000 ||
       typeof e.raw_payload_utf8!=="string" || Buffer.byteLength(e.raw_payload_utf8)>12000000 ||
       createHash("sha256").update(e.raw_payload_utf8).digest("hex")!==e.content_digest) return null;
    const rows=JSON.parse(e.raw_payload_utf8).data;
    if(!Array.isArray(rows)||!rows.length) return null;
    const ids=new Set<string>();
    for(const row of rows) {if(!row||typeof row.id!=="string"||!row.id||ids.has(row.id)||!row.pricing||typeof row.pricing!=="object")return null;ids.add(row.id);}
    return rows;
  }catch{return null;}
}
export function marketAllows(g:MarketGate):boolean {
  try {
    const row=readMarketRows(g)?.find(r=>r.id===g.reference);
    const now=+(g.now??new Date());
    if(!row||g.reference.startsWith("~")||/contributor/i.test(g.reference+" "+String(row.name??"")))return false;
    if(row.expiration_date!==null&&row.expiration_date!==undefined) {
      const expiry=Date.parse(String(row.expiration_date)); if(!Number.isFinite(expiry)||expiry<=now)return false;
    }
    const valid=(v:unknown)=> (typeof v==="number"||typeof v==="string"&&v.trim()!=="")&&Number.isFinite(Number(v))&&Number(v)>=0;
    if(!valid(row.pricing.prompt)||!valid(row.pricing.completion))return false;
    const input=Number(row.pricing.prompt)*1000000,output=Number(row.pricing.completion)*1000000;
    if(g.freeOnly===true) return input===0&&output===0;
    if(g.freeOnly!==false)return false;
    return valid(g.maxInputUsdPerMillion)&&valid(g.maxOutputUsdPerMillion)&&input<=g.maxInputUsdPerMillion!&&output<=g.maxOutputUsdPerMillion!;
  }catch{return false;}
}


/** Exact, non-promotional free model variants, never generic or paid aliases.
 * Reject paid extras as well as paid tokens. This is evidence, not a quota claim. */
export function freeMarketModels(g:Pick<MarketGate,"provider"|"evidence"|"evidencePath"|"now">): string[] {
  const rows=readMarketRows(g);
  if(!rows) return [];
  const now=+(g.now??new Date());
  return rows.filter(row=>{
    if(!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.:-]+:free$/.test(row.id) || /contributor/i.test(row.id+" "+String(row.name??"")))return false;
    if(row.expiration_date!=null && (!Number.isFinite(Date.parse(String(row.expiration_date))) || Date.parse(String(row.expiration_date))<=now))return false;
    const zero=(v:unknown)=> (typeof v==="number"||typeof v==="string"&&v.trim()!=="")&&Number(v)===0;
    return zero(row.pricing.prompt)&&zero(row.pricing.completion)&&Object.values(row.pricing).every(zero) &&
      (!Array.isArray(row.architecture?.input_modalities)||row.architecture.input_modalities.includes("text")) &&
      (!Array.isArray(row.architecture?.output_modalities)||row.architecture.output_modalities.includes("text"));
  }).map(row=>row.id);
}
