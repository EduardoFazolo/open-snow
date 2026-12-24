from build import *
counts=dict(edge_bite=12,edge_release=8,powder_burst=12,chunk_patter=10,pop=8,land_powder=10,land_piste_light=10,land_piste_heavy=8,tumble=6,bump=10,binding_in=4,binding_out=4,jacket=14,glove_snow=6,breath_effort=12,step_cold_pack=20,step_fresh=18,step_crust=14,step_run=14)
def find(k,n,x):
 e=env(x,480); noise=np.percentile(e,18); loud=np.percentile(e,98)
 if loud-noise<13:return
 floor=max(noise+7,loud-39)
 mask=nd.binary_closing(e>floor,iterations=12 if k=='tumble' else 7)
 for (sl,) in nd.find_objects(nd.label(mask)[0]):
  a,b=sl.start,sl.stop
  if a<14 or b>len(e)-16 or e[a:b].max()<loud-15:continue
  a-=4;b+=10
  if k in ['powder_burst','tumble']:
   b=max(b,a+(71 if k=='powder_burst' else 151))
   if b>len(e) or e[sl.stop:b].max()>floor+4:continue
  dur=(b-a)/100
  if dur>dict(tumble=3,powder_burst=1.8,breath_effort=2.6).get(k,1.85):continue
  y=x[a*480:b*480].mean(1,keepdims=True)
  if abs(y).max()<.0005:continue
  # Keep each contiguous performance, including the pre-crunch and toe lift.
  # Remove low room floor before onset, with 12 ms of safety.
  top=abs(y).max()
  trim=max(0,int(np.argmax(abs(y)>top*.015))-576)
  trim=min(trim,len(y)-dict(tumble=72000,powder_burst=33600).get(k,6000))
  trim=trim//48*48
  y=y[trim:]
  dur=len(y)/S
  attack=np.argmax(abs(y)>top*.08)/S
  ideal=dict(tumble=2.15,powder_burst=1.25,bump=.35,edge_bite=.49,breath_effort=1.2).get(k,.70)
  score=abs(np.log(dur/ideal))*6+max(0,noise+35-e[a:b].max())*.25+max(0,db(abs(y).max())-level(y)-23)*.3
  score+=max(0,db(abs(y[-1920:]).max()/abs(y).max())+32)*.4
  if k not in ['tumble','jacket','breath_effort','powder_burst','glove_snow']:
   score+=min(18,attack*55)
  yield score,n,a/100+trim/S,y
def bank(k,opts):
 total=counts[k];cand=sorted([v for n,x in opts for v in find(k,n,x)],key=lambda t:t[0])
 print(k,len(cand),total,flush=True)
 if len(cand)<total:return None,None
 chosen=cand[:total]; chosen.sort(key=lambda t:t[2])
 parts=[];times=[];src=[];gap=np.zeros((4800,1));offset=0
 for score,n,t,y in chosen:
  parts.append(gap);offset+=len(gap)
  y=sig.sosfilt(sig.butter(2,10500 if k.startswith('binding') else 7600,fs=S,output='sos'),y,axis=0)
  fade(y,288,3600)
  src.append([n,t]);times.append([offset/S,len(y)/S]);offset+=len(y)
  parts.append(y)
 peaks=db(np.array([abs(y).max() for y in parts[1::2]]))
 center=np.median(peaks)
 for y,p in zip(parts[1::2],peaks):y*=amp(np.clip(p-center,-5,4)-(p-center))
 x=np.concatenate(parts+[gap]);x*=amp(-4.6-peak(x));z=encode(k,x);tp=peak(z)
 if tp>-3:z=encode(k,x*amp(-3.8-tp));tp=peak(z)
 return dict(file=k+'.opus',takes=times,gain_note='Mono. Relative peaks retained within -5/+4 dB of family median, then common gain. 100 ms guards.'),dict(sources=src,peak=tp,candidates=len(cand))
if __name__=='__main__':run(sys.argv[1:],bank,'takes')
