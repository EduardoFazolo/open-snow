import os,sys,json,subprocess
from pathlib import Path
os.chdir(Path(__file__).resolve().parent)
sys.path.insert(0,'raw/lib')
for key in ['OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','VECLIB_MAXIMUM_THREADS']:os.environ[key]='1'
from scipy.ndimage import gaussian_filter1d,maximum_filter1d
import numpy as np,soundfile as sf,pyloudnorm as pyln
from scipy import signal as s
F=48000
spec=json.load(open('spec.json'))
out=Path('../../../../public/audio/v2/world')
meter=pyln.Meter(F)
def db(x):return 20*np.log10(np.maximum(1e-12,x))
def rms(x):return np.sqrt(np.mean(x**2))
def filt(x,f,kind,n=2):return s.sosfilt(s.butter(n,f,kind,fs=F,output='sos'),x,axis=0)
def read(k,i):
 x,f=sf.read('raw/'+k+str(i)+'.wav',always_2d=True)
 assert f==F
 return filt(x,38,'highpass')
def stats(x):
 z=x.mean(1);a=z[:len(z)//2400*2400].reshape(-1,2400)
 v=np.percentile(db(np.sqrt((a*a).mean(1))),[10,90])
 p=abs(np.fft.rfft(a[::4]*np.hanning(2400)))**2
 return [v[1]-v[0],10*np.log10(p[:,:20].sum()/p.sum()),10*np.log10(p[:,175:].sum()/p.sum())]
def bed(k):
 parts=[]
 for i in range(2):
  if k=="forest_day":
   # Extract diffuse spruce movement, with a different canopy source for width.
   a=read("forest_wind",i);b=read("forest_wind",1-i)
   near=filt((a[:,0]-a[:,1])/2,2200,"lowpass")
   far=filt(np.roll(b.mean(1),17*F),520,"lowpass")
   near/=rms(near);far/=rms(far)
   x=np.stack([near+.56*far,near-.56*far],1)
  else:x=read(k,i)
  if k=="chairlift_ride":
   air=read("chair_air",i)
   x+=air*(.60*rms(x)/rms(air))
  def cost(j):
   a=x[j*F:(j+56)*F];e=db(np.sqrt((a.reshape(-1,4800,2)**2).mean((1,2))))
   return e.max()-np.median(e)+np.maximum(-85-e,0).mean()
  j=2 if k=="rush_slow" and i==1 else min(range(1,6),key=cost)
  x=x[j*F:(j+56)*F]
  if k=='rush_slow' and i==1:
   # Remove outlier impulses and close the gaps with equal-power overlaps.
   for center in (27.65,12.8):
    pos=round((center-j)*F);n=F//2
    t=np.linspace(0,np.pi/2,n)[:,None]
    splice=x[pos-n:pos]*np.cos(t)+x[pos+F:pos+F+n]*np.sin(t)
    x=np.concatenate([x[:pos-n],splice,x[pos+F+n:]])
   # Retain continuous previously unused material at the end.
   src=read(k,i);x=np.concatenate([x,src[(j+56)*F:]])[:56*F]
   if len(x)<56*F:raise ValueError(j)
  mid=x.mean(1);side=(x[:,0]-x[:,1])/2
  side*=min(3 if k=="gondola_ride" else 2,.65*rms(mid)/max(1e-9,rms(side)))
  x=np.stack([mid+side,mid-side],1)
  h=stats(x)[2]
  if h>-20:
   l=filt(x,1450,'lowpass')
   x=l+(x-l)*10**((-21-h)/20)
  x=filt(x,10500,'lowpass')
  x*=10**((-26-meter.integrated_loudness(x))/20)
  parts.append(x)
 n=8*F;t=np.linspace(0,np.pi/2,n)[:,None]
 def join(a,b):return a[-n:]*np.cos(t)+b[:n]*np.sin(t)
 a,b=parts
 x=np.concatenate([a[n:-n],join(a,b),b[n:-n],join(b,a)])
 # Expand existing slow fluctuations. Preserve continuity across the wrap.
 env=db(np.sqrt((x.reshape(-1,2400,2)**2).mean((1,2))))
 slow=gaussian_filter1d(env,14,mode='wrap')
 span=np.diff(np.percentile(slow,[10,90]))[0]
 gain=(slow-slow.mean())*np.clip(8/max(.1,span)-1,0,4)
 x*=10**(np.interp(np.arange(len(x))/2400-.5,np.arange(len(env)),gain.clip(-5,4),period=len(env))[:,None]/20)
 # Prefer a low-amplitude crossing on both channels in a quiet interval.
 j=np.argmin(env[30:-30])+30
 a=x[j*2400:(j+1)*2400]
 x=np.roll(x,-j*2400-np.argmin(np.max(abs(a),axis=1)),axis=0)
 for _ in range(3):
  x*=10**((-26-meter.integrated_loudness(x))/20)
  if abs(x).max()<.48:break
  pk=db(abs(x).reshape(-1,480,2).max((1,2)))
  reduction=gaussian_filter1d(np.maximum(0,maximum_filter1d(pk,25,mode="wrap")+7),4,mode="wrap")
  x*=10**(-np.interp(np.arange(len(x))/480-.5,np.arange(len(pk)),reduction,period=len(pk))[:,None]/20)
 return x
def bank(k):
 count,d,_,need=spec['events'][k];pool=[]
 for i in range(1 if k=="branch_snow" else 3 if k in ("far_voices","chair_creak","snow_settle") else 2):
  x=(read({"far_voices":"far_voices_extra","chair_creak":"chair_flex","snow_settle":"powder_shift"}[k],0) if i==2 else read(k,i)).mean(1)
  if i==2:count=10 if k=="far_voices" else 12
  if k=="sheave_clack":x=filt(x,1900,"lowpass")
  x=x/rms(x)
  for j,a in enumerate(np.split(x,count)):
   env=db(np.sqrt((a.reshape(-1,960)**2).mean(1)))
   m=env.max();edge=max(env[:5].mean(),env[-5:].mean())
   score=min(35,m-edge)+min(20,m-np.median(env))-max(0,m-26)
   if k in ["chair_creak","snow_settle"]:
    score+=min(30,200*(abs(a)>abs(a).max()*.08).sum()/F)
   if k=="chair_creak" and i==1 and j==5:continue
   if k=="far_voices" and i==0 and j in [0,1,2,4]:continue
   if k in ['gust' ,'flag_flap','groomer_far','avalanche_blast_far']:
    length=20 if k=='groomer_far' else d-1
    start=F*(d-length)//2; a=a[start:start+length*F];fade=.65
   else:
    at=np.where(env>max(m-32,np.percentile(env,15)+5))[0]
    if not len(at):continue
    a=a[max(0,at[0]-7)*960:(at[-1]+24)*960];fade=.045
   a=a.copy();n=min(len(a)//3,round(F*fade))
   a[:n]*=np.sin(np.linspace(0,np.pi/2,n))**2
   a[-n:]*=np.cos(np.linspace(0,np.pi/2,n))**2
   pool.append((score,i,j,a))
 if k=="branch_snow":
  for j,(a,b,delay) in enumerate([(2,7,.34),(4,0,.68),(6,3,.49),(8,1,.81)]):
   u,v=pool[a][-1],pool[b][-1];offset=round(delay*F)
   u=s.resample_poly(u,[88,94,109,116][j],100)
   v=s.resample_poly(v,[105,112,91,96][j],100)
   layer=np.zeros(max(len(u),len(v)+offset))
   layer[:len(u)]+=u
   layer[offset:offset+len(v)]+=.68*v
   pool.append((0,2,j,layer))
 chosen=sorted(pool,reverse=True)[:need]
 quotas={"far_voices":[3,2,5],"chair_creak":[1,1,8],"snow_settle":[1,1,6]}
 if k in quotas:
  chosen=[]
  for i,n in enumerate(quotas[k]):
   candidates=sorted((a for a in pool if a[1]==i),reverse=True)
   picked=[]
   for item in candidates:
    if k=="snow_settle":
     a=item[-1][::8]
     if any(abs(s.correlate(a,b,method="fft")).max()>.63*np.sqrt((a@a)*(b@b))
            for b in (v[-1][::8] for v in chosen+picked)):continue
    picked.append(item)
    if len(picked)==n:break
   chosen.extend(picked)
 assert len(chosen)==need
 peak=np.median([abs(a).max() for _,_,_,a in chosen])
 chunks=[];times=[];offset=0
 for _,i,j,a in chosen:
  measured=abs(a).max()
  a*=np.clip(measured,peak*.55,peak*1.7)/measured
  chunks.extend([a,np.zeros(4800)]);times.append([offset/F,len(a)/F]);offset+=len(a)+4800
 x=np.concatenate(chunks)
 return x*.51/abs(x).max(),times,[[i,j] for _,i,j,a in chosen]
def codec(x,k):
 path='raw/'+k+'.opus'
 ch=1 if x.ndim==1 else 2
 subprocess.run(['ffmpeg','-loglevel','error','-y','-f','f32le','-ar','48000','-ac',str(ch),'-i','-','-c:a','libopus','-threads','1','-b:a','88k' if ch==2 else '60k','-vbr','constrained',path],input=x.astype('f').tobytes(),check=True)
 y=np.frombuffer(subprocess.check_output(['ffmpeg','-loglevel','error','-i',path,'-f','f32le','-']),dtype='f').reshape(-1,ch)
 assert len(y)==len(x)
 tp=db(max(np.max(abs(s.resample_poly(a,4,1,axis=0))) for a in np.array_split(y,24)))
 return y,tp
def build(k):
 isbed=k in spec['beds'];file=k+'.opus'
 if isbed:x=bed(k)
 else:x,times,picks=bank(k)
 for i in range(3):
  y,tp=codec(x,k)
  if tp<=-3.1:break
  x*=10**((-3.5-tp)/20)
 assert tp<=-3
 q=dict(dbtp=float(tp),dc=float(abs(y.mean(0)).max()))
 if isbed:
  z=y.mean(1);c=s.correlate(z,z,mode='full',method='fft')[len(z)-1:]
  q.update(ac=float(abs(c[F:]).max()/c[0]),corr=float(np.corrcoef(y.T)[0,1]),seam=float(abs(y[0]-y[-1]).max()/rms(np.diff(y,axis=0))),swing_low_high=stats(y))
  data=dict(file=file,seconds=len(y)/F,lufs=round(float(meter.integrated_loudness(y)),2),suggested_db=spec['beds'][k][0])
 else:
  q.update(selection=picks)
  data=dict(file=file,takes=times,gain_note='Mono spatial source. Preserve relative take levels. Family peak %.1f dBTP.'%tp)
 Path('raw/'+file).replace(out/file)
 for path,init in [(out/'manifest.json',{'textures':{},'takes':{}}),(Path('measurements.json'),{})]:
  obj=json.load(path.open()) if path.exists() else init
  if init:obj['textures' if isbed else 'takes'][k]=data
  else:obj[k]=q
  tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(obj,indent=2)+'\n');tmp.replace(path)
 print(k,data.get('lufs'),str(q)[:185],flush=True)
if __name__=='__main__':
 for k in sys.argv[1:] or [*spec['beds'],*spec['events']]:
  if not sys.argv[1:] and ((out/(k+'.opus')).exists() or not all(Path(("forest_wind" if k=="forest_day" else k)+str(i)+".json").exists() for i in range(1 if k=="branch_snow" else 2))):continue
  build(k)
