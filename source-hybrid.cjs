'use strict';
// Experimental source-review arm. Leaves prior requests and checker unchanged.
const {indexSource,supportFor}=require('./source-evidence.cjs');
const MAX_INDEX_BYTES=64*1024;
function requestForHybrid(input,model){
  const {requestFor}=require('./source-review.cjs');
  const index=indexSource(input),encoded=JSON.stringify(index);
  if(Buffer.byteLength(encoded,'utf8')>MAX_INDEX_BYTES)throw Error('Derived evidence index exceeds 64 KiB; narrow the explicitly selected test source.');
  const body=requestFor(input,model);
  body.messages[0].content+=' Use the deterministic source_evidence index in the input as a supplementary syntax map, not an oracle. The raw source is authoritative. For assertion_present cite an actual matcher in a relevant test; if using a linked local helper, cite both the call in the relevant test and the matcher in its visible helper body. Keep test identity, order, expected value, negation and every obligation in view. A listed imported call is only an actual invocation with unseen implementation, not an assertion; assess relevance from source. No matcher in the index is not proof of absence (unsupported patterns or parsing failures are possible). Never treat a skipped, fixme or expected-failure test as affirmative evidence.';
  body.messages[1].content=JSON.stringify({...input,source_evidence:index});
  return body;
}
function reviewHybrid(input,answer){
  const {review}=require('./source-review.cjs');
  const checked=review(input,answer),index=indexSource(input);
  let rejected=0;
  const rows=checked.rows.map(r=>{
    if(r.status!=='assertion_present'||r.validation==='rejected')return {...r,structural_support:'not_applicable'};
    const support=supportFor(input,index,r.citations);
    if(support.length)return {...r,structural_support:'syntax_supported',support};
    rejected++;
    return {...r,status:'uncertain',explanation:'The cited source did not identify a supported assertion occurrence in a recognized test (or a cited invocation plus its visible local helper assertion). Inspect unsupported syntax, missing helpers, and semantic relevance manually.',
      proposed_assertion:'Locate and cite the actual observable check and relevant test or helper invocation.',
      structural_support:'not_established',structural_gate:'rejected',
      validation:'rejected',validation_issues:[...r.validation_issues,'matcher_link_not_established']};
  });
  const counts={assertion_present:0,candidate_gap:0,uncertain:0};
  for(const r of rows)counts[r.status]++;
  return {...checked,rows,summary:{...checked.summary,counts,structural_rejected_rows:rejected},
    source_evidence:index,limitations:[...checked.limitations,...index.limitations,
      'The structural gate only rejects unsupported positive claims; it does not prove semantic correctness, convert uncertainty to a gap, or prove absence of assertions.']};
}
module.exports={requestForHybrid,reviewHybrid};
