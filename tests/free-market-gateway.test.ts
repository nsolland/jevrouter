import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createServer} from "node:http";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {freeMarketModels} from "../src/model-market.js";
import {SmartGateway,parseGatewayConfig,startSmartGateway} from "../src/smartgateway-server.js";

const free={id:"vendor/model:free",pricing:{prompt:"0",completion:"0"}};
function evidence(rows:object[], at=new Date().toISOString()){
 const raw=JSON.stringify({data:rows});
 return {schema:"model-market-catalog.v1",provider:"nous",source_surface_locator:"https://inference-api.nousresearch.com/v1/models",authority:"none",retrieved_at:at,raw_payload_utf8:raw,content_digest:createHash("sha256").update(raw).digest("hex")};
}
test("free catalog excludes paid extras, aliases, expired and non-text models",()=>{
 const rows=[free,{id:"vendor/paid",pricing:free.pricing},{id:"vendor/extra:free",pricing:{...free.pricing,request:"0.01"}},{id:"vendor/old:free",pricing:free.pricing,expiration_date:"2020-01-01"},{id:"vendor/audio:free",pricing:free.pricing,architecture:{output_modalities:["audio"]}}];
 assert.deepEqual(freeMarketModels({provider:"nous",evidence:evidence(rows)}),[free.id]);
 assert.deepEqual(freeMarketModels({provider:"nous",evidence:evidence(rows,"2020-01-01")}),[]);
 assert.deepEqual(freeMarketModels({provider:"nous",evidence:evidence([free,free])}),[]);
});
test("free pool guards each call against current evidence, preserves model, and excludes paid features",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"jev-free-"));
 const path=join(dir,"catalog.json");
 let calls=0;
 let model="";
 const server=createServer(async(req,res)=>{
  calls++;const chunks=[];for await(const c of req)chunks.push(c);
  const b=JSON.parse(Buffer.concat(chunks).toString()); model=b.model;
  res.setHeader("content-type","application/json");
  res.end(JSON.stringify({choices:[{message:{content:"test"}}],usage:{prompt_tokens:1,completion_tokens:1}}));
 });
 await new Promise<void>(r=>server.listen(0,"127.0.0.1",r));
 const port=(server.address() as {port:number}).port;
 const gw=new SmartGateway(parseGatewayConfig({schema:"smartgateway.config.v1",upstreams:{pool:{model:"free-market",baseUrl:`http://127.0.0.1:${port}/v1`,route:"FREE",maxCostUsd:0,freeMarket:{provider:"nous",evidencePath:path}}}}));
 const handle=await startSmartGateway(gw,{port:0});
 try{
  await writeFile(path,JSON.stringify(evidence([free])));
  const base=handle.url+"/gw/pool/v1";
  assert.deepEqual((await (await fetch(base+"/models")).json()).data.map((x:any)=>x.id),[free.id]);
  const body={model:free.id,messages:[{role:"user",content:"test"}],stream:false};
  const send=(b:object)=>fetch(base+"/chat/completions",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(b)});
  assert.equal((await send(body)).status,200);
  assert.equal(model,free.id);assert.equal(calls,1);
  for(const extra of [{model:"vendor/paid"},{plugins:[{id:"web"}]},{tools:[{type:"web_search"}]},{stream:true},{messages:[{role:"user",content:[{type:"image_url",image_url:{url:"https://example.com"}}]}]}]){
    assert.ok((await send({...body,...extra})).status>=400);
  }
  await writeFile(path,JSON.stringify(evidence([{...free,pricing:{prompt:"1",completion:"0"}}])));
  assert.equal((await send(body)).status,403);
  assert.equal(calls,1);
  assert.deepEqual((await (await fetch(base+"/models")).json()).data,[]);
 }finally{await handle.close();await new Promise<void>(r=>server.close(()=>r()));await rm(dir,{recursive:true,force:true});}
});
