'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {review,loadInput,requestFor}=require('../source-review.cjs');
const input={repository:'example',revision:'fixed',requirements:[{id:'R1',text:'assert balance'}],files:[{path:'a.spec.ts',lines:[[1,'test("refund", () => {'],[2,'expect(balance).toBe(100);'],[3,'});']]}]};
const response=(citations)=>({rows:[{id:'R1',status:'assertion_present',explanation:'direct check',proposed_assertion:'retain it',citations}]});
const citation=(line,quote='expect(balance)')=>({path:'a.spec.ts',line,quote});
test('exact citation',()=>assert.equal(review(input,response([citation(2)])).rows[0].validation,'exact'));
test('off-by-one literal recovery is explicit',()=>{const r=review(input,response([citation(3)])).rows[0];assert.equal(r.validation,'corrected');assert.equal(r.citations[0].line,2);assert.equal(r.citations[0].original_line,3)});
test('missing quote downgrades the row',()=>assert.equal(review(input,response([citation(2,'not present')])).rows[0].status,'uncertain'));
test('bad file path downgrades the row',()=>assert.equal(review(input,response([{...citation(2),path:'other.spec.ts'}])).rows[0].validation,'rejected'));
test('empty citations cannot assert coverage',()=>assert.equal(review(input,response([])).rows[0].status,'uncertain'));
test('duplicate requirement rows are rejected',()=>{const a=response([citation(2)]);a.rows.push(a.rows[0]);assert.equal(review(input,a).rows[0].validation,'rejected');});
test('ambiguous nearby quote is rejected',()=>{const a=structuredClone(input);a.files[0].lines=[[1,'expect(balance)'],[2,'noop'],[3,'expect(balance)']];assert.equal(review(a,response([citation(2)])).rows[0].validation,'rejected')});
test('only explicit bounded local test source loaded',()=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'tl-source-'));try{fs.writeFileSync(path.join(d,'a.spec.ts'),'expect(balance).toBe(100);');const m=path.join(d,'manifest.json');const v={repository:'example',revision:'fixed',requirements:input.requirements,files:['a.spec.ts']};fs.writeFileSync(m,JSON.stringify(v));const i=loadInput(m);assert.equal(i.files.length,1);assert.equal(requestFor(i).store,false);v.files=['../outside.spec.ts'];fs.writeFileSync(m,JSON.stringify(v));assert.throws(()=>loadInput(m));v.files=['.env'];fs.writeFileSync(m,JSON.stringify(v));assert.throws(()=>loadInput(m));}finally{fs.rmSync(d,{recursive:true,force:true})}});
test('missing next check stays malformed; no synthetic assertion substituted as evidence',()=>{
  const a=response([citation(2)]);a.rows[0].proposed_assertion='';
  const out=review(input,a),r=out.rows[0];
  assert.equal(r.model_assessment,'malformed');assert.deepEqual(r.validation_issues,['invalid_next_check']);
  assert.equal(r.status,'uncertain');assert.equal(out.summary.usable_raw_rows,0);
  assert.equal(out.summary.final_ledger_rows,1);
});
test('null citation fails closed without throwing',()=>{
  const r=review(input,response([null,citation(2)])).rows[0];
  assert.equal(r.status,'uncertain');assert.equal(r.model_assessment,'usable');assert.ok(r.validation_issues.includes('invalid_citation'));
});
test('missing and duplicate statuses are explicit in the ledger',()=>{
  const two=structuredClone(input);two.requirements.push({id:'R2',text:'other obligation'});
  const a=response([citation(2)]);a.rows.push(a.rows[0],{id:'unknown'});
  const out=review(two,a);assert.deepEqual(out.rows.map(r=>r.model_assessment),['duplicate','missing']);
  assert.equal(out.summary.returned_unique_ids,1);assert.equal(out.summary.usable_raw_rows,0);
  assert.equal(out.summary.final_ledger_rows,2);
});
test('genuine model uncertainty distinct from malformed placeholder',()=>{
  const a=response([]);a.rows[0].status='uncertain';
  const r=review(input,a).rows[0];
  assert.equal(r.status,'uncertain');assert.equal(r.validation,'exact');assert.equal(r.model_assessment,'usable');
});
test('out-of-range line cannot be corrected into a valid citation',()=>{
  const r=review(input,response([citation(4)])).rows[0];assert.equal(r.validation,'rejected');
});
test('provider truncation, refusal and invalid JSON cannot report a completed review',()=>{
  const {inspectProvider}=require('../source-review.cjs');
  const payload=(finish_reason,content,refusal)=>({id:'resp',model:'mock-model',choices:[{finish_reason,message:{content,refusal}}]});
  assert.equal(inspectProvider(payload('length','{"rows":[]}')).status,'provider_incomplete');
  assert.equal(inspectProvider(payload('stop',null,'refused')).status,'provider_refusal');
  assert.equal(inspectProvider(payload('stop','not json')).status,'provider_invalid_json');
  assert.equal(inspectProvider(payload('stop','{}')).status,'provider_invalid_json');
  assert.equal(inspectProvider(payload('stop','{"rows":[]}')).status,'review_required');
});
test('prompt includes explicit ID/count check and nonempty next check for every status',()=>{
  const p=requestFor(input).messages[0].content;assert.match(p,/IDs and row count/);assert.match(p,/nonempty proposed_assertion/);
});
test('prompt distinguishes hidden relevant verification from speculative backend assertions',()=>{
  const p=requestFor(input).messages[0].content;
  assert.match(p,/actually invokes a relevant opaque verification helper/);
  assert.match(p,/Standard request, action and response APIs are not assertions/);
  assert.match(p,/no identified relevant opaque verification, report candidate_gap/);
});
