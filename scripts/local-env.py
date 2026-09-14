from pathlib import Path
import secrets
p=Path('.env')
if p.exists():
    raise SystemExit('.env already exists; preserve existing encryption key for stored evidence.')
p.write_text(Path('.env.example').read_text().replace('REPLACE_WITH_64_HEX_CHARACTERS',secrets.token_hex(32)))
p.chmod(0o600)
print('Created local .env with a random encryption key.')
