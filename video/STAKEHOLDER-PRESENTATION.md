# QeemahFlow stakeholder presentation

Main video: [qeemahflow-stakeholder-presentation.mp4](qeemahflow-stakeholder-presentation.mp4)

6 minutes 2 seconds · 1920 × 1080 · H.264/AAC · approximately 24.5 MB.

The recording has 11 numbered sections, an introduction and a conclusion. It includes visible chapter headings, brief on-screen captions, selectable English narration subtitles and MP4 chapter navigation. Play locally in a player with chapter support, or insert the MP4 into your presentation. Browser players may not expose embedded subtitles; the separate SRT is included for platforms that require an upload.

## Supporting files

- [Presenter script and chapter timestamps](qeemahflow-stakeholder-presentation-script.md)
- [Word-timed narration subtitles](qeemahflow-stakeholder-presentation-narration.srt)
- [Short scene captions](qeemahflow-stakeholder-presentation.srt)
- [Company-downloaded certificate specimen](stakeholder-certificate.pdf)
- [Verification report](stakeholder-verification.json)

## Voice and editing

American female neural voice: `en-US-AvaNeural`. The delivery uses natural sentence prosody, varied scene-level pacing and restrained pitch changes. This is synthetic narration, not a recording of a human speaker; subjective voice-age impressions are not guaranteed. Only the fictional presentation script was sent to the speech service.

The browser was recorded in the background. Navigation gaps, model-processing wait time and part of the evidence-processing wait were removed. The footage does not represent a real-time processing benchmark. Narration is not cut or sped up after generation. Audio is normalized for presentation playback, and full subtitles use the speech service's word-boundary timing.

## What is actually demonstrated

Company profile registration, case creation, consent-based CB invitation, the first evidence upload, one field-review action, validation, estimation, CB invitation acceptance, manual AI triggering, simulated assessment submission, and certificate upload use the application UI. Remaining evidence uploads, remaining field approvals, company approval/sign-off and the query exchange use the same application's APIs, with the resulting workspace state shown on screen. The script creates illustrative data; this is not an audit of a real company.

The complete preparation package contains 14 evidence schedules and 31 reviewed fields. The recorded case is `b6ccdb6b-5751-412a-aa37-ebbd472ee857`.

The AI section uses a real local Qwen3.5 4B reporting-period review, not a seeded model response. Run `f8e42cea-b472-4851-8725-c742f5eb83a8` completed in 72.757 seconds and returned no observations in the selected excerpts. The narration explains the available human actions conditionally; it does not claim a discrepancy was found. Independent CB-labelled qualification remains outstanding.

## Important presentation boundaries

The company and Horizon Assurance workspace are fictional. The 45.6200% estimate matches the supplied illustrative inputs recalculated in the cached September 2025 workbook; this is not a claim of practitioner approval or current regulatory acceptance. Validation still reports `rules.practitioner` and `nafis.partners` as failed requirements.

No submission is sent to MoIAT. The assessment response is simulated. The displayed PDF is the actual file downloaded by the company, prominently watermarked **DEMO — NOT VALID**. The case remains `CB_REVIEW`, with zero official calculations and zero official certificates. This video presents the POC workflow, not a production-ready or officially certified service.

## Verification

Full media decoding passed. Resolution, codecs, embedded English subtitles, 13 chapters, 15 scenes, narration timing, workbook parity, resolved reviewer query, reviewed values, PDF watermark and company-download byte equality passed automated checks. Registration, estimate and certificate frames were visually inspected. See the JSON verification report for the output SHA-256 and source identifiers.

## Reproduce

Requires the local application and optional AI services, Node/pnpm, Python with `edge-tts` and `openpyxl`, FFmpeg, Poppler and LibreOffice. Every recording creates fresh fictional application records.

```sh
STAKEHOLDER_PRESENTATION=true python3 scripts/render-complete-narration.py
STAKEHOLDER_PRESENTATION=true node scripts/record-narrated-demo.mjs
python3 scripts/verify-demo-workbook.py
node scripts/assemble-stakeholder-demo.mjs
node scripts/verify-stakeholder-demo.mjs
```
