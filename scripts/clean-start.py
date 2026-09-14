import subprocess,json,pathlib,time,urllib.request
project='qeemahflow-cleancheck';folder=pathlib.Path('.cache/clean-start');folder.mkdir(exist_ok=True)
config=json.loads(subprocess.check_output(['docker','compose','config','--format','json']));config['name']=project
config['services'].pop('minio',None)
for service,spec in config['services'].items():
 if 'image' not in spec:spec['image']='qeemahflow-'+service
 spec.pop('build',None);spec.pop('container_name',None)
 if 'ports' in spec:
  for port in spec['ports']:port['published']='0'
for v in config.get('volumes',{}).values():v.pop('name',None)
for n in config.get('networks',{}).values():n.pop('name',None)
path=folder/'compose.json';path.write_text(json.dumps(config));path.chmod(0o600)
command=['docker','compose','-p',project,'-f',str(path)]
start=time.monotonic();report={'startedAt':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'freshVolumes':True,'existingProjectUntouched':True}
try:
 with (folder/'startup.log').open('w') as log:subprocess.run(command+['up','-d','--no-build'],stdout=log,stderr=log,check=True)
 binding=subprocess.check_output(command+['port','web','3000']).decode().strip();base='http://'+binding
 for attempt in range(90):
  try:
   with urllib.request.urlopen(base+'/api/v1/health',timeout=3) as r:
    if r.status==200:break
  except Exception:time.sleep(1)
 else:raise Exception('Clean API startup timeout')
 payload=json.dumps({'membershipId':'40000000-0000-4000-8000-000000000001'}).encode();request=urllib.request.Request(base+'/api/v1/auth/demo-session',data=payload,headers={'Content-Type':'application/json','Origin':'http://localhost:3000'})
 with urllib.request.urlopen(request,timeout=5) as r:cookie=r.headers['Set-Cookie'].split(';')[0]
 with urllib.request.urlopen(urllib.request.Request(base+'/api/v1/icv-cases',headers={'Cookie':cookie}),timeout=5) as r:cases=json.load(r)
 with urllib.request.urlopen(base,timeout=5) as r:html=r.read().decode()
 assert cases and 'Qeemah' in html
 report.update({'passed':True,'seconds':round(time.monotonic()-start,2),'seededCases':len(cases),'webAndApiHealthy':True,'migrationsAndSeedOnEmptyDatabase':True,'scope':'Fresh-volume startup and authenticated seeded-case read; full browser/OCR suite runs against main local stack'})
finally:
 subprocess.run(command+['down','-v'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=False)
 path.unlink(missing_ok=True)
pathlib.Path('docs/testing/clean-start.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
