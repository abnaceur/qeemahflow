"""Recalculate synthetic inputs in the downloaded official workbook using LibreOffice.
Never activates rules or fabricates practitioner approval. Does not redistribute workbook.
Run with a Python environment containing openpyxl, and LibreOffice installed.
"""
from pathlib import Path
from openpyxl import load_workbook
import hashlib,json,subprocess
root=Path(__file__).resolve().parents[1]
source=root/'.cache/sources/icv-template-sep-2025-v1.xlsx'
expected_hash='7eac85d3f342e952ba595ddc3efee73a560d35dfa24b244a96ecb7f726feda90'
assert hashlib.sha256(source.read_bytes()).hexdigest()==expected_hash
folder=root/'.cache/formula-parity';inputs=folder/'inputs';outputs=folder/'outputs'
inputs.mkdir(parents=True,exist_ok=True);outputs.mkdir(exist_ok=True)
scenarios=[
 ('service-zero',False,0,0,0,0,0,0,0),
 ('service-standard',False,250000,5,5000000,500000,0,40,100000),
 ('manufacturer-floor',True,200000,6,5000001,1000000,0.35,20,200000),
 ('service-investment-mid',False,1000000,44,75000000,1000000,0,70,300000),
 ('manufacturer-bonus',True,20000000,51,150000000,2000000,0.65,90,3000000),
 ('service-maximum',False,20000000,201,150000000,1000000,0,100,2000000),
 ('service-headcount-five',False,200001,5,100000000,750000,0,0,250000),
 ('manufacturer-headcount-fifty',True,0,50,0,0,0.4,50,100000),
]
for name,goods,emirati,headcount,assets,expat,itti,supplier_score,exports in scenarios:
 w=load_workbook(source)
 s=w['Page 1 - ICV Summary'];s['D24']='GOOD MANUFACTURER' if goods else 'SERVICE PROVIDER';s['H18']='Within UAE'
 spend=w['Page 3 -Third party spend'];spend['D7']=1000000;spend['E7']='Dubai';spend['F7']=supplier_score
 man=w['Page 2 - GOODS Manufactured'];man['F11']=1000000;man['I11']=1000000;man['J11']=supplier_score;man['L11']=100000
 inv=w['Page 4  - Investment'];inv['C8']=assets;inv['D8']='INSIDE UAE';inv['C9']=1000000;inv['D9']='OUTSIDE UAE';inv['C5']=1000000
 emp=w['Page 5 -Emiratization'];emp['C6']=10 if emirati else 0;emp['D6']=emirati;emp['E6']=0;emp['F6']=0
 ex=w['Page 6 - Expatriates'];ex['C5']=headcount;ex['D5']=expat;ex['E5']=0
 rev=w['Page 7 - Revenue'];rev['I5']=5000000;rev['I7']=0;rev['I8']=exports
 tech=w['Page 8 - AT and Sustainability'];tech['I14']=itti
 for cell in ['I16','I17','I18','I19','I33','I34','I35','I36','I39','I40','I41']:tech[cell]='Yes' if name in ['service-maximum','manufacturer-bonus'] else 'No'
 w.save(inputs/(name+'.xlsx'));w.close()
 print('Prepared',name,flush=True)
cmd=['libreoffice','-env:UserInstallation=file://'+str(folder/'lo-profile'),'--headless','--convert-to','xlsx','--outdir',str(outputs),*[str(inputs/(s[0]+'.xlsx')) for s in scenarios]]
subprocess.run(cmd,check=True,timeout=420,capture_output=True)
fixtures=[]
for name,goods,*_ in scenarios:
 w=load_workbook(outputs/(name+'.xlsx'),read_only=True,data_only=True)
 def cell(sheet,key):
  value=w[sheet][key].value
  if value in [None,'']:return '0'
  if isinstance(value,str) and value.startswith('#'):raise ValueError((sheet,key,value))
  return str(value)
 d={
 'cost.weighted':cell('Page 2 - GOODS Manufactured','R10099') if goods else cell('Page 3 -Third party spend','G10002'),
 'cost.base':cell('Page 2 - GOODS Manufactured','F10100') if goods else cell('Page 3 -Third party spend','D10002'),
 'emirati.cost':cell('Page 5 -Emiratization','I6'),'emirati.count':cell('Page 5 -Emiratization','C6'),
 'expat.cost':cell('Page 6 - Expatriates','G5'),'expat.count':cell('Page 6 - Expatriates','C5'),
 'assets.uae':cell('Page 4  - Investment','D504'),'assets.total':cell('Page 4  - Investment','C501'),'assets.previous_uae':cell('Page 4  - Investment','C5'),
 'revenue.export':cell('Page 7 - Revenue','I8'),'revenue.total':cell('Page 7 - Revenue','I9'),
 'company.within_uae':'1','technology.itti':cell('Page 8 - AT and Sustainability','I14'),
 'sustainability.certification':'1' if name in ['service-maximum','manufacturer-bonus'] else '0',
 'sustainability.policies':'4' if name=='service-maximum' else '0',
 }
 score=float(cell('Page 1 - ICV Summary','G41'))*100
 fixtures.append({'name':name,'companyType':'GOODS_MANUFACTURER' if goods else 'SERVICE_PROVIDER','inputs':d,'expected':f'{score:.4f}','sourceCell':'Page 1 - ICV Summary!G41','workbookHash':expected_hash})
 print(name,score,flush=True)
 w.close()
result={'sourceUrl':'https://moiat.gov.ae/-/media/site/moiat/programs/icv-formula/icv-template-sep-2025-v1.ashx','sourceSha256':expected_hash,'referenceEngine':subprocess.check_output(['libreoffice','--version'],text=True).strip(),'practitionerReview':'PENDING','fixtures':fixtures}
(root/'fixtures/synthetic/official-workbook-parity.json').write_text(json.dumps(result,indent=2)+'\n')
