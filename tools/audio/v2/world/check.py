from build import *
manifest=json.loads((out/'manifest.json').read_text())
metrics=json.load(open('measurements.json'))
total=sum(p.stat().st_size for p in out.iterdir())
print('bytes',total,'textures',len(manifest['textures']),'families',len(manifest['takes']))
assert total<=30000000
for k,info in {**manifest['textures'],**manifest['takes']}.items():
 path=out/info['file']
 assert path.is_file()
 q=metrics[k]
 assert q['dbtp']<=-3
 if k in spec['beds']:
  print(k,*[round(v,3) for v in [info['lufs'],q['dbtp'],q['ac'],q['corr'],q['seam'],*q['swing_low_high']]])
  assert info['seconds']>=90
 else:
  y=np.frombuffer(subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(path),'-ar','48000','-f','f32le','-']),dtype='f')
  end=-F; attacks=[];tails=[];peaks=[];gaps=[]
  assert len(info['takes'])==spec['events'][k][-1]
  for start,d in info['takes']:
   i=round(start*F);n=round(d*F)
   assert i-end>=.06*F and i+n<=len(y)
   if end>=0:gaps.append(db(abs(y[end+960:i-960]).max()))
   end=i+n;a=y[i:end]
   peaks.append(db(abs(a).max()))
   attacks.append(db(rms(a[:480]))-peaks[-1]);tails.append(db(rms(a[-480:]))-peaks[-1])
  print(k,len(peaks),*[round(float(v),1) for v in [min(peaks),max(peaks),max(attacks),max(tails),max(gaps)]])
print('missing',set(spec['beds'])-manifest['textures'].keys(),set(spec['events'])-manifest['takes'].keys())
