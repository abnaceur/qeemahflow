"""Generate a lockfile component BOM and local licence inventory; requires PyYAML."""
from pathlib import Path
from datetime import datetime, timezone
import json
import base64
import uuid
import yaml

lock = yaml.safe_load(Path('pnpm-lock.yaml').read_text())
store = Path('node_modules/.pnpm')
components = []
licenses = []
for package, meta in lock['packages'].items():
    name, version = package.rsplit('@', 1)
    package_dir = name.replace('/', '+') + '@' + version
    manifests = list(store.glob(package_dir + '/node_modules/' + name + '/package.json'))
    manifests += list(store.glob(package_dir + '_*/node_modules/' + name + '/package.json'))
    data = json.loads(manifests[0].read_text()) if manifests else {}
    license_value = data.get('license')
    if isinstance(license_value, dict):
        license_value = license_value.get('type')
    component = {'type': 'library', 'name': name, 'version': version,
                 'bom-ref': package, 'purl': 'pkg:npm/' + name.replace('@', '%40') + '@' + version}
    integrity = meta.get('resolution', {}).get('integrity', '')
    if integrity.startswith('sha512-'):
        component['hashes'] = [{'alg': 'SHA-512', 'content': base64.b64decode(integrity[7:]).hex()}]
    if isinstance(license_value, str):
        component['licenses'] = [{'license': {'name': license_value}}]
    components.append(component)
    licenses.append({'package': name, 'version': version, 'license': license_value,
                     'source': 'installed package manifest' if manifests else 'not installed on this platform'})
now = datetime.now(timezone.utc).isoformat()
bom = {'bomFormat': 'CycloneDX', 'specVersion': '1.5', 'serialNumber': 'urn:uuid:' + str(uuid.uuid4()),
       'version': 1, 'metadata': {'timestamp': now, 'component': {'type': 'application', 'name': 'QeemahFlow', 'version': '0.1.0'}},
       'components': components}
Path('docs/testing/sbom.cdx.json').write_text(json.dumps(bom, indent=2) + '\n')
Path('docs/testing/dependency-licenses.json').write_text(json.dumps({'generatedAt': now, 'scope': 'pnpm lockfile; optional platform packages included; licence data from available local manifests', 'packages': licenses}, indent=2) + '\n')
print(f'Generated {len(components)} lockfile components; no dependency graph or container OS inventory claimed.')
