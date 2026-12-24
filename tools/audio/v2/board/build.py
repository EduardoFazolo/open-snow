"""Run from this directory with numpy scipy pyloudnorm soundfile and FFmpeg."""
import json,sys,subprocess
from pathlib import Path
import numpy as np, soundfile as sf, pyloudnorm as loud
from scipy import signal as sig, ndimage as nd
S=48000
out=Path('../../../../public/audio/v2/board')
meter=loud.Meter(S)
def db(x):return 20*np.log10(np.maximum(x,1e-10))
def amp(x):return 10**(x/20)
def level(x):return db(np.sqrt(np.mean(x*x)))
def env(x,n=2400):return db(np.sqrt(np.mean(x[:len(x)//n*n].reshape(-1,n*x.shape[1])**2,axis=1)))
def bands(x):
 f,p=sig.welch(x.mean(1),S,nperseg=4096)
 b=np.array([p[(f>=a)&(f<b)].sum() for a,b in zip([0,400,1200,3500],[400,1200,3500,24001])])
 return db(np.sqrt(b/(b[0]+1e-18)))
def ac(x):
 a=x.mean(1)[::4]; c=sig.correlate(a,a,method='fft')[len(a)-1:]
 return float(np.max(abs(c[3600:]))/c[0])
def read(n,d):
 x,s=sf.read('raw/'+n+'.wav',start=d['start']*S,stop=d['end']*S,always_2d=True)
 assert s==S and len(x)==(d['end']-d['start'])*S,n
 return sig.sosfilt(sig.butter(3,33,'high',fs=S,output='sos'),x,axis=0)
def sources(names):
 for n in names:
  if not Path(n+'.json').exists():continue
  a=json.load(open(n+'.json'))
  if 'sections' not in a:continue
  for d in a['sections']:yield n,d['label'],read(n,d)
def encode(k,x):
 p=Path('raw')/(k+'.opus')
 subprocess.run(['ffmpeg','-threads','1','-loglevel','error','-y','-f','f32le','-ar','48000','-ac',str(x.shape[1]),'-i','-','-c:a','libopus','-b:a','120k' if x.shape[1]==2 else '92k','-vbr','constrained','-f','opus',str(p)],input=x.astype('<f4').tobytes(),check=True)
 y,s=sf.read(p,always_2d=True);assert s==S and len(y)==len(x)
 p.replace(out/p.name)
 return y
def peak(x):return float(db(abs(sig.resample_poly(x,4,1,axis=0)).max()))
def loop(k,options):
 scores=[]
 for n,x in options:
  for offset in range(2,len(x)//S-46,5):
   z=x[offset*S:(offset+45)*S]
   e=env(z); q=np.percentile(e,[1,10,90,99])
   score=abs(q[2]-q[1]-11)*.4+max(0,q[3]-q[0]-21)+max(0,db(abs(z).max())-level(z)-19)+abs(bands(z)[2]+13)*.16
   scores.append((score,n,offset,z))
 best=[]
 for name in sorted(set(a[1] for a in scores)):
  v=min((a for a in scores if a[1]==name),key=lambda t:t[0])
  best.append((v[0]+max(0,ac(v[3])-.04)*150,*v[1:]))
 score,n,start,x=min(best,key=lambda t:t[0])
 x=x.mean(1,keepdims=True)*.58+x*.42
 body=k=='board_body'
 shift=-1.5 if 'powder' in k else 2 if 'hard' in k or k=='spray_fall' else 0
 target=np.array([0,-7,-13,-18])+[0,shift*.5,shift,shift]
 if body:target=np.array([0,-16,-30,-40])
 e=env(x); trend=nd.gaussian_filter1d(e,23); fine=nd.gaussian_filter1d(e-trend,1)
 # Preserve the lighter envelope treatment on turns and detail layers.
 gentle=k.startswith("carve") or k in ("spray_fall","board_body")
 strength,limit,tolerance=(4,6,1.2) if gentle else (4.25,9,.8)
 gain=np.clip((np.median(trend)-trend)*.78,-14,14)+np.clip(fine*(np.clip(strength/(fine.std()+.01),.5,limit)-1),-9,9)
 x*=amp(np.interp(np.arange(len(x))/2400,np.arange(len(e))+.5,gain))[:,None]
 for _ in range(4):
  if np.max(abs(target[1:]-bands(x)[1:]))<tolerance:break
  g=np.clip(target-bands(x),-16,16)
  h=sig.firwin2(1025,[0,310,490,1100,1350,3200,3800,9400,15000,24000],amp(g[[0,0,1,1,2,2,3,3,3,3]]+np.array([0]*8+[-5,-25])),fs=S)
  x=sig.oaconvolve(x,h[:,None],mode='same',axes=0)
 # Some alternate skids came back dual mono. Use only the stereo
 # difference of the corresponding first take, following the main envelope.
 if k.startswith('skid') and n=='skidAlt':
  side=min((a for a in scores if a[1]=='skid'),key=lambda a:a[0])[3]
  side=sig.sosfilt(sig.butter(2,140,'high',fs=S,output='sos'),(side[:,0]-side[:,1])[:,None],axis=0)
  follow=nd.gaussian_filter1d(env(x)-env(side),2)
  side*=amp(np.interp(np.arange(len(x))/2400,np.arange(len(e))+.5,follow)-14)[:,None]
  x+=side*np.array([[1,-1]])
 l=3*S; t=np.linspace(0,np.pi/2,l)[:,None]
 y=x[l:].copy(); y[-l:]=x[-l:]*np.cos(t)+x[:l]*np.sin(t)
 y*=amp(-23-meter.integrated_loudness(y))
 for _ in range(2):
  m=nd.maximum_filter1d(abs(y).max(1),961,mode='wrap')
  y*=nd.uniform_filter1d(np.minimum(1,.55/np.maximum(m,.001)),801,mode='wrap')[:,None]
  y*=amp(-23-meter.integrated_loudness(y))
 # Place boundary at quiet area. Short fades protect against decoder start-up.
 j=np.argmin(nd.uniform_filter1d((y*y).mean(1),480,mode='wrap'))
 y=np.roll(y,-j,axis=0); fade(y,144,144)
 z=encode(k,y); tp=peak(z)
 if tp>-3:z=encode(k,y*amp(-3.6-tp));tp=peak(z)
 e=env(z); lu=meter.integrated_loudness(z)
 stats=dict(source=n,offset=start,peak=tp,dc=float(abs(z.mean(0)).max()),seam=float(db(abs(z[0]-z[-1]).max())),ac=ac(z),bands=bands(z).round(2).tolist(),swing=float(np.diff(np.percentile(e,[10,90]))[0]),corr=float(np.corrcoef(z.T)[0,1]))
 print(k,n,round(lu,2),*[round(stats[f],3) for f in ['peak','ac','swing','seam']],stats['bands'],flush=True)
 return dict(file=k+'.opus',seconds=len(z)/S,lufs=round(lu,2)),stats
def fade(x,a,b):
 x[:a]*=np.linspace(0,1,a)[:,None];x[-b:]*=np.linspace(1,0,b)[:,None]
def run(names,fn,mode):
 m=out/'manifest.json'; data=json.load(open(m)) if m.exists() else json.load(open('raw/stage.json')) if Path('raw/stage.json').exists() else dict(textures={},takes={})
 log=Path('measurements.json');stats=json.load(open(log)) if log.exists() else {}
 keys={}
 for n,k,x in sources(names):keys.setdefault(k,[]).append((n,x.astype('float32')))
 for k,opts in keys.items():
  item,info=fn(k,opts)
  if item:data[mode][k]=item;stats[k]=info
  log.write_text(json.dumps(stats,indent=2)+'\n')
 def publish():
  tmp=out/'manifest.tmp';tmp.write_text(json.dumps(data,indent=2)+'\n');tmp.replace(m)
 if m.exists() or all(k in data['takes'] for k in ['edge_bite','step_cold_pack','powder_burst']) and len(data['textures'])>=15:publish()
 else:Path('raw/stage.json').write_text(json.dumps(data))
if __name__=='__main__':run(sys.argv[1:],loop,'textures')
