# Engine provenance

The three source-review engine files are copied byte-for-byte from the frozen hybrid research implementation:

| File | Git blob SHA-1 |
|---|---|
| source-review.cjs | 5cd197f1f18e6c3515656b13b8457913491f8906 |
| source-hybrid.cjs | 0ad7cf3e36ac3203397fcaa489f100d4e1d4f7dd |
| source-evidence.cjs | bbd6766830b9a2477ceca60466a0994067011cff |

Research engine revision: fc995861bf27266c5fed53c87d578bb12524c8ff.

The wrapper (testlens.cjs) and renderers (report.cjs) use the same engine exports for all live requests. They do not alter the model prompt, numbered source, semantic proposal, citation verifier or AST gate. Only the packaging, approval workflow and presentation of output are new.

The included offline synthetic demo is illustrative and does not constitute experimental evidence. Private pilot inputs, provider responses and blinded predictions are excluded.

To check the prior prompt-only request path without an API call:

```sh
node source-review.cjs --preview example/manifest.json prompt-only-preview.json
```

The optional raw source-review CLI also accepts --hybrid-preview; the recommended public workflow uses the wrapper's digest gate.
