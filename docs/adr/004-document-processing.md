# ADR 004 — Runnable CPU extraction and optional heavy adapters

The default POC uses Tesseract English/Arabic, pypdf and openpyxl in a disposable process. This is a deliberate change from making Docling and Paddle model downloads mandatory. It keeps a clean local installation usable without model provisioning or a GPU. Scoring remains deterministic and every material extracted value requires approval.

`apps/ai-worker/adapters.py` supplies actual Docling, PP-StructureV3 and local Qwen/vLLM call paths. They are optional and fall back to the CPU parser when libraries or offline model artifacts are unavailable. Heavy-model inference is not part of the measured CPU acceptance claim. A model operator must provision, pin, audit and benchmark the chosen libraries/weights before enabling them. Qwen's bounded POC adapter reviews only page 1 and explicitly reports that limitation; the complete CPU parser remains available.

Docling uses `enable_remote_services=False` and an explicit artifact directory. Paddle requires an operator-provided offline `paddlex_config` whose model directories already exist. The VLM adapter accepts only configured local service hostnames, constrains JSON output, exposes no tools and caps confidence at 0.5. Never route these adapters to an external provider without adding tenant consent and reviewed residency controls.

References: https://docling-project.github.io/docling/usage/advanced_options/ ; https://paddlepaddle.github.io/PaddleOCR/main/en/version3.x/pipeline_usage/PP-StructureV3.html ; https://docs.vllm.ai/en/latest/features/structured_outputs/ .
