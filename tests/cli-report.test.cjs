'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const {prepare,preview,run,demo}=require('../testlens.cjs');
const {html,markdown}=require('../report.cjs');
const manifest=path.resolve(__dirname,'../example/manifest.json');
const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'testlens-open-'));
function fixture(t){const d=tmp();t.after(()=>fs.rmSync(d,{force:true,recursive:true}));return d;}
function provider(rows){return {id:'example-response',model:'mock-model',usage:{total_tokens:42},choices:[{finish_reason:'stop',message:{content:JSON.stringify({rows})}}]};}
test('preview writes an exact offline request digest without making any API call',t=>{
  const d=path.join(fixture(t),'preview'),digest=preview(manifest,d),p=JSON.parse(fs.readFileSync(path.join(d,'preview.json')));
  assert.equal(digest,prepare(manifest).request_sha256);assert.equal(p.request_sha256,digest);assert.equal(p.request.store,false);
});
test('offline demo renders the three distinct outcomes with no cloud call',t=>{
  const d=path.join(fixture(t),'demo');demo(d);
  const r=JSON.parse(fs.readFileSync(path.join(d,'gap-report.json')));
  assert.equal(r.demo,true);assert.deepEqual(r.counts,{assertion_present:1,candidate_gap:1,uncertain:1});
  assert.match(fs.readFileSync(path.join(d,'gap-report.html'),'utf8'),/Offline illustrative demo/);
  assert.match(fs.readFileSync(path.join(d,'gap-report.md'),'utf8'),/exactly one matching order/);
});
test('report escapes model text and does not generate executable markup or links',t=>{
  const d=path.join(fixture(t),'demo');demo(d);
  const r=JSON.parse(fs.readFileSync(path.join(d,'gap-report.json')));
  r.rows[0].requirement='<script>alert(1)</script> ![remote](https://example.test/image)';
  assert.ok(!html(r).includes('<script>'));assert.ok(html(r).includes('&lt;script&gt;'));
  assert.ok(markdown(r).includes('&lt;script&gt;'));assert.ok(!markdown(r).includes('![remote]('));
});
test('wrong digest, missing consent and missing credential block calls and output creation',async t=>{
  const d=path.join(fixture(t),'run');let n=0;const fetcher=()=>{n++;throw Error('unexpected call')};
  const p=prepare(manifest);
  await assert.rejects(run(manifest,d,'0'.repeat(64),true,fetcher,'test-key'),/differs/);
  await assert.rejects(run(manifest,d,p.request_sha256,false,fetcher,'test-key'),/permission/);
  await assert.rejects(run(manifest,d,p.request_sha256,true,fetcher,''),/not configured/);
  assert.equal(n,0);assert.equal(fs.existsSync(d),false);
});
test('a single authorized mock request produces checked report and retains provider response',async t=>{
  const d=path.join(fixture(t),'run'),p=prepare(manifest);let calls=0;
  const fetcher=async(url,opts)=>{calls++;assert.equal(url,'https://api.openai.com/v1/chat/completions');assert.equal(opts.body,p.bytes);return {ok:true,json:async()=>provider([{id:'R2',status:'candidate_gap',explanation:'retry succeeds; no count',proposed_assertion:'assert one record',citations:[{path:'orders.spec.ts',line:15,quote:'expect(retry.ok()).toBeTruthy()'}]}])}};
  assert.equal(await run(manifest,d,p.request_sha256,true,fetcher,'test-key'),true);assert.equal(calls,1);
  const r=JSON.parse(fs.readFileSync(path.join(d,'gap-report.json')));
  assert.equal(r.rows.length,3);assert.equal(r.manual_placeholders,2);assert.equal(r.counts.candidate_gap,1);assert.equal(r.demo,false);assert.ok(fs.existsSync(path.join(d,'provider-response.json')));
  await assert.rejects(run(manifest,d,p.request_sha256,true,fetcher,'test-key'));assert.equal(calls,1);
});
test('transport and malformed provider responses fail closed without a report or retry',async t=>{
  const dir=fixture(t),p=prepare(manifest);let calls=0;
  for(const [i,fetcher] of [[0,async()=>{calls++;throw Error('transport')}],[1,async()=>{calls++;return {ok:true,json:async()=>({id:'bad',model:'mock-model',choices:[{finish_reason:'length'}]})}}]]){
    const d=path.join(dir,'run'+i);assert.equal(await run(manifest,d,p.request_sha256,true,fetcher,'test-key'),false);
    assert.ok(fs.existsSync(path.join(d,'failure.json')));assert.equal(fs.existsSync(path.join(d,'gap-report.html')),false);
  }assert.equal(calls,2);
});
