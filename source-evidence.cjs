'use strict';
// Syntax-only evidence extraction. No imports from the target, type libraries,
// project config, file-system lookup or target execution. Local binding
// resolution is limited to the explicitly supplied file.
const ts=require('typescript');
const MATCHERS=new Set(('toBe toEqual toStrictEqual toMatch toMatchObject toContain toContainEqual toHaveLength toBeTruthy toBeFalsy toBeNull toBeUndefined toBeDefined toBeNaN toBeGreaterThan toBeGreaterThanOrEqual toBeLessThan toBeLessThanOrEqual toBeCloseTo toThrow toBeAttached toBeChecked toBeDisabled toBeEditable toBeEmpty toBeEnabled toBeFocused toBeHidden toBeInViewport toBeVisible toContainText toHaveAccessibleDescription toHaveAccessibleName toHaveAccessibleErrorMessage toHaveAttribute toHaveClass toContainClass toHaveCount toHaveCSS toHaveId toHaveJSProperty toHaveRole toHaveScreenshot toHaveText toHaveValue toHaveValues toHaveTitle toHaveURL toBeOK toMatchSnapshot toPass toHaveBeenCalled toHaveBeenCalledWith toHaveBeenCalledTimes').split(' '));
const isFn=n=>ts.isArrowFunction(n)||ts.isFunctionExpression(n)||ts.isFunctionDeclaration(n)||ts.isMethodDeclaration(n);
const LIMITATIONS=[
  'Syntax-only candidates, not assertions proven to execute, pass, or satisfy a requirement.',
  'Named test and expect imports and common matcher chains only. Custom fixture imports are not verified Playwright implementations.',
  'Direct calls to top-level local helpers can link one level of visible assertion bodies; no dynamic dispatch, cross-file helper resolution, arbitrary nested callbacks or imports executed.',
  'An imported call is merely an actual unresolved call, not proof of verification. Unindexed or unparsed syntax does not prove missing coverage.'
];
function parseFile(file){
  const src=file.lines.map(x=>x[1]).join('\n');
  // A completely virtual one-file program: TypeScript binds lexical names,
  // without resolving the project's imports or reading any external files.
  const name='/virtual/'+file.path.split('/').pop();
  const opts={target:ts.ScriptTarget.Latest,noResolve:true,noLib:true,allowJs:true,types:[]};
  const sf=ts.createSourceFile(name,src,opts.target,true);
  if(sf.parseDiagnostics.length) return {path:file.path,parse:'invalid',diagnostics:sf.parseDiagnostics.length,tests:[]};
  const host={getSourceFile:n=>n===name?sf:undefined,getDefaultLibFileName:()=>'',writeFile:()=>{},
    getCurrentDirectory:()=>'/virtual',getDirectories:()=>[],fileExists:n=>n===name,readFile:n=>n===name?src:undefined,
    getCanonicalFileName:n=>n,useCaseSensitiveFileNames:()=>true,getNewLine:()=>'\n'};
  const checker=ts.createProgram([name],opts,host).getTypeChecker();
  const symbol=n=>checker.getSymbolAtLocation(n);
  const imports=new Map(),helpers=new Map();
  for(const stmt of sf.statements){
    if(ts.isImportDeclaration(stmt)&&ts.isStringLiteral(stmt.moduleSpecifier)&&!stmt.importClause?.isTypeOnly){
      const named=stmt.importClause?.namedBindings;
      if(named&&ts.isNamedImports(named))for(const el of named.elements){
        if(el.isTypeOnly)continue;
        const sym=symbol(el.name);
        if(sym)imports.set(sym,{imported:el.propertyName?.text??el.name.text,local:el.name.text,from:stmt.moduleSpecifier.text});
      }
    }
    if(ts.isFunctionDeclaration(stmt)&&stmt.name&&stmt.body){
      const sym=symbol(stmt.name);if(sym)helpers.set(sym,stmt.body);
    }
    if(ts.isVariableStatement(stmt))for(const d of stmt.declarationList.declarations){
      if((stmt.declarationList.flags&ts.NodeFlags.Const)&&ts.isIdentifier(d.name)&&d.initializer&&isFn(d.initializer)&&d.initializer.body){
        const sym=symbol(d.name);if(sym)helpers.set(sym,d.initializer.body);
      }
    }
  }
  const binding=(n,kind)=>ts.isIdentifier(n)&&imports.get(symbol(n))?.imported===kind;
  const range=n=>{
    const start=sf.getLineAndCharacterOfPosition(n.getStart(sf)),end=sf.getLineAndCharacterOfPosition(n.getEnd());
    return {start_line:start.line+1,start_col:start.character,end_line:end.line+1,end_col:end.character};
  };
  const snippet=n=>n.getText(sf).replace(/\s+/g,' ').slice(0,160);
  function assertion(node){
    if(!ts.isCallExpression(node)||!ts.isPropertyAccessExpression(node.expression)||node.questionDotToken||node.expression.questionDotToken)return null;
    const matcher=node.expression.name.text;if(!MATCHERS.has(matcher))return null;
    let root=node.expression.expression,negated=false;
    while(ts.isPropertyAccessExpression(root)&&['not','resolves','rejects'].includes(root.name.text)){
      if(root.questionDotToken)return null;if(root.name.text==='not')negated=true;root=root.expression;
    }
    if(!ts.isCallExpression(root)||root.questionDotToken)return null;
    const callee=root.expression;
    let base=callee;
    if(ts.isPropertyAccessExpression(callee)&&['soft','poll'].includes(callee.name.text)&&!callee.questionDotToken)base=callee.expression;
    if(!binding(base,'expect'))return null;
    const imported=imports.get(symbol(base));
    return {...range(node),matcher,negated,expression:snippet(node),binding_module:imported.from};
  }
  // Only descend into named test.step callbacks. Generic nested callbacks may
  // be never invoked, and helpers are linked by an actual direct call.
  function walkBody(body,onCall){
    function walk(n){
      if(n!==body&&isFn(n))return;
      if(ts.isCallExpression(n)){
        onCall(n);
        const e=n.expression;
        if(ts.isPropertyAccessExpression(e)&&e.name.text==='step'&&binding(e.expression,'test')){
          const cb=n.arguments.find(isFn);
          if(cb?.body)walk(cb.body);
        }
      }
      ts.forEachChild(n,walk);
    }
    walk(body);
  }
  const localAssertions=new Map();
  for(const [sym,body] of helpers){
    const matches=[];walkBody(body,n=>{const a=assertion(n);if(a)matches.push(a);});
    localAssertions.set(sym,matches);
  }
  const tests=[];
  function discover(n){
    if(ts.isCallExpression(n)){
      let e=n.expression,modifier='normal';
      if(ts.isPropertyAccessExpression(e)&&['only','skip','fixme','fail'].includes(e.name.text)){
        modifier=e.name.text;e=e.expression;
      }
      if(binding(e,'test')){
        const cb=n.arguments.find(isFn);
        if(cb?.body){
          // A skipped/fixme/failing test is not supporting evidence.
          const t={id:file.path+':'+range(n).start_line+':'+range(n).start_col,title:snippet(n.arguments[0]??n),
            binding_module:imports.get(symbol(e)).from,modifier,...range(n),assertions:[],linked_helpers:[],unresolved_calls:[]};
          if(!['skip','fixme','fail'].includes(modifier))walkBody(cb.body,c=>{
            const a=assertion(c);if(a){t.assertions.push(a);return;}
            const callee=c.expression;if(!ts.isIdentifier(callee))return;
            const sym=symbol(callee),h=localAssertions.get(sym),imp=imports.get(sym);
            if(h?.length)t.linked_helpers.push({name:callee.text,invocation:range(c),assertions:h});
            else if(h)t.unresolved_calls.push({kind:'local_without_direct_assertion',name:callee.text,...range(c)});
            else if(imp&&!['expect','test'].includes(imp.imported))
              t.unresolved_calls.push({kind:'imported_body_not_visible',name:imp.local,from:imp.from,...range(c)});
          });
          tests.push(t);
          return;
        }
      }
    }
    ts.forEachChild(n,discover);
  }
  discover(sf);
  return {path:file.path,parse:'ok',tests};
}
function indexSource(input){
  const files=input.files.map(parseFile);
  return {version:'source-ast-v1',parser_version:ts.version,files,limitations:LIMITATIONS};
}
// The literal quote must overlap a real syntax span on the actual cited line.
// A quote in a comment, a test title, or another expression on the same line
// does not count. Ambiguous duplicate text on a line is not accepted here.
function overlaps(input,citation,span,filePath){
  if(citation.path!==filePath||citation.line<span.start_line||citation.line>span.end_line)return false;
  const line=input.files.find(f=>f.path===filePath)?.lines[citation.line-1]?.[1];
  if(typeof line!=='string'||!citation.quote)return false;
  const col=line.indexOf(citation.quote);if(col<0||line.indexOf(citation.quote,col+1)>=0)return false;
  const lo=citation.line===span.start_line?span.start_col:0;
  const hi=citation.line===span.end_line?span.end_col:line.length;
  // Require an actual non-whitespace overlap, not adjacent indentation.
  return lo<hi&&Math.max(col,lo)<Math.min(col+citation.quote.length,hi)&&
    /\S/.test(line.slice(Math.max(col,lo),Math.min(col+citation.quote.length,hi)));
}
function supportFor(input,index,citations){
  const support=[];
  for(const f of index.files)for(const t of f.tests){
    const matches=span=>citations.some(c=>overlaps(input,c,span,f.path));
    for(const a of t.assertions)if(matches(a))support.push({test_id:t.id,kind:'direct_matcher',assertion:a});
    for(const h of t.linked_helpers)if(matches(h.invocation))for(const a of h.assertions)
      if(matches(a))support.push({test_id:t.id,kind:'linked_local_helper',invocation:h.invocation,assertion:a});
  }
  return support;
}
module.exports={indexSource,supportFor};
