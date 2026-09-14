"""Local, bounded document parsing. No model tools, outbound document calls or trusted approvals."""
import asyncio
import sys
import csv
import io
import json
import os
import re
import subprocess
import tempfile
import zipfile
from pathlib import Path
from fastapi import FastAPI, UploadFile, HTTPException, Form
from fastapi.responses import Response
from PIL import Image
from pypdf import PdfReader
from openpyxl import load_workbook
from pydantic import BaseModel, Field

app = FastAPI(title='QeemahFlow local evidence processor', version='0.2.0')
MAX_BYTES=20*1024*1024
Image.MAX_IMAGE_PIXELS=30_000_000
LABELS={
 'afs.entity_name':['entity','legal entity','company name','اسم المنشأة','اسم الشركة'],
 'afs.period_end':['period end','financial year end','نهاية الفترة','نهاية السنة المالية'],
 'afs.issue_date':['issue date','audit issue date','تاريخ الإصدار'],
 'afs.total_cost':['total costs','total cost','إجمالي التكاليف'],
 'afs.revenue':['total revenue','revenue','إجمالي الإيرادات'],
 'afs.standalone':['standalone','قوائم مستقلة'],
 'afs.audited':['audited','مدققة'],
 'payroll.total':['total payroll','إجمالي الرواتب'],
 'assets.total':['total assets','إجمالي الأصول'],
}

def inspect_xlsx(data):
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        entries=archive.infolist()
        if len(entries)>5000 or sum(e.file_size for e in entries)>100*1024*1024:
            raise ValueError('Archive exceeds expanded size limits')
        if any(e.file_size>20*1024*1024 or e.file_size/max(1,e.compress_size)>200 for e in entries):
            raise ValueError('Suspicious archive compression')
        names=archive.namelist()
        if '[Content_Types].xml' not in names or 'xl/workbook.xml' not in names:
            raise ValueError('Not an Excel workbook')
        if any('vbaproject' in n.lower() or 'externallinks/' in n.lower() or n.startswith('/') or '..' in n.split('/') for n in names):
            raise ValueError('Macros, external links or unsafe archive paths are not supported')

def spreadsheet(data,filename):
    tables=[]
    if filename.lower().endswith('.csv'):
        text=data.decode('utf-8-sig')
        rows=list(csv.reader(io.StringIO(text)))
        if len(rows)>10001 or any(len(r)>100 for r in rows):raise ValueError('Spreadsheet limit: 15,000 rows and 100 columns')
        tables=[{'sheet':'CSV','headers':rows[0] if rows else [],'rows':rows[1:]}]
    else:
        inspect_xlsx(data)
        wb=load_workbook(io.BytesIO(data),read_only=True,data_only=False,keep_links=False)
        if len(wb.worksheets)>30:raise ValueError('Workbook exceeds 30-sheet limit')
        for sheet in wb:
            if sheet.max_row>15001 or sheet.max_column>100:raise ValueError('Spreadsheet limit: 15,000 rows and 100 columns')
            rows=[]
            for row in sheet.iter_rows():
                values=[]
                for c in row:
                    if c.data_type=='f': values.append(None) # Never execute user spreadsheet formulas.
                    else: values.append('' if c.value is None else str(c.value)[:2000])
                rows.append(values)
            tables.append({'sheet':sheet.title,'headers':rows[0] if rows else [],'rows':rows[1:]})
        wb.close()
    return tables

def ocr_image(image_path,page):
    output=subprocess.run(['tesseract',str(image_path),'stdout','-l','eng+ara','--psm','6','tsv'],capture_output=True,timeout=45,check=True).stdout.decode()
    words=list(csv.DictReader(io.StringIO(output),delimiter='\t'))
    with Image.open(image_path) as im:width,height=im.size
    groups={}
    for w in words:
        if not w.get('text','').strip() or float(w.get('conf','-1'))<0:continue
        group=(w['block_num'],w['par_num'],w['line_num']);groups.setdefault(group,[]).append(w)
    lines=[]
    for ws in groups.values():
        x=min(int(w['left']) for w in ws);y=min(int(w['top']) for w in ws)
        right=max(int(w['left'])+int(w['width']) for w in ws);bottom=max(int(w['top'])+int(w['height']) for w in ws)
        lines.append({'text':' '.join(w['text'] for w in ws),'page':page,'confidence':sum(float(w['conf']) for w in ws)/len(ws)/100,'box':[x/width,y/height,right/width,bottom/height]})
    return lines

