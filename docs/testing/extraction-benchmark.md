# CPU extraction benchmark

Run `docker compose exec -T ai-worker python < scripts/extraction-benchmark.py > docs/testing/extraction-benchmark.json` against the running CPU worker. The script creates 50 synthetic documents: 10 CSV, 10 XLSX, 10 text PDFs, 10 English PNGs and 10 Arabic PNGs. Each contains three known financial fields; two images in each language have mild rotation and blur. The report records content hashes, timings, exact-match precision/recall and source-coordinate coverage.

All 150 known fields matched in the recorded run. This narrow synthetic result is **not a production accuracy claim**. It does not measure arbitrary audited-statement layouts, complex table comprehension, handwriting, mixed poor-quality scans or supplier-certificate authenticity. Human correction time has not been measured in a participant study. Every material value requires human approval regardless of confidence. Optional Docling/Paddle/GPU adapters have separate provisioning and benchmarking gates.

An initial benchmark rendered Arabic twice through bidi shaping and produced invalid reversed test images. The generator was corrected to use Pillow's native RTL renderer; the committed results use correctly rendered Arabic documents.
