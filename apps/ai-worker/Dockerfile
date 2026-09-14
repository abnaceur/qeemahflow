FROM python:3.12-alpine
RUN apk upgrade --no-cache && apk add --no-cache tesseract-ocr tesseract-ocr-data-eng tesseract-ocr-data-ara poppler-utils font-dejavu libraqm && mkdir -p /usr/share/fonts/truetype && ln -s /usr/share/fonts/dejavu /usr/share/fonts/truetype/dejavu
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && adduser -D -u 10001 worker
COPY main.py parser_child.py adapters.py ./
USER worker
EXPOSE 8100
HEALTHCHECK CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8100/health')"
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8100"]
