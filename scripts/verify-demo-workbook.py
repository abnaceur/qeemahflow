"""Independently recalculate the demo company in the cached official workbook."""
import hashlib
import json
import subprocess
from pathlib import Path
from openpyxl import load_workbook

root = Path(__file__).resolve().parents[1]
source = root / '.cache/sources/icv-template-sep-2025-v1.xlsx'
digest = hashlib.sha256(source.read_bytes()).hexdigest()
assert digest == '7eac85d3f342e952ba595ddc3efee73a560d35dfa24b244a96ecb7f726feda90'
folder = root / '.cache/demo-workbook'
folder.mkdir(parents=True, exist_ok=True)
output = folder / 'recalculated'
output.mkdir(exist_ok=True)
workbook = load_workbook(source)
summary = workbook['Page 1 - ICV Summary']
summary['D24'] = 'SERVICE PROVIDER'
summary['H18'] = 'Within UAE'
spend = workbook['Page 3 -Third party spend']
for row, (amount, score, location) in enumerate([(2000000,65,'Abu Dhabi'),(1260000,50,'Dubai'),(2190000,0,'Outside UAE'),(1200000,60,'Abu Dhabi'),(450000,100,'Abu Dhabi'),(700000,40,'Dubai')], 7):
    spend[f'D{row}'] = amount
    spend[f'E{row}'] = location
    spend[f'F{row}'] = score
investment = workbook['Page 4  - Investment']
for cell,value in {'C8':1300000,'D8':'INSIDE UAE','C9':160000,'D9':'OUTSIDE UAE','C5':1100000}.items():investment[cell]=value
emirati=workbook['Page 5 -Emiratization']
for cell,value in {'C6':3,'D6':720000,'E6':0,'F6':0}.items():emirati[cell]=value
expat=workbook['Page 6 - Expatriates']
for cell,value in {'C5':40,'D5':4260000,'E5':0}.items():expat[cell]=value
revenue=workbook['Page 7 - Revenue']
for cell,value in {'I5':17250000,'I7':0,'I8':1200000}.items():revenue[cell]=value
tech=workbook['Page 8 - AT and Sustainability']
tech['I14']=0
for cell in ['I16','I17','I18','I19','I33','I34','I35','I36','I39','I40','I41']:tech[cell]='Yes' if cell in ['I33','I34'] else 'No'
workbook.save(folder/'demo-company.xlsx')
workbook.close()
subprocess.run(['libreoffice','-env:UserInstallation=file://'+str(folder/'lo-profile'),'--headless','--convert-to','xlsx','--outdir',str(output),str(folder/'demo-company.xlsx')],check=True,timeout=180,capture_output=True)
recalculated=load_workbook(output/'demo-company.xlsx',data_only=True,read_only=True)
score=float(recalculated['Page 1 - ICV Summary']['G41'].value)*100
manifest=json.loads((root/'demo-assets/al-noor-complete/manifest.json').read_text())
report={'workbookSha256':digest,'source':manifest['sources'][1][1],'sourceCell':'Page 1 - ICV Summary!G41','workbookScore':f'{score:.4f}','applicationScore':manifest['result']['score'],'matches':f'{score:.4f}'==manifest['result']['score'],'reviewStatus':'AUTOMATED_PARITY_ONLY — practitioner review pending','engine':subprocess.check_output(['libreoffice','--version'],text=True).strip()}
(root/'demo-assets/al-noor-complete/workbook-verification.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report,indent=2))
assert report['matches'], 'Official workbook and application demo differ'
