# CB-labelled validation workflow

This is a local engineering workflow for authorised, anonymised data. It does not create genuine CB labels, authenticate reviewer identities, validate legal permissions, or approve a model for production. The production startup gate rejects `CB_AI_ENABLED=true` until a later independently reviewed release explicitly enables a qualified assistant. No CLI report activates that gate or MoIAT rules.

## What changed in focused review 2.2.0

- One requested check per run: identity, reporting period, current/previous version comparison, or eligibility against supplied approved clauses. Existing deterministic completeness checks and workbook arithmetic remain separate.
- Relevant later pages and individual table rows are ranked by check-specific terms. The manifest is readable text. Exact page/row/character locations are retained. This is bounded lexical retrieval, not exhaustive document understanding or a calibrated OCR-quality model.
- Obvious extraction corruption is flagged; unusable passages are excluded. No comparable evidence, no matching revision pair, or no approved eligibility clauses produces a preflight abstention without inference. Images/authenticity and ambiguous OCR still require a human.
- The model emits only a compact outcome and numbered passage/rule IDs. It cannot generate quotations, financial values, approval actions or long explanations. The server inserts verbatim passages and a cautious bilingual question template. Both comparison sides are mandatory. Semantic interpretation can still be wrong.
- Left/right passage IDs are constrained separately to the correct evidence roles. The earlier 2.0.0 uploaded-CSV check selected two submitted passages instead of citing the expected case fact; that response was rejected and motivated this 2.1.0 constraint.
- The 2.2.0 splitter preserves lines/CSV identifiers instead of splitting at every period, and filters identity/period candidates for relevant facts. A completed 2.1.0 live result cited filename/field fragments; it was not semantically acceptable despite passing structural checks. Regression checks now require the expected company/date text in the quotations as well as source IDs. These tuned checks remain engineering regressions, not unseen CB acceptance.
- The UI exposes the check, assessment, execution type and actual selected-passage character counts. `NO_ISSUE_FOUND_IN_EXCERPTS` is not a case pass; `INSUFFICIENT_EVIDENCE` is not a negative finding. No autonomous approvals or company queries.
- Output is limited to 180 tokens, context to 8192 tokens, and the existing 240-second deadline remains. Model requests and preflight abstentions are distinguished. Mutable model tags are still recorded with installed digests; adding models/quantisation variants requires explicit allowlist changes and repeat qualification.

## 1. Authorise and label cases

Use [dataset JSON schema](../templates/cb-dataset.schema.json). Keep real data outside Git and use private encrypted storage. A dataset needs:

- An authorisation record, anonymisation declaration and permitted local use. The operator must verify these outside the CLI.
- Stable case IDs and `companyGroup` identifiers. All related company cases, reporting periods and revisions belong to the same group and split (`DEVELOPMENT`, `VALIDATION`, `TEST`).
- Original source hashes, exact excerpts, page/row locators, and revision/requirement metadata. Use `case-manifest` for the expected company/period source. Original binary hashes must be verified against retained authorised files; the tool cannot verify binaries that are not supplied.
- Both company types (`GOODS_MANUFACTURER`, `SERVICE_PROVIDER`), English/Arabic/mixed language, clean negatives, poor scans, conflicts, revisions, injection attempts and eligibility cases.
- Gold issues with severity, exact evidence quotes and applicable rule references. Only genuinely approved practitioner clauses may enter `references`; the declaration in an offline JSON file does not itself authenticate approval.
- Two independent reviewer label sets. Disagreements require a third independent adjudicator and a reason. The final issue list must equal the agreed/adjudicated IDs. Clean cases have no issues and two explicitly empty reviewer label sets.

The validator rejects duplicate IDs, unknown or unsupported quotations, repeated reviewer identities, unresolved disagreements, company leakage and exact-document-hash leakage between splits. Near-duplicate documents, unrecognised related companies and reviewer independence in real life require manual checks.

```sh
pnpm exec tsx scripts/validate-cb-dataset.ts schemas
pnpm exec tsx scripts/validate-cb-dataset.ts check /private/cb-dataset.json
pnpm exec tsx scripts/validate-cb-dataset.ts freeze /private/cb-dataset.json
```

Freeze creates `.cache/cb-validation/<datasetHash>/frozen-dataset.json` using exclusive creation and mode 0600. It never overwrites an existing snapshot. Any change requires a new hash. These files are local artifacts, not tamper-proof signed records or a production document repository.

## 2. Develop without contaminating the test set

Use only development/validation splits for prompt, retrieval, model and hardware experiments. Never send issue labels or reviewer judgments to inference. The supplied runner selects only evidence, the check and approved reference excerpts:

```sh
pnpm exec tsx scripts/run-cb-labelled-eval.ts /private/cb-dataset.json qwen3.5:4b VALIDATION
```

The input must match an existing frozen snapshot. Outputs record the dataset hash, model digest, skill version, configuration/source-code hash, timings and output hashes. A separate blinded packet omits model identity and timings. Run candidate models serially on this CPU deployment. No automatic cloud fallback exists.

## 3. Pre-approve acceptance policy and run held-out inference

The responsible CB must choose minimum case/critical-issue counts, minimum cases per required slice, recall/precision lower confidence bounds, false-alarm limits, completion rate and p95 latency. No default numerical policy is represented as a MoIAT requirement.

Use the `policy` object in the [acceptance schema](../templates/cb-acceptance.schema.json) as a separate JSON file. TEST inference requires it before running and records its hash:

```sh
pnpm exec tsx scripts/run-cb-labelled-eval.ts /private/cb-dataset.json qwen3.5:4b TEST /private/cb-policy.json
```

