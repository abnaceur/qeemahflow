# Al Noor customer presentation

This recording follows the local application with Al Noor Technical Services LLC's fictional FY2025 evidence. It uses British female neural narration (`en-GB-SoniaNeural`), with sentence-level natural prosody and small changes to rate and pitch between scenes. The spoken script avoids “demo” and “demonstration”; it still accurately identifies the fictional review workspace, estimated score, simulated submission and non-valid specimen.

## Deliverables

- `video/qeemahflow-customer-presentation.mp4`: browser recording with narration and concise on-screen captions.
- `video/qeemahflow-customer-presentation.srt`: scene captions.
- `video/qeemahflow-customer-presentation-narration.srt`: full spoken-text subtitles.
- `video/qeemahflow-customer-presentation-script.md`: presentation script.
- `video/customer-certificate.pdf`: the specimen downloaded by the company from its recorded case.
- `video/customer-verification.json`: automated media, timing, workbook-parity and case-state checks.

Previous presentation videos remain available under their existing filenames.

Verified output: 5 minutes 10 seconds, 1440 × 900 H.264 with AAC audio, 13 scenes. Full decoding and non-overlapping, uncut narration checks passed. The downloaded certificate is a one-page PDF containing Al Noor's details and 45.6200%, and its bytes match the stored company-download response. Workbook parity remains 45.6200%. The recorded case is `bd295000-527a-42e5-8867-08d02193b744`.

Validation still reports `rules.practitioner` and `nafis.partners`; this is an illustrative preparation workflow, not a fully cleared official certification case. The recording does not claim that every validation requirement has passed. No official calculation or certificate was created; final case status remains `CB_REVIEW`.

## Certificate reference

The layout is inspired by the [public Quick Net Computers certificate](https://quicknet.me/asset/ICV%20CERTIFICATE..pdf), inspected on 10 September 2026. The new PDF is rebuilt from code with the example company's data, not edited by covering up the source company's information. It contains a prominent **DEMO — NOT VALID** watermark and procurement disclaimer. No real certificate number, QR code, government logo, seal, signature or certifier endorsement is copied. Dates and identifiers are explicitly specimen metadata, not official validity claims.

## What the recording actually does

Creates a fresh synthetic entity/case; uploads all 14 evidence schedules; shows a file upload and one field-review decision through the UI; approves the remaining synthetic values through the same application API; runs validation; calculates the estimate; records independent review and company sign-off; grants time-limited fictional CB access; records and resolves a payroll query; submits a simulated assessment; uploads the specimen and downloads its actual stored bytes as the company.

The final preview is rendered from that downloaded PDF. Application safety notices remain visible. No MoIAT request is made, no official calculation or certificate is created, and the case is not marked officially certified.

## Reproduce

With the local services running and Python dependencies `edge-tts` and `openpyxl`, plus FFmpeg, Poppler and LibreOffice installed:

```sh
CUSTOMER_PRESENTATION=true python scripts/render-complete-narration.py
CUSTOMER_PRESENTATION=true node scripts/record-narrated-demo.mjs
python scripts/verify-demo-workbook.py
CUSTOMER_PRESENTATION=true node scripts/assemble-narrated-demo.mjs
CUSTOMER_PRESENTATION=true node scripts/verify-complete-demo.mjs
```

The rendering scripts create output files; each recording creates new synthetic application records. The speech service receives only the fictional presentation text.
