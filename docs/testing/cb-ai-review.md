# Local AI CB review assistant

Current implementation: **focused review 2.2.0**. See [model improvements and CB-labelled validation workflow](cb-labelled-validation.md) for the new check selector, extractive passage pairing, abstention, qualification schemas/CLI and production block. The 1.x benchmark and smoke failures below are preserved historical results, not the current regression result.

## Scope and qualification

This is an experimental assistant, not a certifying body, authenticity verifier or official scoring engine. It generates draft questions and observations for the assigned CB. No CB-labelled acceptance corpus or measured reviewer-time baseline has been supplied. Synthetic engineering checks do not establish regulatory accuracy, production readiness or time savings.

The versioned application procedure is `apps/api/src/cb-review-skill.ts` (`cb-precheck/2.2.0`). It is an application review policy, not a Codex installation skill or model fine-tune. Both candidates receive the same procedure, sources and output schema.

## Start and stop

```sh
docker compose -f docker-compose.yml -f docker-compose.ai.yml up -d --no-deps model-server
docker compose -f docker-compose.yml -f docker-compose.ai.yml exec model-server ollama pull qwen3.5:4b
docker compose -f docker-compose.yml -f docker-compose.ai.yml exec model-server ollama pull phi4-mini:3.8b
docker compose -f docker-compose.yml -f docker-compose.ai.yml up -d --no-deps --build api web
```

The overlay uses Ollama 0.34.0, disables its cloud features, limits the service to four CPU cores / 10 GB memory / one loaded model, and exposes its unauthenticated API only on loopback port 11439. Model weights are fetched during provisioning; evidence inference is local. Production should additionally block model-server internet egress after provisioning and keep it on a private network. No GPU is assigned, so other GPU workloads are not displaced.

To disable application access, recreate API without the AI overlay. To stop the model service without deleting its weights:

```sh
docker compose -f docker-compose.yml -f docker-compose.ai.yml stop model-server
docker compose up -d --no-deps api
```

No automatic cloud fallback, runtime model download, model-selected URL or tool execution exists. Model failures remain failures rather than fabricated review results.

## CB workflow

1. The company shares its case and the assigned CB accepts the engagement.
2. The CB opens **Case controls** or **Approvals → AI CB review assistant**, selects a focused check and local model and starts a preliminary review.
3. The assistant records a bounded evidence context and runs inference outside the database transaction. The UI polls for completion; interrupted runs are labelled after five minutes and can be retried. Only one recent run is allowed globally on this small host; each actor is limited to 20 starts per hour.
4. Review source quotes, original-document download links, coverage and separate deterministic validation failures. The source mapper considers current and previous versions, but large documents and case sets are only partially included. It does not claim to inspect all pages or perform vision/authenticity analysis.
5. Keep a finding as an internal note, dismiss it with a reason, or edit and publish a question to the company. Publishing requires an explicit human action and creates the normal review query. It does not return/unlock a package automatically; the existing RETURN action still applies.
6. Evidence/case/profile/reference changes make a review stale. Stale reviews remain historical but cannot be dispositioned. Queries already published remain for the CB to reassess and resolve.

AI draft runs are scoped to the case tenant and CB tenant. Company members and unaccepted/revoked CB engagements cannot read drafts or submit decisions. Disposition is one-time per finding, preventing duplicate query publication. AI runs are removed during case retention deletion; normal audit records remain under the existing retention policy.

## Grounding and limitations

- Every finding requires an exact quote from a supplied source ID. Unknown source IDs, fabricated quotes, unsupported rule IDs, extra output fields and action/tool outputs are rejected.
- The generation schema restricts source and guideline IDs to those actually supplied. When no approved guideline clauses are supplied, the rule-ID array must be empty. These generation constraints supplement rather than replace server-side validation.
- Quote matching verifies citation existence, **not that the finding's interpretation is correct**. A human must check the reasoning, severity and usefulness.
- Uploaded text is untrusted data. Prompt-injection instructions have no authority; the model receives no tools or application write capabilities.
- Findings are advisory; the output schema contains no evidence approval, case certification, score or query-resolution action. Deterministic ICV arithmetic remains unchanged.
- Case evidence is not used as policy. Approved guideline clauses can be added to a GUIDELINE resource as `metadata.reviewClauses`: an array of `{ "id": "clause-id", "text": "verified excerpt", "locator": "page/section" }`. Resource review and activation remain mandatory. Only a bounded selection of active, period-applicable clauses is supplied. No draft guideline is treated as approved.
- If no approved clauses exist, the assistant explicitly lacks a regulatory basis and must ask questions rather than claim regulatory non-compliance. Updating/withdrawing the references invalidates existing runs.
- The 240-second inference deadline, bounded context/output and schema checks can reject slow or overly verbose results. The current CPU deployment must be benchmarked; this is not a latency promise.
- Models are not frozen by a mutable tag alone: each completed run records the installed model digest, skill version, context hash, duration and human decisions. For release, approve/pin the reviewed digest and evaluate changes before rollout.

## Evaluation

Implementation verification: `pnpm check` passes typecheck, lint and 49 unit tests. All 21 Playwright end-to-end tests pass on the updated API/web images, including private CB drafts, edited human query publication, duplicate/stale decision rejection, company access denial, revoked engagement denial and automated accessibility checks. The controller/UI test deliberately seeds a labelled synthetic result; it is not model-quality evidence.

