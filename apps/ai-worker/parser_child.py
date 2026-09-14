"""Disposable, resource-bounded parsing process. Input is data, never instructions."""
import sys, json, resource,os,tempfile
from pathlib import Path
resource.setrlimit(resource.RLIMIT_AS,(1536*1024*1024,1536*1024*1024))
resource.setrlimit(resource.RLIMIT_CPU,(110,110))
from main import extract_local, MAX_BYTES
data=sys.stdin.buffer.read(MAX_BYTES+1)
if len(data)>MAX_BYTES:raise ValueError('Input limit')
profile=os.getenv('PARSER_PROFILE','local-cpu')
parsed=None
if profile in ['docling','paddle','qwen-vl'] and not sys.argv[1].lower().endswith(('.csv','.xlsx')):
    try:
        from adapters import docling_parse,paddle_parse,qwen_parse
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/('source.pdf' if data.startswith(b'%PDF-') else 'source.png');path.write_bytes(data)
            parsed={'docling':docling_parse,'paddle':paddle_parse,'qwen-vl':qwen_parse}[profile](path)
    except Exception:
        parsed=extract_local(data,sys.argv[1]);parsed['processor']+=';optional-adapter-unavailable'
if parsed is None:parsed=extract_local(data,sys.argv[1])
result=json.dumps(parsed,ensure_ascii=False)
if len(result.encode())>24*1024*1024:raise ValueError('Extracted output limit')
print(result)
