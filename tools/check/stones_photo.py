# Baked stones drawn on IGN aerial photos, to judge by eye.   python3 tools/check/stones_photo.py data/baked/stones.bin <out.png> <kind> <how many> <seed> [folder of tools/fetch_stone_photos.py]
# Red: the stone in question. Orange boulders, blue ledges, green scree round it. Each picture is 40 m wide.
import numpy as np, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image, ImageDraw
import sys; from pathlib import Path; sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'mountain')); import here  # origin and size of the mountain
b=Path(sys.argv[1]).read_bytes(); h=np.frombuffer(b,'<u4',4); c=np.frombuffer(b,'<u2',h[2],16); u=np.frombuffer(b,'<u2',h[1]*8,16+2*h[2]).reshape(-1,8)
cell=np.repeat(np.arange(h[2]),c); nx=-(-here.W*2//32); x=here.WEST+cell%nx*32+u[:,0]/2047; z=here.NORTH+cell//nx*32+u[:,1]/2047; kind=(u[:,7]>>8)&3
L,W,H=u[:,4]/100,u[:,5]/100,u[:,3]/100; yaw=(u[:,6]&255)/128*np.pi
i=np.nonzero(kind==int(sys.argv[3]))[0]; rng=np.random.default_rng(int(sys.argv[5])); 
t=((x[i] - here.WEST)//2000*10+(z[i] - here.NORTH)//2000).astype(int); per=max(1,int(np.ceil(int(sys.argv[4])/len(np.unique(t))))); pick=np.concatenate([rng.permutation(i[t==k])[:per] for k in np.unique(t)])[:int(sys.argv[4])]
D=Path(tempfile.gettempdir())/'open-snow-stone-photos'; D.mkdir(exist_ok=True)
G=Path(sys.argv[6]) if len(sys.argv)>6 else None
def get(j):
    g=[G/f"{x[j]+a:.0f}_{z[j]+b:.0f}.jpg" for a in (0,.05,-.05) for b in (0,.05,-.05)] if G else []; g=[v for v in g if v.exists()]
    if g: return g[0]
    f=D/f"p_{x[j]:.0f}_{z[j]:.0f}.jpg"; e,n=here.OX+x[j],here.OY-z[j]
    if not f.exists(): subprocess.run(['curl','-sS','--fail','-m','25','-o',str(f),f"{here.PICTURE}&LAYERS={here.LAYERS['photo']}&BBOX={e-20:.2f},{n-20:.2f},{e+20:.2f},{n+20:.2f}&WIDTH=200&HEIGHT=200&FORMAT=image/jpeg"])
    return f
with ThreadPoolExecutor(8) as ex: F=list(ex.map(get,pick))
C=9; sh=Image.new('RGB',(C*204,-(-len(pick)//C)*204)); d=ImageDraw.Draw(sh)
for q,(j,f) in enumerate(zip(pick,F)):
    if not f.exists(): continue
    X,Y=q%C*204,q//C*204; sh.paste(Image.open(f).convert('RGB'),(X,Y)); near=np.nonzero((abs(x-x[j])<20)&(abs(z-z[j])<20))[0]
    for k in near:
        a,s=np.cos(yaw[k]),np.sin(yaw[k]); P=[(X+100+5*(x[k]-x[j]+a*p*L[k]/2-s*r*W[k]/2),Y+100+5*(z[k]-z[j]+s*p*L[k]/2+a*r*W[k]/2)) for p,r in((-1,-1),(1,-1),(1,1),(-1,1),(-1,-1))]; d.line(P,fill=(255,40,40) if k==j else [(255,170,0),(0,200,255),(0,255,80)][kind[k]])
    d.text((X+3,Y+3),f"{q} {L[j]:.0f}x{W[j]:.0f} H{H[j]:.1f}",fill=(255,255,0))
sh.save(sys.argv[2])
