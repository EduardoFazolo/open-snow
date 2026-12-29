"""A street rolled out straight from the national aerial photo (20 cm a point), with a ruler: metres along it, metres beside it. What is read off here goes into tools/resort/measured.mjs.
uv run --no-project --with numpy --with pillow python tools/resort/strip.py <raw maps> <out.png> '<name of the street>' <x0,z0> <x1,z1> [metres to each side 16] [points a metre 6] [metres a row 160]
The squares of the photo are kept in the temporary folder. Beside the picture it writes <out>_path.json, the line of the street every 2 m. Pictures of the photo stay out of git."""
import sys,json,math,subprocess,os,tempfile
import numpy as np
from PIL import Image,ImageDraw,ImageFont
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','mountain')); from here import LAYERS,OX,OY,PICTURE as W
RAW=sys.argv.pop(1)+'/vector/troncon_de_route.json'; AIR=os.path.join(tempfile.gettempdir(),'aerial'); os.makedirs(AIR,exist_ok=True)
out,name,a,b=sys.argv[1:5]; half=float(sys.argv[5]) if len(sys.argv)>5 else 16; pm=float(sys.argv[6]) if len(sys.argv)>6 else 6
a,b=[tuple(map(float,v.split(','))) for v in (a,b)]
G={}
for f in json.load(open(RAW)):
    p=f['properties']
    if name not in str(p.get('nom_voie_ban_gauche')) and name not in str(p.get('nom_collaboratif_gauche')): continue
    g=f['geometry']
    for l in (g['coordinates'] if g['type']=='MultiLineString' else [g['coordinates']]):
        q=[(c[0]-OX,OY-c[1]) for c in l]
        for u,v in zip(q,q[1:]): 
            u=tuple(round(c,1) for c in u); v=tuple(round(c,1) for c in v); d=math.dist(u,v); G.setdefault(u,{})[v]=d; G.setdefault(v,{})[u]=d
s=min(G,key=lambda p:math.dist(p,a)); e=min(G,key=lambda p:math.dist(p,b))
import heapq
D={s:0}; B={}; Q=[(0,s)]
while Q:
    d,u=heapq.heappop(Q)
    if u==e: break
    if d>D[u]: continue
    for v,w in G[u].items():
        if d+w<D.get(v,1e9): D[v]=d+w; B[v]=u; heapq.heappush(Q,(d+w,v))
P=[e]
while P[-1]!=s: P.append(B[P[-1]])
P=np.array(P[::-1])
seg=np.hypot(*np.diff(P,axis=0).T); S=np.r_[0,np.cumsum(seg)]; L=S[-1]
at=lambda t: np.stack([np.interp(t,S,P[:,0]),np.interp(t,S,P[:,1])],-1)
t=np.arange(0,L,1/pm); c=at(t); c=np.stack([np.convolve(np.pad(c[:,k],int(3*pm),'edge'),np.ones(int(6*pm)+1)/(int(6*pm)+1),'valid')[:len(t)] for k in (0,1)],-1)
d=at(np.clip(t+3,0,L))-at(np.clip(t-3,0,L)); d/=np.maximum(np.hypot(d[:,0],d[:,1]),1e-6)[:,None]
nx,nz=-d[:,1],d[:,0]  # to the right of the way
o=np.arange(-half,half,1/pm)
X=c[:,0][None]+o[:,None]*nx[None]; Z=c[:,1][None]+o[:,None]*nz[None]
img=np.zeros(X.shape+(3,),np.uint8); T=200
tx=np.floor(X/T).astype(int); tz=np.floor(Z/T).astype(int)
for i,j in sorted(set(zip(tx.ravel(),tz.ravel()))):
    f=f'{AIR}/t_{i}_{j}.jpg'
    if not os.path.exists(f):
        E0=OX+i*T; N1=OY-j*T
        subprocess.run(['curl','-sS','--fail','-g','-m','60','-A','Mozilla/5.0',f'{W}&LAYERS={LAYERS["photo"]}&BBOX={E0},{N1-T},{E0+T},{N1}&WIDTH=1000&HEIGHT=1000&FORMAT=image/jpeg','-o',f],check=True)
    m=(tx==i)&(tz==j); A=np.asarray(Image.open(f).convert('RGB')); img[m]=A[np.clip(((Z[m]-j*T)*5).astype(int),0,999),np.clip(((X[m]-i*T)*5).astype(int),0,999)]
# rows of 160 m
R=float(sys.argv[7]) if len(sys.argv)>7 else 160; R=int(R); n=math.ceil(L/R); h=len(o); F=ImageFont.truetype('/System/Library/Fonts/HelveticaNeue.ttc',15)
O=Image.new('RGB',(int(R*pm)+40,n*(h+26)),'white'); dr=ImageDraw.Draw(O)
for k in range(n):
    p=Image.fromarray(img[:,int(k*R*pm):int((k+1)*R*pm)]); y=k*(h+26); O.paste(p,(40,y))
    for m in range(0,R+1,10):
        x=40+m*pm; dr.line((x,y,x,y+(8 if m%20 else 14)),fill='red',width=2)
        if m%20==0 and k*R+m<=L: q=at(k*R+m); dr.text((x+2,y+h+4),f'{k*R+m} ({q[0]:.0f},{q[1]:.0f})',font=F,fill='black')
    for m in range(-int(half),int(half)+1,2): dr.line((40,y+(m+half)*pm,46 if m%4 else 54,y+(m+half)*pm),fill='red',width=1); (m%4==0) and dr.text((8,y+(m+half)*pm-8),str(m),font=F,fill='black')
    for x in range(40,40+int(R*pm),int(4*pm)): dr.point((x,y+half*pm),fill='yellow')
json.dump([[round(float(v),2) for v in at(q)] for q in np.arange(0,L+0.01,2)],open(out.replace('.png','_path.json'),'w')); O.save(out); print(name,'long',round(L),O.size)
