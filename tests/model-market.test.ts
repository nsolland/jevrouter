import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {marketAllows} from "../src/model-market.js";
const now=new Date("2026-12-01T10:00:00Z");
function gate(rows:object[], at=now.toISOString()){
 const raw=JSON.stringify({data:rows});
 return {provider:"nous" as const,reference:"m:free",freeOnly:true,now,evidence:{schema:"model-market-catalog.v1",provider:"nous",source_surface_locator:"https://inference-api.nousresearch.com/v1/models",authority:"none",retrieved_at:at,raw_payload_utf8:raw,content_digest:createHash("sha256").update(raw).digest("hex")}};
}
const free={id:"m:free",pricing:{prompt:"0",completion:"0"}};
test("fresh free catalog is a veto-only pass",()=>assert.equal(marketAllows(gate([free])),true));
test("removed, paid, stale, expired, invalid prices and duplicate entries veto",()=>{
 for(const g of [gate([{...free,id:"other"}]),gate([{...free,pricing:{prompt:"0.01",completion:"0"}}]),gate([free],"2026-12-01T08:00:00Z"),gate([{...free,expiration_date:"2026-11-30"}]),gate([{...free,pricing:{prompt:"",completion:"0"}}]),gate([free,free])])assert.equal(marketAllows(g),false);
});
test("modified raw payload vetoes",()=>{const g=gate([free]);g.evidence.raw_payload_utf8+=" ";assert.equal(marketAllows(g),false);});

test("paid market evidence cannot pass without explicit price ceilings",()=>{
 const g=gate([{...free,pricing:{prompt:"0.000001",completion:"0.000002"}}]);
 assert.equal(marketAllows({...g,freeOnly:false}),false);
 assert.equal(marketAllows({...g,freeOnly:false,maxInputUsdPerMillion:1,maxOutputUsdPerMillion:2}),true);
 assert.equal(marketAllows({...g,freeOnly:false,maxInputUsdPerMillion:0.5,maxOutputUsdPerMillion:2}),false);
});
