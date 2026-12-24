"""Recolour Poly Haven textile scans and glacier print. Requires NumPy and Pillow."""
from pathlib import Path
import sys
scans=Path(sys.argv[1])
import numpy as np
from PIL import Image, ImageDraw
out=Path(__file__).resolve().parents[2]/'public/rider'
rng=np.random.default_rng(834)
colors='303c47 505f6b 237471 e96025 e96025 e7e4d9 58636b 1c3044 24232b 485957 bc9466 292327 073c43 151e26 ffbc4c 222d39'.split()
rough=[.91,.96,.81,.87,.86,.47,.29,.18,.84,.59,.63,.48,.19,.43,.4,.79]
n=576
y,x=np.mgrid[:n,:n]; u=x/n; v=y/n
rgb=np.zeros((4*n,4*n,3)); normal=rgb.copy(); orm=rgb.copy()
for i,c in enumerate(colors):
    sl=np.s_[(i//4)*n:(i//4+1)*n,(i%4)*n:(i%4+1)*n]
    dye=rgb[sl]; dye[:]=list(bytes.fromhex(c))
    cloth=i in [0,1,3,4,15]; noise=rng.normal(size=(n,n))
    h=.023*noise
    # Cut in metres around and along each nominal garment panel.
    # The diffuse and GL normal share the same coordinates and orientation.
    panel={
        0:('scuba_suede',.28522,.2789,.278,.102),
        1:('bi_stretch',.26456,.26440,.59,.815),
        3:('stretch_poplin',.29102,.28080,.47,.648),
        4:('stretch_poplin',.29102,.28080,1.18,.633),
    }.get(i)
    if panel:
        name,w,l,around,length=panel
        def tile(channel):
            im=Image.open(scans/(name+'_'+channel+'.jpg')).convert('RGB')
            a=np.asarray(im.resize((round(n*.972*w/around),round(n*.972*l/length)),Image.Resampling.LANCZOS))
            return a[::-1][(y-8)%len(a),(x-8)%a.shape[1]].astype(float)
        diffuse=tile('diff').mean(axis=2)
        dye*=np.clip(1+.45*(diffuse/diffuse.mean()-1),.88,1.12)[:,:,None]
        weave=tile('nor_gl')[:,:,:2]-128
        h*=0
        noise*=.28
        if i in (1,3):
            # The garment profiles use v=0 at the cuff, knee at .46.
            fleck=.28*noise+.16*np.sin(103*u+9*np.sin(53*v))+.13*np.sin(127*v+17*u)
            exposure=np.exp(-v*15)
            if i==1: exposure+=.84*np.exp(-((v-.46)/.043)**2-((u-.5)/.18)**2)
            frost=np.clip((exposure+.64*fleck-.74)*1.3,0,.86)[:,:,None]
            dye[:]=dye*(1-frost)+frost*[206,220,230]
    elif i in (2,8):
        dye[:]=[53,49,47] if i==8 else [50,57,64]
        grain=np.sin(.25*x+np.sin(y*.19))*np.cos(.33*y+np.cos(x*.25))
        h+=.06*grain
        dye*=(1+.035*noise+.06*grain)[:,:,None]
        if i==2:
            snow=.14*noise+.12*grain+.12*np.sin(x*.081+np.sin(y*.07)*2)+.41*np.exp(-((v-.16)/.074)**2)+.57*np.exp(-((v-.36)/.119)**2-((u-.5)/.18)**2)-.21
            coat=np.clip((snow-.13)*3,0,1)[:,:,None]
            dye[:]=dye*(1-coat)+coat*[212,225,232]
            h+=coat[:,:,0]*.23
    elif i in [12,13]:
        # Broad overlapping ice faces, with no repeated fine contour lines.
        dye[:]=[19,52,63] if i==12 else [18,32,39]
        dye[v>.69-.26*u]=[35,93,101]
        dye[v>.82-.15*u]=[116,168,163]
        dye[v>.87+.035*u]=[235,103,52]
        dye[(u-.48)**2+((v-.136)*5.4)**2<.173**2]=[239,118,63]
        ridge=.155+.048*abs(u-.39)+.065*u
        dye[(v>ridge)&(v<.42-.14*u)]=[31,84,94]
        dye[(v>ridge+.012)&(v<.22-.063*u)]=[193,216,202]
        if i==13: dye[(v>.235)&(v<.61)]=[224,88,43]
        if i==12:
            wear=np.clip((abs(u-.5)-.465+.012*noise+.004*np.sin(170*v))*26,0,1)[:,:,None]
            dye[:]=dye*(1-wear)+wear*[211,223,227]
    elif i==11: dye[(y%6<3)&(abs(x-n/2)<n*.3)]=[99,94,79]
    else: h*=.12
    if i in (6,7,9,11,12,13,14): h*=0; noise*=0
    dy,dx=np.gradient(h)
    normal[sl]=np.stack([128-126*dx,128-126*dy,255-62*(dx*dx+dy*dy)],axis=-1)
    if panel: normal[sl][:,:,:2]+=.32*weave
    orm[sl]=np.stack([np.ones_like(x)*255,255*rough[i]+noise*(7 if cloth else 2),np.full_like(x,235 if i in (6,7) else 0)],axis=-1)
for name,data in [('dye',rgb),('grain',normal),('finish',orm)]:
    size=512 if name=='finish' else 1024
    Image.fromarray(np.clip(data[::-1],0,255).astype('uint8')).resize((size,size),Image.Resampling.LANCZOS).save(out/(name+'.png'))
# Store the three fine diffuse residuals together, each centred at 50%.
# The coarse atlas can then mip independently of the physical weave.
from PIL import ImageFilter
channels=[]
for name in ('stretch_poplin','bi_stretch','scuba_suede'):
    scan=Image.open(scans/(name+'_diff.jpg')).convert('L').resize((512,512),Image.Resampling.LANCZOS)
    detail=np.asarray(scan,dtype=float)-np.asarray(scan.filter(ImageFilter.GaussianBlur(3)))
    channels.append(np.clip(128+detail*24/max(1,detail.std()),0,255).astype('uint8'))
Image.fromarray(np.stack(channels,axis=-1)).save(out/'weave.png')

# Cylindrical reflection strip for the bronze interference coating. Periodic
# ridge profiles with close cool faces, distant sunlit faces and a snow apron.
y,x=np.mgrid[:256,:1024]; a=x*np.pi/512; h=y/127.5-1
def color(c,d,t):
    return np.array(c)+(np.array(d)-np.array(c))*np.clip(t,0,1)[:,:,None]
sky=color([254,175,96],[42,32,102],np.sqrt(np.maximum(h,0)*1.6))
sky+=np.maximum(0,np.sin(6*a+h*46)+.45*np.sin(19*a-7*h)-.82)[:,:,None]*27
for k in [1,2,3]:
    ridge=.175-.076*k+.047*np.sin(9*a+k)+.041*np.sin(5*a+2*k)+.012*np.cos(29*a+k)+.009*np.sin(48*a+k)+.005*np.sin(90*a)
    face=np.gradient(ridge,axis=1)*55+.12*np.sin(136*a+h*40)
    snow=color([84,41,68],[255,181,85],face+.7+.16*(2-k))
    snow*=np.clip(1-(ridge-h)*4,.34,1)[:,:,None]
    sky=np.where((h<ridge)[:,:,None],snow,sky)
ground=color([255,173,83],[126,48,29],-h-.09)
sky=np.where((h<(-.115+.029*np.sin(5*a)))[:,:,None],ground,sky)
sky+=np.exp(-((h-.24)**2+.8*(1-np.cos(a-1.35)))*56)[:,:,None]*110
Image.fromarray(np.clip(sky[::-1],0,255).astype('uint8')).resize((512,128),Image.Resampling.LANCZOS).save(out/'mirror.png')

# Original bathymetric print, in physical deck coordinates. Keep pixel density
# constant through the tips and leave overscan for the rounded rail.
W,H=1024,5120
art=Image.new('RGB',(W,H),'#102f3c')
draw=ImageDraw.Draw(art)
def polygon(points,fill):
    draw.polygon([(round((.5+x/.30)*W),round((.5+z/1.56)*H)) for x,z in points],fill)
for i in range(59):
    z=-.78+i*.003
    draw.line((0,i*10,W,i*10),fill='#214958',width=2)
draw.ellipse((277,323,747,793),fill='#ff733b')
for i,(c,z) in enumerate([('#c5d9ce',-.59),('#519694',-.546),('#21626e',-.50),('#123e50',-.456),('#0d2738',-.39)]):
    xx=np.linspace(-.16,.16,440)
    zz=z+.36*abs(xx-.047*np.sin(i*2))+.029*np.sin(26*xx+i)+.005*np.sin(143*xx+4*i)+.002*np.sin(340*xx+i)
    polygon([*zip(xx,zz),(.16,.8),(-.16,.8)],c)
for i in range(64):
    line=[(x,round(1460+44*i+240*np.sin(x*.003+i*.042)+27*np.sin(x*.014-i*.23)+14*np.cos(x*.022+i*.2))) for x in range(0,W+4,4)]
    draw.line(line,fill='#28717a' if i%5 else '#85b0ae',width=2 if i%5 else 4)
polygon([(-.16,.64),(.16,.47),(.16,.8),(-.16,.8)],'#f46432')
polygon([(-.16,.65),(.16,.48),(.16,.49),(-.16,.66)],'#fbd4a2')
for i in range(370):
    x,z=rng.integers([0,0],[W,H]); l=rng.exponential(44)
    draw.line((x,z,x+rng.normal()*l*.26,z+l),fill='#719093',width=1)
arr=np.array(art)
for j in range(0,H,128):
    v,u=np.mgrid[j:j+128,:W]
    z=abs(v/H*1.56-.78)
    rail=np.where(z<.59,.126+.021*(z/.59)**2,.147*np.sqrt(np.maximum(0,1-((z-.59)/.19)**2)))
    edge=rail-abs(u/W-.5)*.30
    grit=rng.normal(size=z.shape)
    clumps=.2*np.sin(.096*u+.06*v)+.18*np.sin(.04*v+.017*u)+.12*np.sin(.23*u-.09*v)
    dust=np.clip((.49*np.exp(-abs(edge)*85)+.55*np.exp(-((z-.29)/.114)**2)+clumps+.22*grit-.66)*2,0,1)[:,:,None]
    arr[j:j+128]=np.clip(arr[j:j+128]*(1-dust)+dust*[223,234,241],0,255)
Image.fromarray(arr).resize((512,2560),Image.Resampling.LANCZOS).save(out/'print.png')
