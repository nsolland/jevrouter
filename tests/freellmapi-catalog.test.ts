import {test} from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,sign} from "node:crypto";
import {parseFreeLlmCatalog,discoverFreeLlmCatalog} from "../src/freellmapi-catalog.js";
const now = new Date("2026-12-01T10:00:00Z");
const pair = generateKeyPairSync("ed25519");
const key = pair.publicKey.export({type:"spki",format:"pem"}).toString();
const model = {platform:"provider",modelId:"model",enabled:true};
function fixture(patch: object = {}) {
 const bytes = Buffer.from(JSON.stringify({tier:"monthly",generatedAt:now.toISOString(),models:[model,model,{...model,modelId:"disabled",enabled:false},{...model,modelId:"image",modality:"image"}],...patch}));
 return {bytes,signature:sign(null,bytes,pair.privateKey).toString("base64")};
}
test("signed catalog yields deduplicated inert discovery leads",()=>{
 const {bytes,signature}=fixture(); const result=parseFreeLlmCatalog(bytes,signature,now,key);
 assert.equal(result.length,1); assert.equal(result[0]?.reference,"provider/model"); assert.equal(result[0]?.authority,"none"); assert.equal(result[0]?.advertised,"free_or_trial_unverified");
});
test("rejects tampering, stale or future data and nonpublic tier",()=>{
 const {bytes,signature}=fixture(); assert.throws(()=>parseFreeLlmCatalog(Buffer.concat([bytes,Buffer.from(" ")]),signature,now,key));
 for(const patch of [{generatedAt:"2026-01-01"},{generatedAt:"2027-01-01"},{tier:"live"}]) {const f=fixture(patch); assert.throws(()=>parseFreeLlmCatalog(f.bytes,f.signature,now,key));}
});
test("source outage and unsigned responses fail closed",async()=>{
 for(const f of [async()=>new Response("",{status:503}),async()=>new Response("{}")]) assert.equal((await discoverFreeLlmCatalog(f,now)).status,"unavailable");
});