def fields_from_lines(lines):
    fields=[]
    for line in lines:
        text=line['text'].translate(str.maketrans('٠١٢٣٤٥٦٧٨٩','0123456789'))
        for key,labels in LABELS.items():
            aliases=[re.escape(key),*[re.escape(label) for label in labels]]
            match=re.match(r'^\s*(?:'+ '|'.join(aliases)+r')\s*[:=：]\s*(.{1,500})$',text,re.I)
            if match:
                fields.append({'key':key,'value':match.group(1).strip(),'source':f"page {line['page']}, line: {line['text'][:100]}",'confidence':round(line['confidence'],4),'coordinates':{'page':line['page'],'boundingBox':line.get('box')}})
    return fields

def extract_local(data,filename):
    if filename.lower().endswith(('.xlsx','.csv')):
        tables=spreadsheet(data,filename);fields=[]
        for t in tables:
            if 'field' in t['headers'] and 'value' in t['headers']:
                ki=t['headers'].index('field');vi=t['headers'].index('value')
                for i,row in enumerate(t['rows'],2):
                    if max(ki,vi)>=len(row) or not row[vi]:continue
                    key=str(row[ki])
                    if not re.fullmatch(r'[a-z][a-z0-9_.]{0,99}',key):continue
                    fields.append({'key':key,'value':str(row[vi])[:500],'source':f"{t['sheet']}! row {i}, column {vi+1}",'confidence':1,'coordinates':{'sheet':t['sheet'],'row':i,'column':vi+1}})
        return {'schemaVersion':'1.0','processor':'openpyxl-csv/2.0','status':'NEEDS_HUMAN_REVIEW','fields':fields,'tables':tables,'pages':[]}
    lines=[]
    with tempfile.TemporaryDirectory() as folder:
        path=Path(folder)/('source.pdf' if data.startswith(b'%PDF-') else 'source.png');path.write_bytes(data)
        if data.startswith(b'%PDF-'):
            reader=PdfReader(io.BytesIO(data))
            if reader.is_encrypted or len(reader.pages)>100:raise ValueError('PDF encrypted or over 100 pages')
            for i,p in enumerate(reader.pages,1):
                text=p.extract_text() or ''
                if len(text.strip())>=25:
                    lines.extend({'text':s,'page':i,'confidence':0.98} for s in text.splitlines() if s.strip())
                else:
                    output=Path(folder)/f'page-{i}'
                    subprocess.run(['pdftoppm','-f',str(i),'-l',str(i),'-scale-to','2000','-png','-singlefile',str(path),str(output)],timeout=30,capture_output=True,check=True)
                    lines.extend(ocr_image(str(output)+'.png',i))
        else:
            with Image.open(io.BytesIO(data)) as im:
                if im.width*im.height>30_000_000:raise ValueError('Image too large')
                im.convert('RGB').save(path)
            lines=ocr_image(path,1)
    return {'schemaVersion':'1.0','processor':'pypdf+tesseract-eng-ara/2.0','status':'NEEDS_HUMAN_REVIEW','fields':fields_from_lines(lines),'tables':[],'pages':lines[:10000]}

@app.get('/health')
def health():return {'status':'ok','profile':os.getenv('PARSER_PROFILE','local-cpu'),'ocrEnabled':True,'languages':['en','ar']}

@app.post('/extract')
async def extract(file:UploadFile):
    data=await file.read(MAX_BYTES+1)
    if len(data)>MAX_BYTES:raise HTTPException(413,'File exceeds processing limit')
    try:
        def isolated():
            result=subprocess.run([sys.executable,'parser_child.py',file.filename or ''],input=data,capture_output=True,timeout=130,check=True)
            return json.loads(result.stdout)
        return await asyncio.to_thread(isolated)
    except Exception as e:raise HTTPException(422,'Document cannot be parsed safely: '+str(e)[:160])

