'use strict';
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const {loadInput,inspectProvider}=require('./source-review.cjs');
const {requestForHybrid,reviewHybrid}=require('./source-hybrid.cjs');
const {reportData,writeReports}=require('./report.cjs');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const requireThat=(ok,message)=>{if(!ok)throw Error(message);};
const save=(dir,name,data)=>fs.writeFileSync(path.join(dir,name),JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600});
function prepare(manifest){
  const input=loadInput(manifest), request=requestForHybrid(input), bytes=JSON.stringify(request);
  return {input,request,bytes,request_sha256:sha(bytes)};
}
function newDir(dir){fs.mkdirSync(dir,{mode:0o700});}
function provenance(p,model,demo=false){return {demo,repository:p.input.repository,revision:p.input.revision,model,request_sha256:p.request_sha256,files:p.input.files.map(({path,sha256})=>({path,sha256}))};}
function preview(manifest,dir){
  const p=prepare(manifest);newDir(dir);
  save(dir,'preview.json',{...provenance(p,p.request.model),input:p.input,request:p.request,notice:'Offline only; review source before uploading.'});
  return p.request_sha256;
}
function mockAnswer(p){
  function citation(text){
    const f=p.input.files[0], found=f.lines.find(([,line])=>line.includes(text));requireThat(found,'demo fixture changed');
    return {path:f.path,line:found[0],quote:text};
  }
  return {rows:[
    {id:'R1',status:'assertion_present',explanation:'The test checks the confirmation after clicking Submit.',proposed_assertion:'Retain the confirmation assertion; confirm the test uses the intended order submission context.',citations:[citation("await expect(page.getByRole('status')).toHaveText('Order created')")]},
    {id:'R2',status:'candidate_gap',explanation:'The retry is asserted to succeed, but no visible check counts orders created for the request ID.',proposed_assertion:'Query the persisted orders by request ID and assert exactly one matching order exists.',citations:[citation('expect(retry.ok()).toBeTruthy()')]},
    {id:'R3',status:'uncertain',explanation:'The actual audit verification helper is invoked, but its implementation is not included.',proposed_assertion:'Inspect verifyAuditRecord and establish that it compares the actor identity with the authenticated user.',citations:[citation('await verifyAuditRecord(page)')]}
  ]};
}
function demo(dir){
  const p=prepare(path.join(__dirname,'example','manifest.json'));newDir(dir);
  const checked=reviewHybrid(p.input,mockAnswer(p));
  writeReports(dir,reportData(provenance(p,'Offline simulated answer',true),checked));
}
async function run(manifest,dir,approval,allow,fetcher=globalThis.fetch,key=process.env.OPENAI_API_KEY){
  requireThat(allow===true && /^[a-f0-9]{64}$/.test(approval??''),'explicit upload permission and exact preview SHA-256 required');
  const p=prepare(manifest);
  requireThat(p.request_sha256===approval,'request differs from approved preview; preview again');
  requireThat(typeof key==='string'&&key.trim()&&key.trim()!=='replace_me','OPENAI_API_KEY is not configured');
  newDir(dir);
  save(dir,'input.json',{...provenance(p,p.request.model),input:p.input,request:p.request});
  let res;
  try{res=await fetcher('https://api.openai.com/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key.trim(),'Content-Type':'application/json'},body:p.bytes,signal:AbortSignal.timeout(120000)});}
  catch{save(dir,'failure.json',{status:'transport_error',notice:'No retry performed; no coverage report created.'});return false;}
  if(!res.ok){save(dir,'failure.json',{status:'api_error',http_status:res.status,request_id:res.headers?.get('x-request-id'),notice:'No retry performed; no coverage report created.'});return false;}
  let raw;
  try{raw=await res.json();}catch{save(dir,'failure.json',{status:'provider_invalid_json'});return false;}
  save(dir,'provider-response.json',raw);
  const inspected=inspectProvider(raw);
  if(inspected.status!=='review_required'){save(dir,'failure.json',{status:inspected.status});return false;}
  const checked=reviewHybrid(p.input,inspected.raw_answer);
  const prov={...provenance(p,inspected.model),response_id:inspected.response_id,usage:inspected.usage,finish_reason:inspected.finish_reason};
  writeReports(dir,reportData(prov,checked));return true;
}
const usage='Usage:\n  node testlens.cjs demo NEW_OUTPUT_DIR\n  node testlens.cjs preview MANIFEST NEW_OUTPUT_DIR\n  node testlens.cjs run MANIFEST NEW_OUTPUT_DIR --approve-request-sha256 SHA256 --allow-source-upload';
async function main(args){
  if(!args.length||args[0]==='--help'){console.log(usage);return;}
  const [mode,one,two,flag,digest,consent]=args;
  if(mode==='demo'&&args.length===2){demo(one);console.log('Illustrative offline report: '+path.join(one,'gap-report.html'));return;}
  if(mode==='preview'&&args.length===3){console.log('Request SHA-256: '+preview(one,two));return;}
  if(mode==='run'&&args.length===6&&flag==='--approve-request-sha256'&&consent==='--allow-source-upload'){
    const ok=await run(one,two,digest,true);
    if(ok)console.log('Report: '+path.join(two,'gap-report.html'));else{console.error('Review failed; inspect failure.json. No retry.');process.exitCode=2;}return;
  }
  throw Error(usage);
}
module.exports={prepare,preview,run,demo};
if(require.main===module)main(process.argv.slice(2)).catch(e=>{console.error('TestLens: '+String(e.message).replace(/sk-[\w-]+/g,'[redacted]'));process.exitCode=2;});
