"""Run inside the CPU worker: docker compose exec -T ai-worker python < scripts/extraction-benchmark.py.
50 generated documents; no customer data. Reports measured results, not marketing accuracy.
"""
import io,json,time,hashlib,platform,urllib.request,uuid,subprocess
from PIL import Image,ImageDraw,ImageFont,ImageFilter
from openpyxl import Workbook
from reportlab.pdfgen import canvas
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',38)
results=[]
for kind in ['csv','xlsx','pdf','png-en','png-ar']:
 for index in range(10):
  expected={'afs.total_cost':str(100000+index*1000),'afs.revenue':str(250000+index*2000),'payroll.total':str(30000+index*100)}
  output=io.BytesIO()
  if kind=='csv':data=('field,value\n'+'\n'.join(k+','+v for k,v in expected.items())).encode();filename=f'afs-{index}.csv'
  elif kind=='xlsx':
   w=Workbook();s=w.active;s.title='Evidence';s.append(['field','value']);[s.append([k,v]) for k,v in expected.items()];w.save(output);data=output.getvalue();filename=f'payroll-{index}.xlsx'
  elif kind=='pdf':
   p=canvas.Canvas(output);p.setFont('Helvetica',14);p.drawString(60,790,'Synthetic company financial evidence')
   for j,(k,v) in enumerate(expected.items()):p.drawString(60,740-j*40,k+': '+v)
   p.save();data=output.getvalue();filename=f'financial-{index}.pdf'
  else:
   im=Image.new('RGB',(1500,550),'white');draw=ImageDraw.Draw(im)
   labels={'afs.total_cost':'إجمالي التكاليف','afs.revenue':'إجمالي الإيرادات','payroll.total':'إجمالي الرواتب'} if kind=='png-ar' else {'afs.total_cost':'Total costs','afs.revenue':'Total revenue','payroll.total':'Total payroll'}
   for j,(k,v) in enumerate(expected.items()):
    line=labels[k]+': '+v
    draw.text((60,70+j*100),line,font=font,fill='black',direction='rtl' if kind=='png-ar' else 'ltr')
   if index>=8:im=im.rotate(2,fillcolor='white').filter(ImageFilter.GaussianBlur(.5))
   im.save(output,format='PNG');data=output.getvalue();filename=f'{kind}-{index}.png'
  boundary=uuid.uuid4().hex;body=(f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{filename}"\r\nContent-Type: application/octet-stream\r\n\r\n').encode()+data+f'\r\n--{boundary}--\r\n'.encode();start=time.monotonic()
  req=urllib.request.Request('http://127.0.0.1:8100/extract',data=body,headers={'Content-Type':'multipart/form-data; boundary='+boundary})
  try:
   result=json.load(urllib.request.urlopen(req,timeout=150));fields=result['fields'];actual={f['key']:f['value'] for f in fields};correct=sum(actual.get(k)==v for k,v in expected.items());anchors=sum(bool(f.get('coordinates')) for f in fields);error=None
  except Exception as e:fields=[];correct=anchors=0;error=str(e)
  results.append({'file':filename,'class':kind,'sha256':hashlib.sha256(data).hexdigest(),'expectedFields':len(expected),'proposedFields':len(fields),'exactMatches':correct,'coordinateFields':anchors,'seconds':round(time.monotonic()-start,3),'error':error})
classes={}
for kind in sorted(set(r['class'] for r in results)):
 rows=[r for r in results if r['class']==kind];n=sum(r['expectedFields'] for r in rows);p=sum(r['proposedFields'] for r in rows);correct=sum(r['exactMatches'] for r in rows)
 classes[kind]={'documents':len(rows),'precision':round(correct/p,4) if p else None,'recall':round(correct/n,4),'coordinateCoverage':sum(r['coordinateFields'] for r in rows)/p if p else None,'meanSeconds':round(sum(r['seconds'] for r in rows)/len(rows),3)}
print(json.dumps({'syntheticOnly':True,'documentCount':len(results),'python':platform.python_version(),'tesseract':subprocess.check_output(['tesseract','--version'],text=True).splitlines()[0],'humanApproval':'Required for every material field','humanCorrectionTime':'Not measured: requires participant study','limitations':'Synthetic label-based documents. Does not establish production accuracy or financial-statement table comprehension. Arabic and degraded scans may require manual extraction.','classes':classes,'documents':results},indent=2))