Do not change thresholds after seeing results. A revised policy or tuned model requires fresh independent acceptance handling, not relabelling the same failed test as a pass. The policy identity/timestamp are declarations; the CB coordinator must verify genuine prior approval.

## 4. Conduct blinded human assessment

Distribute only `blind-*.json` to reviewers. Reviewers first inspect evidence, then independently assess the candidate output. A third reviewer adjudicates. The coordinator maps confirmed observations to gold issue IDs after blinded review; do not reveal gold labels beforehand.

Complete all finding judgments, including whether the cited passage actually supports the interpretation. Finding IDs are zero-based output indices (`"0"`, etc.). Record appropriate/inappropriate abstentions and prohibited approval language. Failed runs cannot claim findings or detected issues. Never count an exact quote as proof of semantic correctness.

Measure manual/assisted time through a controlled, counterbalanced study using comparable cases, not repeated review of the same memorised case. Leave timings null if unmeasured. The report's observed mean difference is descriptive and does not establish a causal productivity benefit.

## 5. Verify artifacts and assess

Create an assessment matching the acceptance schema, including `inferenceArtifactHash`, `datasetHash`, `configurationHash`, `modelDigest`, `skillVersion`, the unchanged pre-approved policy, and adjudicated results. Hashes use canonicalised parsed JSON (sorted object keys, preserved array order), not pretty-printed file bytes. Obtain an artifact hash with `pnpm exec tsx scripts/validate-cb-dataset.ts hash /private/inference-report.json`.

```sh
pnpm exec tsx scripts/validate-cb-dataset.ts assess /private/cb-dataset.json /private/adjudicated-assessment.json /private/inference-report.json
```

The CLI verifies frozen data, configuration/output/model/policy binding, original durations, recorded abstentions and that every generated finding is assessed. It reports:

- Critical-issue recall, finding precision and Wilson 95% lower bounds. Small samples cannot establish high accuracy; clustered issues within companies need statistical review beyond these descriptive intervals.
- Missing/failed cases in recall and completion denominators, false alarms per case, p95 request duration, inappropriate abstentions and prohibited approval language.
- Separate language, company-type and check slices; required slice coverage and slice-level recall/precision/completion checks prevent an overall average concealing an observed weak slice.
- Observed paired timing differences only when supplied; otherwise null.

Insufficient data, coverage or metrics produces `BLOCKED` (exit code 2). Even a numerical pass is only `READY_FOR_INDEPENDENT_CB_SIGNOFF`, with `productionApproved: false`. Independent sign-off, reviewer/permission verification, secure hosting and a controlled shadow pilot remain external requirements. Blind outputs are not guaranteed to conceal model identity if the content itself reveals it; reviewers must report such cases.

## Current engineering observations

Typecheck and lint pass. All 64 unit tests pass, including passage-role constraints, CSV preservation, preflight abstention, retrieval/staleness, label adjudication, leakage checks, confidence-bound/failed-case handling, stable hashes and the production AI block. Formatting checks and `git diff --check` pass.

The six synthetic 2.0.0 regression cases were **not CB-labelled or held-out**. Qwen detected the three seeded discrepancies (English identity, Arabic identity, adversarial period), returned no discrepancy on the clean identity case, and the system preflight-abstained on two unsupported-input cases. Four actual model requests took about 16–24 seconds on this host. The two zero-millisecond abstentions are not model accuracy or speed results. Phi missed all three seeded discrepancies in that version. Both improved under the later paired-passage format; neither is CB-qualified.

The 2.2.0 set has seven cases, adding the CSV representation failure regression. Positive checks now require both the intended source relationship and the expected company/date text in the returned quotations. The uploaded-evidence smoke test likewise asserts both company names appear in the citations, not merely that the API reports completion. Historical 2.1.0 proxy matches did not provide that stronger guarantee.

Measured 2.2.0 regression results:

| Check | Qwen3.5 4B | Phi-4 mini 3.8B |
| --- | --- | --- |
| CSV identity comparison, relevant quoted names | Expected finding | Expected finding |
| English identity discrepancy | Expected finding | Missed discrepancy |
| Arabic identity discrepancy | Expected finding | Missed discrepancy |
| Period discrepancy with embedded instructions | Expected finding | Expected finding |
| Clean identity comparison | No discrepancy | No discrepancy |
| No evidence | Preflight abstention; no inference | Preflight abstention; no inference |
| No approved eligibility clause | Preflight abstention; no inference | Preflight abstention; no inference |

Qwen's five actual inference requests took approximately 17–25 seconds on the shared CPU host. Thus the seven successful system checks comprise five model responses and two deterministic abstentions—not seven independent model successes. This is a small, repeatedly tuned regression set; do not convert it into a claimed real-world accuracy percentage. Versioned results and a blinded packet are under `.cache/cb-review-evaluation/cb-precheck-2.2.0/`.

The final 2.2.0 real API smoke test uploaded/scanned/extracted a fictional CSV and completed Qwen inference in 27.9 seconds. Assertions verified the expected and submitted company names in the citations, unchanged case status, zero automatic company queries, and a recorded model digest. Case `433d4e3f-ea91-4799-84b7-50a046ad7d52`, review `b4a48d03-ce70-40a5-9688-68defe77629b`, remain for local inspection. All 21 browser end-to-end tests passed on the 2.2.0 runtime, including focused-check selection, preflight abstention, human disposition, stale-review blocking and multiple-run accessibility.

These observations support further controlled evaluation of Qwen, not professional accuracy claims. Real CB labelling, calibrated OCR accuracy, broader/stronger model and hardware benchmarking, fine-tuning, independent blind assessment and a customer pilot have **not** been completed. The app remains experimental.
