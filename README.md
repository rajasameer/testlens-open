# TestLens

**Business requirements in. Existing Playwright tests in. An actionable coverage gap report out.**

TestLens helps a QA engineer review whether selected existing tests explicitly assert the outcomes required by a feature. It combines an LLM's semantic proposals with an AST-derived evidence index, requirement-ID reconciliation, literal citation validation and a structural positive-assertion check.

The output distinguishes:
- **Assertion present:** visible source supports the stated obligation; a human still checks semantic sufficiency.
- **Candidate gap:** the inspected source suggests a missing or incomplete assertion; verify against the wider suite.
- **Uncertain:** more evidence is needed (for example, a relevant opaque helper, missing precondition, or rejected citation).

It is a review aid, not a test generator or runtime coverage measurement tool. It never executes the target tests.

## Quick start

Requirements: Node.js 20 or later and npm. The only runtime dependency is pinned TypeScript 5.9.3. Playwright/browser installation is not needed.

From the TestLens checkout:

```sh
npm ci --ignore-scripts
npm test
node testlens.cjs demo demo-output
```

Open **demo-output/gap-report.html** in a browser. The same report is available as Markdown and JSON. The demo uses an explicitly simulated model answer over fictional test source; it makes **no API calls**, is not a live experiment, and demonstrates the report and the deterministic checks only. Output directories must be new.

## Review your own project

Create a JSON manifest in the root of the test project (paths are relative to the manifest's directory). Add business requirements as individually identified text and select the relevant JavaScript/TypeScript test files.

```json
{
  "repository": "owner/project",
  "revision": "your-pinned-commit-or-version",
  "requirements": [
    {
      "id": "R1",
      "text": "A retry with the same request ID creates exactly one order."
    },
    {
      "id": "R2",
      "text": "A successful order submission shows the confirmation."
    }
  ],
  "files": ["tests/orders.spec.ts", "tests/retries.spec.ts"]
}
```

The manifest supports **1–8 requirements, 1–8 explicit test files, up to 64 KiB of test source** per invocation. The hybrid also caps the derived index at 64 KiB. Split larger features into coherent batches (repeat the same commands with new manifests). Files may end in .spec, .test or .cy with a supported JS/TS extension. Meaningful IDs and precise atomic outcomes help the review. A repository name and revision are recorded as provenance; the local command does not independently resolve or verify the remote revision. Source hashes identify the actual reviewed files.

### 1. Preview (offline)

From the TestLens checkout, supply an absolute or relative path to the manifest in your project:

```sh
node testlens.cjs preview /path/to/project/manifest.json preview-output
```

Review preview-output/preview.json. It contains the exact request and selected numbered source, and its request SHA-256 is printed. Only proceed if the requirements and source are authorized for external model processing. Do not share this preview indiscriminately.

### 2. Run (optional, billable)

Set OPENAI_API_KEY securely in your environment (e.g., using your secret manager). Do not put secrets into the manifest or commit them. This project does not supply a shared credential. Each invocation uses exactly one request, without automatic retry, to the OpenAI Chat Completions API using gpt-5.4-mini, its frozen structured response schema and a 2,600-completion-token cap. The actual model snapshot and tokens are recorded; availability and price depend on your account and provider.

```sh
node testlens.cjs run /path/to/project/manifest.json review-output \
  --approve-request-sha256 YOUR_PREVIEW_SHA256 --allow-source-upload
```

Replace YOUR_PREVIEW_SHA256 with the full 64-character digest from preview. If a file, requirement or model request has changed, the invocation fails before uploading. The CLI refuses to overwrite an existing output directory.

### 3. Review the report

Open **review-output/gap-report.html**, a portable local report without scripts or external assets. Markdown and JSON equivalents are written alongside it. Each requirement shows:
- The proposed status and rationale.
- The recommended next assertion or source inspection.
- Exact or corrected source references and validation issues.

Investigate candidate gaps first; inspect uncertain rows instead of treating them as confirmed omissions. Verify positive claims against test semantics, preconditions, helpers and other test layers. Create or extend tests only after human review.

The result folder also contains the exact input and provider response for reproducibility. Treat it as private because it can contain source or requirements. On provider failure no gap report is generated; inspect failure.json.

## Research artifact

The source-review.cjs, source-hybrid.cjs and source-evidence.cjs files are the unchanged research engine. Their Git blob hashes are listed in ENGINE-PROVENANCE.md. The new command-line wrapper and report renderer are packaging additions; they have not been benchmarked as a new methodology. The default workflow is the same hybrid request and gate used in the research study. The earlier prompt-only CLI is retained for comparative reproducibility; see ENGINE-PROVENANCE.md.

The offline unit checks verify literal source references, ID completeness, structural evidence, safe rendering and API permission/digest gates. They do **not** establish semantic accuracy or production adoption. The source-review method is described in an unpublished manuscript under preparation. No paper acceptance or independently validated effectiveness is asserted here.

## Limitations and data handling

- Explicit bounded scope only: no repository-wide discovery or automatic cross-file helper expansion.
- Named test/expect syntax and common matchers; dynamic and unsupported patterns require review.
- A quote or matcher overlap is not proof of semantic coverage, execution, or passing tests.
- Selected source is sent to the provider only after explicit approval. Never upload secrets or proprietary data without authorization.
- Inputs and responses are stored locally in the new output directory. The provider request uses store:false; separate provider policies and retention rules still apply.
- Source and model content are untrusted. The tool does not execute model output or target code.
- This is a research prototype. Review findings before changing tests; no warranty of correctness.

## Feedback

Useful feedback includes which project/feature you reviewed, whether candidate gaps were confirmed or already covered elsewhere, useful next checks, and suggested improvements. Remove confidential details before sharing. A negative result is equally valuable.

## License

MIT. See LICENSE and THIRD-PARTY-NOTICES.md.
