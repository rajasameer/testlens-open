'use strict';
const fs = require('node:fs'), path = require('node:path');
const LABELS = { assertion_present: 'Assertion present', candidate_gap: 'Candidate gap', uncertain: 'Uncertain' };
const h = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const md = v => String(v ?? '').replace(/[\\`*_{}\[\]()#+\-.!|~]/g, c => '\\'+c).replace(/\r?\n/g, ' ').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
function reportData(provenance, checked) {
  return {
    ...provenance,
    scope_warning:'Selected source only. No target code executed. Candidate gaps need verification against the wider suite; assertion present is not proof of runtime correctness.',
    counts: checked.summary.counts,
    returned_ids: checked.summary.returned_unique_ids,
    usable_assessments: checked.summary.usable_raw_rows,
    manual_placeholders: checked.summary.missing_duplicate_malformed_rows,
    structural_rejections: checked.summary.structural_rejected_rows,
    requested: checked.summary.requested_rows, rows:checked.rows, warnings:checked.warnings, limitations:checked.limitations
  };
}
function markdown(r) {
  const out=['# TestLens coverage gap report','',r.demo?'**Offline illustrative demo — simulated model suggestions, not live results.**':'**Live model analysis — human review required.**','',
    'Repository: '+md(r.repository),'Revision: '+md(r.revision),'Model: '+md(r.model),'Request SHA-256: '+md(r.request_sha256),'',
    r.scope_warning,'','## Coverage review summary','',
    '| Classification | Count |','|---|---:|',...Object.entries(LABELS).map(([key,label])=>'| '+label+' | '+r.counts[key]+' |'),'',
    'Requested: '+r.requested+'; usable model assessments: '+r.usable_assessments+'; missing/malformed placeholders: '+r.manual_placeholders+'.','',
    '## Requirement assessments',''];
  for(const status of ['candidate_gap','uncertain','assertion_present']){
    out.push('### '+LABELS[status],'');
    for(const row of r.rows.filter(x=>x.status===status)){
      out.push('#### '+md(row.id)+' — '+md(row.requirement),'','**Assessment:** '+md(row.explanation),'','**Recommended next check:** '+md(row.proposed_assertion),'','**Evidence validation:** '+md(row.validation)+(row.structural_support?' / '+md(row.structural_support):''),'');
      if(row.validation_issues?.length)out.push('Validation issues: '+md(row.validation_issues.join(', ')),'');
      if(row.citations.length){
        out.push('Source evidence:','');
        for(const c of row.citations)out.push('- '+md(c.path)+':'+c.line+' ('+md(c.validation)+') — '+md(c.quote));
      }else out.push('No validated source references.');
      out.push('');
    }
  }
  out.push('## Limitations','',...r.limitations.map(x=>'- '+md(x)),'','');
  return out.join('\n');
}
function html(r) {
  const cards=Object.entries(LABELS).map(([k,label])=>'<div class="count '+k+'"><span>'+h(label)+'</span><strong>'+r.counts[k]+'</strong></div>').join('');
  const sections=['candidate_gap','uncertain','assertion_present'].map(status=>'<section><h2>'+LABELS[status]+'</h2>'+ (r.rows.filter(x=>x.status===status).map(row=>`
<article><div class="rowhead"><span class="id">${h(row.id)}</span><span class="tag ${status}">${LABELS[status]}</span></div>
<h3>${h(row.requirement)}</h3><dl><dt>Assessment</dt><dd>${h(row.explanation)}</dd>
<dt>Recommended next check</dt><dd>${h(row.proposed_assertion)}</dd>
<dt>Evidence validation</dt><dd>${h(row.validation)}${row.structural_support?' / '+h(row.structural_support):''}${row.validation_issues?.length?' — '+h(row.validation_issues.join(', ')):''}</dd></dl>
<details open><summary>Source evidence (${row.citations.length})</summary>${row.citations.length?row.citations.map(c=>'<div class="evidence"><span>'+h(c.path)+':'+c.line+' · '+h(c.validation)+'</span><pre>'+h(c.quote)+'</pre></div>').join(''):'<p>No validated source references.</p>'}</details></article>`).join('')||'<p class="empty">No assessments in this category.</p>')+'</section>').join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>TestLens coverage gap report</title><style>
:root{color-scheme:light;--ink:#17242c;--muted:#536570;--line:#dbe3e5;--surface:#fff;--accent:#086d66}
*{box-sizing:border-box}body{margin:0;background:#f5f7f6;color:var(--ink);font:16px/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}main{max-width:1000px;padding:40px 28px 64px;margin:auto}header{border-top:5px solid var(--accent);padding-top:20px}h1{margin:0;font-size:32px;letter-spacing:-.04em;line-height:1.2}h2{font-size:21px;margin:32px 0 12px}h3{font-size:18px;margin:12px 0 14px;line-height:1.4}.meta{font-size:13px;color:var(--muted);overflow-wrap:anywhere}.notice{border-left:3px solid var(--accent);padding:12px 16px;background:#e7f2ef;margin:22px 0}.counts{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.count{border:1px solid var(--line);border-radius:10px;background:white;padding:17px}.count span{font-size:14px;font-weight:600}.count strong{display:block;font-size:34px;line-height:1.1;margin-top:8px}.candidate_gap{color:#a13d23}.assertion_present{color:#146b52}.uncertain{color:#85630a}.scope{font-size:14px;color:var(--muted)}article{background:white;border:1px solid var(--line);border-radius:10px;padding:20px;margin-bottom:12px;break-inside:avoid}.rowhead{display:flex;align-items:center;justify-content:space-between;gap:14px}.id{font-size:13px;font-weight:700;color:var(--muted)}.tag{font-size:13px;border:1px solid currentColor;border-radius:4px;padding:3px 7px;white-space:nowrap}dl{margin:0}dt{font-weight:700;font-size:13px;margin-top:12px;color:var(--muted)}dd{margin:3px 0 0}details{border-top:1px solid var(--line);margin-top:18px;padding-top:12px}summary{font-weight:600;font-size:14px;cursor:pointer}.evidence{margin:10px 0;font-size:12px;color:var(--muted);overflow-wrap:anywhere}pre{background:#f0f3f3;margin:5px 0 0;padding:9px;border-radius:5px;color:var(--ink);white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.5 ui-monospace,monospace}.empty{color:var(--muted)}footer{font-size:13px;color:var(--muted);border-top:1px solid var(--line);margin-top:28px;padding-top:12px} @media(max-width:550px){main{padding:24px 15px}h1{font-size:25px}.count{padding:10px}.count span{font-size:12px}.count strong{font-size:27px}.tag{white-space:normal}article{padding:14px}}@media print{body{background:white}main{padding:0}}
</style></head><body><main><header><h1>TestLens coverage gap report</h1><p class="meta">${h(r.repository)} · ${h(r.revision)} · ${h(r.model)}</p></header><div class="notice"><strong>${r.demo?'Offline illustrative demo — simulated model suggestions':'Live model analysis — human review required'}</strong><p>${h(r.scope_warning)}</p></div><div class="counts">${cards}</div><p class="scope">${r.requested} requirements · ${r.usable_assessments} usable model assessments · ${r.manual_placeholders} missing/malformed placeholders</p>${sections}<footer><p>Request SHA-256: <span class="meta">${h(r.request_sha256)}</span></p><ul>${r.limitations.map(x=>'<li>'+h(x)+'</li>').join('')}</ul></footer></main></body></html>`;
}
function writeReports(dir,r){
  fs.writeFileSync(path.join(dir,'gap-report.json'),JSON.stringify(r,null,2)+'\n',{flag:'wx',mode:0o600});
  fs.writeFileSync(path.join(dir,'gap-report.md'),markdown(r),{flag:'wx',mode:0o600});
  fs.writeFileSync(path.join(dir,'gap-report.html'),html(r),{flag:'wx',mode:0o600});
}
module.exports={reportData,markdown,html,writeReports};