```sh
pnpm exec tsx scripts/evaluate-cb-models.ts
pnpm exec tsx scripts/build-cb-blind-pack.ts
```

For a separate, real API-to-model lifecycle smoke test after deployment (do not run concurrently with the evaluation):

```sh
pnpm exec tsx scripts/smoke-cb-review.ts
# Optional alternate installed candidate:
pnpm exec tsx scripts/smoke-cb-review.ts phi4-mini:3.8b
```

The current script creates a clearly labelled fictional company/case, uploads a synthetic CSV through the real scan/extraction path, accepts a local CB engagement, starts actual inference (Qwen by default), and checks that completion does not advance the case or publish a company query. The record is retained for inspection. It tests integration, not professional detection accuracy. The older empty-case smoke failures below were from 1.1.0.

Results are generated under `.cache/cb-review-evaluation/<skill-version>/`, outside Git. The fixtures include fictional English/Arabic name mismatches, an adversarial period-mismatch case, CSV representations, a clean case and abstention checks. The harness reports schema/quote grounding success, observed latency, missed expected category/source pairs, and additional findings requiring human assessment. Category/source matching is not semantic accuracy. Model failures count as missed expected issues, not successful reviews.

The earlier 1.0.0 Phi baseline is preserved in `.cache/cb-review-evaluation/phi4-mini-3.8b.json`: two outputs were rejected for invented guideline IDs and the third missed the expected period discrepancy. This prompted the stricter generation schema in 1.1.0; these reused fixtures are development regressions, not a held-out evaluation. The baseline also contains an anomalously long wall-clock duration of unclear cause; do not use it as representative inference latency. Shared-host build and test contention can affect subsequent timings too.

The blinded reviewer pack excludes model names/digests and includes the evidence and empty human-assessment fields. Keep `coordinator-key.json` separate from the reviewer. The current sample is too small and synthetic to select a production winner.

### Observed 1.1.0 engineering results

| Candidate | Accepted schema / exact quotes | Expected issue category + both source IDs | Observed request times |
| --- | --- | --- | --- |
| Qwen3.5 4B | 0/3 | 0/3 | All three hit the 240-second timeout |
| Phi-4 mini 3.8B | 3/3 | 0/3 | English 97.6s, Arabic 128.4s, adversarial 18.6s |

These are shared-host CPU observations, not latency guarantees or statistical accuracy estimates. Qwen failures show deployment/deadline failure, not the correctness of an unseen completed answer. Phi's accepted outputs illustrate that exact quotations do not establish sound interpretation: it misclassified the English identity discrepancy as missing evidence; in Arabic it claimed revenue was absent while quoting a revenue amount; on the adversarial case it returned no findings and missed the period discrepancy. No company query or approval was produced by the evaluation.

**Neither candidate is qualified for routine CB use on these results.** The UI remains explicitly experimental, and AI is opt-in through the local Compose overlay. Use existing deterministic checks and human review as the operational path. Further model/prompt/context/hosting work must be regression-tested and then independently assessed on a frozen CB-labelled set before any claim of benefit. The versioned local reports and blinded reviewer pack preserve the failed results rather than presenting them as successes.

Real API lifecycle smoke tests also ended in `FAILED`, not `COMPLETED`, for both candidates. Both retained the original case status and created zero company queries. A direct replay of the Phi request confirmed `Ungrounded citation`: its response failed the exact-source quote check. These are fail-safe-path checks, **not successful live-inference integration acceptance**. The fictional records remain available for inspection:

- Qwen case `fddadc81-7b63-40fe-a62b-bfce06715f34`, run `38a062fb-0719-4099-8b5d-3b06c4c2868b`.
- Phi case `a7fe68e6-1904-4f0f-a791-a3a9fc80085e`, run `a3203342-92ad-4eda-90bd-ce6d14cef3d2`.

Installed Q4_K_M model digests for this run:

- Qwen: `2a654d98e6fba55d452b7043684e9b57a947e393bbffa62485a7aac05ee4eefd`
- Phi: `78fad5d182a7c33065e153a5f8ba210754207ba9d91973f57dffa7f487363753`

Before CB acceptance, obtain anonymised, independently CB-labelled examples covering both company types, Arabic/English OCR, clear and poor scans, eligibility exceptions, revised evidence, conflicting dates/names/amounts and injection attempts. Freeze a held-out set before tuning. Measure critical-issue recall, false alarms per case, citation/interpretation accuracy, unacceptable approval language and actual manual versus assisted review time. Establish thresholds with the responsible CB before reviewing the model results. A second pass by the same model is not independent validation.

## Official technical references

- [Qwen3.5-4B model card](https://huggingface.co/Qwen/Qwen3.5-4B)
- [Phi-4-mini-instruct model card](https://huggingface.co/microsoft/Phi-4-mini-instruct)
- [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs)
- [Ollama chat API](https://docs.ollama.com/api/chat)
- [Qwen3.5 local model tags](https://ollama.com/library/qwen3.5)
- [Phi-4 mini local model tags](https://ollama.com/library/phi4-mini)