@app.post('/preview')
async def preview(file:UploadFile,page:int=Form(1)):
    data=await file.read(MAX_BYTES+1)
    if len(data)>MAX_BYTES or page<1 or page>100:raise HTTPException(413,'Preview limits exceeded')
    try:
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'source.pdf';path.write_bytes(data)
            if data.startswith(b'%PDF-'):
                reader=PdfReader(io.BytesIO(data))
                if reader.is_encrypted or page>len(reader.pages):raise ValueError('Invalid page')
                output=Path(folder)/'page'
                subprocess.run(['pdftoppm','-f',str(page),'-l',str(page),'-scale-to','1800','-png','-singlefile',str(path),str(output)],capture_output=True,timeout=30,check=True)
                return Response((Path(str(output)+'.png')).read_bytes(),media_type='image/png')
            with Image.open(io.BytesIO(data)) as im:
                im.thumbnail((1800,1800));out=io.BytesIO();im.convert('RGB').save(out,format='PNG');return Response(out.getvalue(),media_type='image/png')
    except Exception:raise HTTPException(422,'Cannot render this page safely')

class ReportRequest(BaseModel):
    title:str=Field(max_length=200)
    language:str='en'
    lines:list[str]=Field(max_length=2000)

@app.post('/report')
def report(data:ReportRequest):
    from reportlab.pdfgen import canvas
    import arabic_reshaper
    from bidi.algorithm import get_display
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    font='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
    pdfmetrics.registerFont(TTFont('Local',font))
    out=io.BytesIO();pdf=canvas.Canvas(out);pdf.setTitle(data.title);y=795
    for line in [data.title,'QeemahFlow — preparation report, not an official certificate','',*data.lines]:
        for offset in range(0,max(1,len(line)),85):
            if y<55:pdf.showPage();y=795
            text=line[offset:offset+85]
            if data.language=='ar':text=get_display(arabic_reshaper.reshape(text))
            pdf.setFont('Local',10)
            if data.language=='ar':pdf.drawRightString(550,y,text)
            else:pdf.drawString(45,y,text)
            y-=17
    pdf.save();return Response(out.getvalue(),media_type='application/pdf')

@app.post('/fill-workbook')
async def fill_workbook(file:UploadFile,mapping:str=Form(...)):
    data=await file.read(MAX_BYTES+1)
    if len(data)>MAX_BYTES:raise HTTPException(413,'Workbook too large')
    try:
        inspect_xlsx(data);cells=json.loads(mapping)
        if len(cells)>2000:raise ValueError('Too many cell mappings')
        wb=load_workbook(io.BytesIO(data),keep_links=False)
        for entry in cells:
            sheet,cell,value=entry['sheet'],entry['cell'],entry['value']
            if sheet not in wb.sheetnames or not re.fullmatch('[A-Z]{1,3}[1-9][0-9]{0,5}',cell):raise ValueError('Invalid sheet/cell')
            target=wb[sheet][cell]
            if target.data_type=='f':raise ValueError('Cannot overwrite a formula cell')
            if not isinstance(value,str) or not re.fullmatch(r'\d+(\.\d{1,6})?',value):raise ValueError('Mapped ICV input must be a nonnegative numeric value')
            value=float(value)
            if value>1e15:raise ValueError('Mapped value exceeds numeric bounds')
            target.value=value
        # Excel must recalculate: openpyxl does not evaluate formulas or certify
        # cached results. Never present this export as a recalculated score.
        from openpyxl.workbook.properties import CalcProperties
        wb.calculation=CalcProperties(calcId=0,fullCalcOnLoad=True,forceFullCalc=True,calcMode='auto')
        out=io.BytesIO();wb.save(out);return Response(out.getvalue(),media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    except Exception as e:raise HTTPException(422,'Workbook mapping rejected: '+str(e)[:120])
