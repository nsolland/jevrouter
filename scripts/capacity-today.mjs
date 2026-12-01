import {readFile} from 'node:fs/promises';
import {discoverCapacityLeads,extractOmniCatalog,omniRouteLeads,rankCapacity} from '../dist/capacity-scout.js';
const base=new URL('../data/upstream/omniroute/',import.meta.url);
const catalog=JSON.parse(await readFile(new URL('catalog.json',base),'utf8'));
const ledger=JSON.parse(await readFile(new URL('free-catalog-evidence.json',base),'utf8'));
const now=new Date();
const eligible=extractOmniCatalog(catalog);
const evidence=omniRouteLeads(ledger,catalog.revision,now);
const allowed=new Set(eligible.map(x=>x.reference));
const candidates=evidence.filter(x=>allowed.has(x.reference));
const report=await discoverCapacityLeads(fetch,now);
const counts={};for(const l of report.leads)counts[l.kind]=(counts[l.kind]??0)+1;
let qualified=[];
if(process.argv[2]){const input=JSON.parse(await readFile(process.argv[2],'utf8'));qualified=rankCapacity(input.capacity,input.request,now);}
console.log(JSON.stringify({asOf:now.toISOString(),sources:report.sources,leadCounts:counts,catalogCandidates:eligible.length,documentedCandidates:candidates.length,opportunities:candidates.slice(0,12).map(x=>({model:x.reference,source:x.offerUrl,checked:x.observedAt,status:'requires_account_verification'})),qualified:qualified.map(x=>({id:x.id,provider:x.provider,route:x.route,quality:x.quality,maxCostUsd:x.maxCostUsd})),executionAuthority:'none',nextAction:qualified.length?'Use the selected connection through an independently authorized execution adapter':'Verify account quota, hard stop, terms, privacy and task quality before routing'},null,2));
