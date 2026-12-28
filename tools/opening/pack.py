# The loading screen's files out of what shoot.mjs took: python3 tools/opening/pack.py <dir> public/opening
# when.png: red: when the sun reaches a point (hours after 9), green: how near it is (root of it), blue: sky.
import numpy as np, sys, os
from PIL import Image, ImageFilter
K, M, out = sys.argv[1] + '/key/', sys.argv[1] + '/map/', sys.argv[2]; os.makedirs(out, exist_ok=True)
W,H=640,360
D=np.fromfile(K+'depth.u16',np.uint16).reshape(360,640)
lin=lambda f:(lambda a: (a/255.0)**2.2)(np.asarray(Image.open(f).convert('RGB').resize((W,H),Image.BOX),np.float32))
lum=lambda a:a@np.array([.2126,.7152,.0722],np.float32)
hours=[9.1,9.2,9.3,9.4,9.5,9.6,9.7,9.8,9.9,10.0]; F=[lum(lin(M+(('%g'%h)+'.jpg'))) for h in hours]
sky=D==65535; ground=~sky
end=lum(lin(K+'10.jpg'))
r=[]
for f in F:
    q=f/np.maximum(F[0],1e-4); q/=np.percentile(q[ground],15); r.append(q)
r=np.array(r); last=np.maximum(r[-1],r[-2])
lit=ground&(last>1.35)
goal=1+0.5*(last-1); arr=np.full((H,W),np.nan,np.float32)
for i in range(1,len(hours)):
    a,b=r[i-1],r[i]; new=lit&np.isnan(arr)&(b>=goal); t=np.clip((goal-a)/np.maximum(b-a,1e-4),0,1); arr[new]=(hours[i-1]+0.1*t)[new]
print('lit share',lit.mean(),'arrivals',np.nanpercentile(arr,[2,25,50,75,98]))
def blur(a,s): 
    k=np.exp(-0.5*(np.arange(-int(3*s),int(3*s)+1)/s)**2); k/=k.sum()
    p=int(3*s); a=np.pad(a,((p,p),(p,p)),'edge'); a=np.apply_along_axis(lambda v:np.convolve(v,k,'valid'),0,a); return np.apply_along_axis(lambda v:np.convolve(v,k,'valid'),1,a)
have=~np.isnan(arr); v=np.where(have,arr,0); full=np.full((H,W),np.nan)
for s in (0.8,2,5,12,30,70):
    n=blur(v,s); w=blur(have.astype(float),s); ok=np.isnan(full)&(w>0.12); full[ok]=(n/np.maximum(w,1e-6))[ok]
full[np.isnan(full)]=9.7; full=np.where(sky,9.55,full); full=blur(full,0.7)
near=np.where(sky,0,np.minimum(1,6.0/np.maximum(D/7.0,1))); print('nearest',D.min()/7,'furthest',D[ground].max()/7)
near=np.asarray(Image.fromarray((near**0.5*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5)),np.float32)/255 # a little wider than it is, or ridges fray when the eye drifts
near=np.maximum(blur(near,1.6),0)**2
rgb=np.stack([np.clip((full-9.0)*255,0,255),near**0.5*255,sky*255.0],-1).astype(np.uint8)
Image.fromarray(rgb).save(out+'/when.png',optimize=True)
for h,n,q in (('8.4','dawn',80),('9','shade',84),('10','sun',88)): Image.open(K+h+'.jpg').convert('RGB').resize((2560,1440),Image.LANCZOS).save(out+'/'+n+'.webp',quality=q,method=6)
for f in sorted(os.listdir(out)): print(f,os.path.getsize(out+'/'+f)//1000,'KB')
