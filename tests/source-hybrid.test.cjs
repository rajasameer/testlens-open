'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {indexSource}=require('../source-evidence.cjs');
const {requestForHybrid,reviewHybrid}=require('../source-hybrid.cjs');
const {requestFor,review}=require('../source-review.cjs');
const source=`import { test as scenario, expect as check } from '@playwright/test';
import { verifyRemote } from './external-helper';
function visible(id) { check(id).toBe('fixed'); }
function neverCalled() { check(1).toBe(1); }
scenario('a valid check', async ({page}) => {
  await page.goto('/audit');
  // check(fake).toBe(true)
  const message = "check(pretend).toBe(true)";
  await scenario.step('nested step', async () => {
    await check(page.getByText('ready')).not.toBeHidden();
  });
  check(1).toBe(1); await page.click('#button');
  await visible('fixed');
  await verifyRemote(page);
  const deferred = () => { check('unscheduled').toBe('unscheduled'); };
});
scenario.skip('disabled', () => { check('disabled').toBe('disabled'); });
scenario('shadowed', (check) => { check('fake').toBe('fake'); });
scenario('local shadow', () => { const visible=()=>{}; visible(); });
`;
function input(s=source){return {repository:'local/synthetic',revision:'dev',requirements:[{id:'R1',text:'verify expected status'}],files:[{path:'fixture.spec.ts',lines:s.split('\n').map((s,i)=>[i+1,s])}]};}
const cit=(quote,i=input())=>{const line=i.files[0].lines.find(([n,s])=>s.includes(quote))?.[0];assert.ok(line,quote);return {path:'fixture.spec.ts',line,quote};};
const answer=(citations,status='assertion_present')=>({rows:[{id:'R1',status,explanation:'model claim',proposed_assertion:'inspect expected result',citations}]});
const verdict=(quotes,status='assertion_present',i=input())=>reviewHybrid(i,answer(quotes.map(q=>cit(q,i)),status)).rows[0];
test('indexes named aliases, test.step and negation without executing source',()=>{
  const a=indexSource(input());assert.equal(a.files[0].parse,'ok');
  const t=a.files[0].tests[0];assert.equal(t.assertions.length,2);
  assert.equal(t.assertions[0].matcher,'toBeHidden');assert.equal(t.assertions[0].negated,true);
  assert.equal(t.linked_helpers.length,1);assert.equal(t.linked_helpers[0].name,'visible');
  assert.deepEqual(t.unresolved_calls.map(x=>x.name),['verifyRemote']);
});
test('unexecuted helpers, comments, strings, skipped tests and shadowed imports are not indexed as supporting matchers',()=>{
  const t=indexSource(input()).files[0].tests;
  assert.equal(t.length,4);assert.equal(t[1].modifier,'skip');assert.equal(t[1].assertions.length,0);
  assert.equal(t[2].assertions.length,0);assert.equal(t[3].linked_helpers.length,0);
  assert.equal(t[0].assertions.some(x=>x.expression.includes('unscheduled')),false);
});
test('literal checker alone passes a source comment; hybrid gate defers unsupported positive',()=>{
  const i=input(),a=answer([cit('check(fake).toBe(true)',i)]);
  assert.equal(review(i,a).rows[0].status,'assertion_present');
  const r=reviewHybrid(i,a).rows[0];assert.equal(r.status,'uncertain');assert.equal(r.structural_gate,'rejected');
  assert.equal(r.model_status,'assertion_present');assert.deepEqual(r.validation_issues,['matcher_link_not_established']);
});
test('quoted string does not become assertion evidence',()=>assert.equal(verdict(['check(pretend).toBe(true)']).status,'uncertain'));
test('action on same line as assertion is not positive evidence',()=>assert.equal(verdict(["page.click('#button')"]).status,'uncertain'));
test('valid direct syntax supports positive without asserting semantics',()=>{
  const r=verdict(["check(page.getByText('ready')).not.toBeHidden()"]);
  assert.equal(r.status,'assertion_present');assert.equal(r.support[0].kind,'direct_matcher');assert.equal(r.support[0].assertion.negated,true);
});
test('local helper needs both call and matcher, never uncalled matching text',()=>{
  const body="check(id).toBe('fixed')",call="visible('fixed')";
  assert.equal(verdict([body]).status,'uncertain');
  assert.equal(verdict([call]).status,'uncertain');
  const r=verdict([call,body]);assert.equal(r.structural_support,'syntax_supported');
  assert.equal(r.support[0].kind,'linked_local_helper');
  const t=indexSource(input()).files[0].tests[0];assert.equal(t.linked_helpers[0].name,'visible');
});
test('opaque imported call is not promoted to assertion',()=>assert.equal(verdict(['verifyRemote(page)']).status,'uncertain'));
test('skip and shadowed import return uncertainty instead of positive',()=>{
  assert.equal(verdict(["check('disabled').toBe('disabled')"]).status,'uncertain');
  assert.equal(verdict(["check('fake').toBe('fake')"]).status,'uncertain');
});
test('gap and genuine uncertainty not manufactured or overridden by absence',()=>{
  assert.equal(verdict(["page.goto('/audit')"],'candidate_gap').status,'candidate_gap');
  assert.equal(verdict([],'uncertain').status,'uncertain');
});
test('parser failure is explicitly recorded, no false positive',()=>{
  const i=input("import {test,expect} from '@playwright/test';\ntest('broken', ()=> { expect(1).toBe(1);");
  assert.equal(indexSource(i).files[0].parse,'invalid');
  assert.equal(verdict(['expect(1).toBe(1)'],'assertion_present',i).status,'uncertain');
});
test('multiline assertion location correctly supports exact match',()=>{
  const i=input("import {test,expect} from '@playwright/test';\ntest('multi', async()=>{\n await expect(page.locator('#x'))\n .toHaveText('ok');\n});");
  assert.equal(verdict([".toHaveText('ok')"],'assertion_present',i).status,'assertion_present');
});
test('new request contains only derived index in addition to same raw input; prior API schema preserved',()=>{
  const i=input(),base=requestFor(i),a=requestForHybrid(i);
  const {source_evidence,...original}=JSON.parse(a.messages[1].content);
  assert.deepEqual(original,i);assert.deepEqual(source_evidence,indexSource(i));
  assert.deepEqual(a.response_format,base.response_format);assert.equal(a.model,base.model);
  assert.equal(a.max_completion_tokens,base.max_completion_tokens);
  assert.deepEqual(JSON.parse(base.messages[1].content),i);
});
test('ambiguous repeated quote on one line fails structural overlap',()=>{
  const i=input("import {test,expect} from '@playwright/test';\ntest('name',()=>{ expect(1).toBe(1); expect(1).toBe(1); });");
  assert.equal(verdict(['expect(1).toBe(1)'],'assertion_present',i).status,'uncertain');
});
test('unrecognized custom matcher stays a limitation, not proof of gap',()=>{
  const i=input("import {test,expect} from '@playwright/test';\ntest('name',()=>{ expect(1).toBeCustom(1); });");
  assert.equal(verdict(['expect(1).toBeCustom(1)'],'assertion_present',i).status,'uncertain');
});
test('existing bad citation is still rejected without replacing the original failure',()=>{
  const r=reviewHybrid(input(),answer([{path:'wrong.spec.ts',line:3,quote:'match'}])).rows[0];
  assert.equal(r.status,'uncertain');assert.deepEqual(r.validation_issues,['invalid_citation','definite_without_citation']);assert.equal(r.structural_support,'not_applicable');
});
