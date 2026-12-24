from shots import *
m=json.loads((out/'manifest.json').read_text())
assert set(m['takes'])==set(counts) and len(m['textures'])==18
size=sum(f.stat().st_size for f in out.iterdir())
assert size<=16000000
print(size,'bytes,',sum(counts.values()),'events')
stats=json.loads(Path('measurements.json').read_text())
for k,v in m['takes'].items():
 x,s=sf.read(out/v['file'],always_2d=True)
 assert s==S and x.shape[1]==1 and len(v['takes'])==counts[k]
 last=0
 for t,d in v['takes']:
  i=round(t*S);j=i+round(d*S)
  assert i-last>=.06*S and j<=len(x)
  assert db(abs(x[last+960:i-960]).max())<-55,(k,t)
  assert abs(x[i:j]).max()>.01
  if k=='tumble':assert 1.5<=d<=3
  if k=='powder_burst':assert .7<=d<=1.8
  last=j
 assert peak(x)<=-3,k
for k,v in m['textures'].items():
 x,s=sf.read(out/v['file'],always_2d=True)
 assert s==S and x.shape[1]==2 and len(x)==round(v['seconds']*S) and v['seconds']>=40
 assert abs(meter.integrated_loudness(x)-v['lufs'])<.01
 a=x.mean(1);c=sig.correlate(a,a,method='fft')[len(a)-1:]; r=abs(c[int(.3*S):]).max()/c[0]
 p=peak(x);q=stats[k]
 print(k,'peak ac dc corr seam swing',*[round(t,5) for t in [p,r,q['dc'],q['corr'],q['seam'],q['swing']]],flush=True)
 assert p<=-3 and q['dc']<.001 and r<.15 and q['seam']<-48 and q['corr']>0
 q['full_rate_ac']=float(r)
Path('measurements.json').write_text(json.dumps(stats,indent=2)+'\n')
