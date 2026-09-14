# End-to-end ICV demonstration

Open `qeemahflow-complete-demo.mp4`. The recording uses a background Chromium browser at 1440 × 900, burned-in concise captions, and British male `en-GB-RyanNeural` synthetic narration. Sentence prosody and modest scene-specific rate changes are used; speech is measured and never trimmed to fit a scene. The `.srt` file provides matching captions.

Duration: **4 minutes 42 seconds** (281.8 seconds), H.264/AAC, approximately 11.6 MB. `verification.json` records decoding, uncut/non-overlapping narration, workbook parity and final company-download checks. Run `node scripts/verify-complete-demo.mjs` to repeat them.

The formula scene includes an explanatory post-production overlay of the actual fixture cost calculation and its workbook cell. It does not represent an extra application panel.

## Flow

Company owner → FY2025 case → 14 evidence types uploaded and scanned → extracted values reviewed → validation → **45.6200% demo estimate** with source-cell breakdown → locked preparation snapshot → independent review and sign-off → published CB directory → fictional CB engagement → payroll query, response and resolution → simulated CB assessment result → scanned sample certificate uploaded by CB → company download.

The recording drives real local application actions. Supporting setup and bulk evidence approvals use the same authenticated APIs as the interface; it is not a recording of every individual mouse click. `complete-demo-result.json` records the final case ID, calculation inputs, result, simulated submission, sample document and successful company download. Company: **Al Noor Technical Services LLC** (fictional).

## Source and evidence

- `../demo-assets/al-noor-complete/company-evidence-pack.pdf`: readable company dossier and supporting schedules.
- `../demo-assets/al-noor-complete/`: 14 editable XLSX evidence types, 14 corresponding PDFs, manifest and specimen certificate.
- `../demo-assets/al-noor-complete/workbook-verification.json`: independent recalculation of this specific company in the cached official workbook.
- [MoIAT workbook](https://moiat.gov.ae/-/media/site/moiat/programs/icv-formula/icv-template-sep-2025-v1.ashx).
- [MoIAT supplier guidance](https://moiat.gov.ae/-/media/site/moiat/programs/icv-formula/icv-supplier-certification-guidelines-sep-2025-v1.ashx).
- [MoIAT CB directory](https://www.moiat.gov.ae/en/open-data/national-icv).
- [Official certification service](https://www.moiat.gov.ae/en/services/issuing-an-icv-certification).

Evidence layouts and figures are original synthetic examples informed by the public evidence categories, not copied confidential company records. No real signatures, bank details, national identifiers or government logos are used. Industrial licensing and ITTI are represented by non-applicability memos for this service-provider fixture. Supplier scores and sustainability eligibility are illustrative assumptions, not verified claims.

## Important limits

This is a **demo**, not official certification. The draft workbook translation remains practitioner-unapproved. Numerical parity does not validate legal eligibility. No official webhook or MoIAT API is configured, and no external request is sent. Real directory entries never become synthetic CB user accounts. The certificate is conspicuously fictional and has no procurement validity. Official case state, reviewed calculation records and regulatory approvals remain untouched by the demo endpoints.

## Reproduce

With the local Compose stack running:

1. `pnpm exec tsx scripts/generate-complete-demo.ts`
2. Run `scripts/verify-demo-workbook.py` with Python/openpyxl and LibreOffice; the hash-checked official workbook must already be downloaded to `.cache/sources/`.
3. Run `scripts/render-complete-narration.py` with Python/edge-tts and ffprobe (requires network for synthetic narration).
4. `node scripts/record-narrated-demo.mjs`
5. `node scripts/assemble-narrated-demo.mjs`

Each recording creates a fresh synthetic entity/case. Prior records are preserved. Use `DEMO_REHEARSAL=true` for a short functional rehearsal without narration-length pauses.
