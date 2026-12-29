"""Reads every street of every village by itself out of open data and writes survey/streets.json of the mountain, in the terms of STREETS in measured.mjs: lanes, asphalt beside them, parking bays, zebra crossings, paths, bare or not.
uv run --no-project --with numpy --with scipy --with pillow python tools/resort/readstreets.py <raw maps> [--air <folder for the photo>] [--look <folder> [name ...]] [--only <name>]
Sources: the national road map and houses (<raw>/vector, `python tools/fetch_data.py <raw> vector`), the national aerial photo (20 cm a point, as in strip.py, one square after the other, kept in --air, outside the repo)
and OpenStreetMap (one request, kept in <raw>/osm.json). Which area: data/baked/terrain.json and lamps.f32, nothing else; no name and no place stands in here.
How: the pieces of the road map are joined to streets, each street is rolled out straight, and along it is found what the photo shows clearly. What shadows, trees or roofs hide is left out: there the general rule of ways.mjs stands.
s: metres along the street, o: metres to its right (left below 0). --look draws the finding over the photo; such pictures stay out of git."""
import json,math,os,subprocess,sys,time,argparse,collections,multiprocessing
from functools import lru_cache
import numpy as np
from scipy import ndimage as nd
from scipy.signal import find_peaks
from PIL import Image,ImageDraw
PM=5; HALF=16; T=200; STEP=1/PM # points a metre, metres to each side, metres of a square of the photo
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.join(HERE,'..','..')
sys.path.insert(0,os.path.join(HERE,'..','mountain')); from here import HERE as MOUNTAIN,LAYERS,PICTURE as WMS

# ---------------------------------------------------------------- the sources
def lonlat(E,N):
    """Lambert-93 to degrees (IGN, NTG 71)."""
    e=.0818191910428158; n=.7256077650532670; C=11754255.426; dx,dy=E-700000.,12655612.050-N
    L=-math.log(math.hypot(dx,dy)/C)/n; f=2*math.atan(math.exp(L))-math.pi/2
    for _ in range(8): f=2*math.atan(((1+e*math.sin(f))/(1-e*math.sin(f)))**(e/2)*math.exp(L))-math.pi/2
    return 3+math.degrees(math.atan2(dx,dy)/n),math.degrees(f)
def lambert(lon,lat):
    e=.0818191910428158; n=.7256077650532670; C=11754255.426; f=np.radians(lat); L=np.log(np.tan(np.pi/4+f/2)*((1-e*np.sin(f))/(1+e*np.sin(f)))**(e/2)); r=C*np.exp(-n*L); g=n*np.radians(np.asarray(lon)-3)
    return 700000+r*np.sin(g),12655612.050-r*np.cos(g)
def openmap(raw,meta):
    f=os.path.join(raw,'osm.json')
    if not os.path.exists(f):
        E0,N1=meta['origin_l93'][0]+meta['west'],meta['origin_l93'][1]-meta['north']; E1,N0=E0+meta['width']*meta['step'],N1-meta['height']*meta['step']
        c=[lonlat(E,N) for E in (E0,E1) for N in (N0,N1)]; box=f"{min(p[1] for p in c):.5f},{min(p[0] for p in c):.5f},{max(p[1] for p in c):.5f},{max(p[0] for p in c):.5f}"
        q=f'[out:json][timeout:120][bbox:{box}];(node[highway~"^(crossing|give_way|stop|bus_stop)$"];way[amenity=parking];way[highway];);out body geom;'
        subprocess.run(['curl','-sS','--fail','-m','180','-A','street-reader/1.0','-H','Accept: application/json','--data-urlencode','data='+q,'https://overpass-api.de/api/interpreter','-o',f+'.part'],check=True); os.replace(f+'.part',f)
    return json.load(open(f,encoding='utf8'))['elements']
class Air:
    def __init__(self,folder,origin): self.f,self.o=folder,origin; os.makedirs(folder,exist_ok=True); self.tile=lru_cache(16)(self._tile)
    def _tile(self,i,j): return np.asarray(Image.open(self.fetch(i,j)).convert('RGB'))
    def fetch(self,i,j):
        f=os.path.join(self.f,f't_{i}_{j}.jpg')
        if not os.path.exists(f):
            E0,N1=self.o[0]+i*T,self.o[1]-j*T; url=f'{WMS}&LAYERS={LAYERS["photo"]}&BBOX={E0},{N1-T},{E0+T},{N1}&WIDTH={T*PM}&HEIGHT={T*PM}&FORMAT=image/jpeg'
            for k in range(5):
                if subprocess.run(['curl','-sS','--fail','-g','-m','60','-A','Mozilla/5.0',url,'-o',f+'.part']).returncode==0: break
                time.sleep(2*2**k)
            os.replace(f+'.part',f)
        return f
    def roll(self,X,Z):
        img=np.zeros(X.shape+(3,),np.uint8); i,j=np.floor(X/T).astype(int),np.floor(Z/T).astype(int)
        for a,b in sorted(set(zip(i.ravel(),j.ravel()))):
            m=(i==a)&(j==b); img[m]=self.tile(a,b)[np.clip(((Z[m]-b*T)*PM).astype(int),0,T*PM-1),np.clip(((X[m]-a*T)*PM).astype(int),0,T*PM-1)]
        return img

# ---------------------------------------------------------------- the pieces of the road map, joined to streets
def rings(f,o):
    g=f['geometry']; c=g['coordinates']; return [[(q[0]-o[0],o[1]-q[1]) for q in l] for l in ([r for p in c for r in p[:1]] if g['type']=='MultiPolygon' else c[:1] if g['type']=='Polygon' else c if g['type']=='MultiLineString' else [c])]
def pieces(raw,o,lamps):
    out=[]; cars=[]
    for f in json.load(open(os.path.join(raw,'vector','troncon_de_route.json'),encoding='utf8')):
        p=f['properties']; kind=p['nature'] or ''
        if not any(k in kind for k in ('chaussée','Bretelle','Rond-point')) or str(p['position_par_rapport_au_sol'])!='0' or int(p['importance'] or 6)>5: continue
        for l in rings(f,o):
            q={'line':l,'name':p.get('nom_voie_ban_gauche') or p.get('nom_collaboratif_gauche') or '','imp':int(p['importance']),'wide':float(p['largeur_de_chaussee'] or 4)}; cars.append(q)
            t=Way(l); at=t.raw(np.arange(0,t.L+5,10.)); lit=(np.hypot(at[:,None,0]-lamps[None,:,0],at[:,None,1]-lamps[None,:,2]).min(1)<60).mean()
            if 'Rond-point' not in kind and (p['urbain'] or lit>.4): out.append(q)
    return out,cars
key=lambda p:(round(p[0],1),round(p[1],1))
def streets(P):
    """Pieces joined end to end where one simply goes on: by the smallest turn, a street of one name rather than two."""
    N=collections.defaultdict(list)
    for i,q in enumerate(P): N[key(q['line'][0])].append((i,0)); N[key(q['line'][-1])].append((i,1))
    def head(i,e): l=P[i]['line'][::-1 if e else 1]; a=l[0]; b=next((q for q in l if math.dist(q,a)>6),l[-1]); return math.atan2(b[1]-a[1],b[0]-a[0])
    link={}
    for ends in N.values():
        c=[]
        for a,u in enumerate(ends):
            for v in ends[:a]:
                if u[0]==v[0]: continue
                turn=abs(math.degrees((head(*u)-head(*v))%(2*math.pi))-180); same=P[u[0]]['name']==P[v[0]]['name']
                if turn<(75 if same else 40): c.append((turn+(0 if same else 40),u,v))
        for _,u,v in sorted(c):
            if u not in link and v not in link: link[u]=v; link[v]=u
    used=set(); out=[]
    for i,e in [(i,e) for i in range(len(P)) for e in (0,1) if (i,1-e) not in link]+[(i,1) for i in range(len(P))]:
        if i in used: continue
        line,parts=[],[]
        while i not in used:
            used.add(i); l=P[i]['line'] if e else P[i]['line'][::-1]; line+=l[1:] if line else l; parts.append(P[i]); n=link.get((i,e))
            if n: i,e=n[0],1-n[1]
        names=collections.Counter()
        for p in parts: names[p['name']]+=Way(p['line']).L
        w=Way(line); w.name=names.most_common(1)[0][0]; w.parts=parts; out.append(w)
    return out
class Way:
    """A line with the same soft frame as strip.py and measured.mjs."""
    def __init__(self,line): P=np.array(line,float); P=P[np.r_[True,np.hypot(*np.diff(P,axis=0).T)>1e-6]]; self.P=P; self.S=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))]; self.L=self.S[-1]
    def raw(self,t): t=np.clip(t,0,self.L); return np.stack([np.interp(t,self.S,self.P[:,0]),np.interp(t,self.S,self.P[:,1])],-1)
    def at(self,t,o): t=np.asarray(t,float); c=sum(self.raw(t+k/2) for k in range(-6,7))/13; d=self.raw(t+3)-self.raw(t-3); d=d/np.maximum(np.hypot(d[...,0],d[...,1]),1e-6)[...,None]; return c[...,0]-d[...,1]*o,c[...,1]+d[...,0]*o
    def on(self,x,z):
        """s, o of places near it."""
        if not hasattr(self,'c'): t=self.t=np.arange(0,self.L+.25,.5); x0,z0=self.at(t,0*t); x1,z1=self.at(t,0*t+1); self.c=np.stack([x0,z0,x1-x0,z1-z0],-1)
        x,z=np.atleast_1d(np.asarray(x,float)),np.atleast_1d(np.asarray(z,float)); i=np.concatenate([((x[k:k+500,None]-self.c[None,:,0])**2+(z[k:k+500,None]-self.c[None,:,1])**2).argmin(1) for k in range(0,len(x),500)]); c=self.c[i]; dx,dz=x-c[:,0],z-c[:,1]
        return self.t[i]+dx*c[:,3]-dz*c[:,2],dx*c[:,2]+dz*c[:,3]

# ---------------------------------------------------------------- what the photo shows
box=lambda a,m,axis: nd.uniform_filter1d(a,max(1,int(round(m*PM))),axis=axis,mode='nearest')
def runs(m,least=1):
    """[from, to) of the stretches where m holds."""
    d=np.diff(np.r_[0,m.astype(int),0]); return [(a,b) for a,b in zip(np.where(d>0)[0],np.where(d<0)[0]) if b-a>=least]
def rolling(v,m,win,q=50):
    """Median of the points of v (rows x along) where m holds, in windows along the street; nan where there are too few."""
    n=v.shape[1]; at=np.arange(0,n+win,win//2); got=[]
    for a in at: s=slice(max(0,a-win),min(n,a+win)); k=v[:,s][m[:,s]]; got.append(np.percentile(k,q) if len(k)>win//2 else np.nan)
    got=np.array(got); ok=~np.isnan(got); return np.interp(np.arange(n),at[ok],got[ok]) if ok.any() else None
def path(gain,stiff,reach=2):
    """The row through gain (rows x along) that brings most, moving at most `reach` rows a step and paying `stiff` for each."""
    R,n=gain.shape; best=gain[:,0].copy(); back=np.zeros((n,R),np.int8)
    for i in range(1,n):
        new=best.copy(); by=np.zeros(R,np.int8)
        for d in range(1,reach+1):
            for s in (d,-d):
                v=np.full(R,-1e9); v[max(0,s):R+min(0,s)]=best[max(0,-s):R-max(0,s)]-stiff*d; m=v>new; new[m]=v[m]; by[m]=s
        best=new+gain[:,i]; back[i]=by
    r=np.zeros(n,int); r[-1]=best.argmax()
    for i in range(n-1,0,-1): r[i-1]=r[i]-back[i][r[i]]
    return r
class Strip:
    def __init__(self,way,air,houses):
        self.w=way; self.n=n=max(1,int(way.L*PM)); self.s=(np.arange(n)+.5)/PM; self.o=(np.arange(2*HALF*PM)+.5)/PM-HALF
        X,Z=way.at(self.s[None],self.o[:,None]); self.img=air.roll(X,Z); self.house=houses(X,Z)
        A=nd.gaussian_filter(self.img.astype(np.float32),(.6,.6,0)); self.L=L=self.img.astype(np.float32)@np.float32([.3,.59,.11])+1; l=A.sum(2)/3+1; self.rg=(A[...,0]-A[...,1])/l; self.bg=(A[...,2]-A[...,1])/l; lg=np.log(l)
        mid=np.abs(self.o)<1.6; full=np.percentile(l[mid],75); lit=l[mid]>.62*full; fit=[]
        for part,least in ((lit,1),(~lit,1)): # the colour of the road in the sun, and in the shade
            c=[rolling(v[mid],part,12*PM) for v in (lg,self.rg,self.bg)]
            if c[0] is not None: fit.append(((lg-c[0])/.14)**2+((self.rg-c[1])/.035)**2+((self.bg-c[2])/.05)**2)
        self.tone=np.exp(rolling(lg[mid],lit,12*PM)) if lit.any() else np.full(n,full)
        self.road=np.clip(1-np.min(fit,0)/4,-1,.7); self.dark=l<.55*self.tone
        self.green=(self.rg<-.02)&(self.bg<-.03)|(self.bg<-.16)
        soft=box(box(L,1.4,0),1.4,1); k=int(.5*PM+.5); r=lambda a,axis: np.minimum(a-np.roll(a,k,axis),a-np.roll(a,-k,axis))
        fine=nd.gaussian_filter(L,.45); self.across=np.clip(r(fine,1)/soft,0,.3); self.along=np.clip(r(fine,0)/soft,0,.3) # thin white lines over the street, and along it
        step=np.abs(nd.gaussian_filter1d(lg,1.,axis=0,order=1)); self.kerb=box(np.clip(step/.12,0,1),3.,1) # edges that run along the street
        k=int(2.6*PM)|1; r0=nd.median_filter(self.road>.1,5)&~self.house; self.lot=nd.minimum_filter(nd.maximum_filter(r0,k),k)&~self.house&~nd.binary_opening(self.green,np.ones((4,4))) # paved ground, with the holes that cars make in it
        self.thing=(self.road<-.1)&self.lot # cars and the like
def zebras(S,lanes,wide,known):
    """Bars along the street, white or yellow, one beside the other every metre or so, from one edge of the lane to the other. Worn paint is faint, so what counts is how evenly they follow one another, not how strong they are;
    but they must be brighter than the road before and behind them (bars painted over in black are not), end after some 3 m (ruts and edge lines go on), and be no darker between them (shadows are)."""
    L=S.L; o=S.o[:,None]; D=np.clip(L/box(box(L,2.2,0),2.2,1)-1,-.4,.4); D[S.house]=0; P=box(D,2.2,1); P=P-box(P,2.,0); soft=lambda a: nd.gaussian_filter1d(a,1.1*PM,axis=0); V=np.maximum(soft(P*P),1e-6)
    even=np.zeros(L.shape,np.float32); amp=np.zeros(L.shape,np.float32)
    for period in (.8,.9,1.,1.1,1.2,1.3): w=np.exp(2j*np.pi*o/period).astype(np.complex64); a=np.hypot(soft((P*w).real),soft((P*w).imag)); q=2*a*a/V; b=q>even; even[b]=q[b]; amp[b]=2*a[b]
    l,r=np.full(S.n,-wide/2),np.full(S.n,wide/2)
    for q in lanes: m=slice(int(q[0]*PM),int(q[1]*PM)); l[m],r[m]=q[2],q[3]
    G=even*np.minimum(1,amp/.03); M=(o>l+.3)&(o<r-.3); many=np.maximum(M.sum(0),1); best=np.zeros(S.n); slant=np.zeros(S.n)
    for k in np.arange(-1.3,1.31,.1): c=(shear(G,S.o,k)*M).sum(0)/many-.04*abs(k); b=c>best; best[b]=c[b]; slant[b]=k # how far it runs askew over the street
    near=[abs(S.s-k)<6 for k in known]; hint=np.any(near,0) if near else np.zeros(S.n,bool); out=[]; free=best.copy(); free[:3*PM]=free[-3*PM:]=0
    while free.max()>.5:
        s=int(free.argmax()); k=slant[s]; free[max(0,s-4*PM):s+4*PM]=0; rows=np.where(M[:,s])[0]; at=lambda rows,d=0: np.clip(s+d+np.round(k*S.o[rows]*PM).astype(int),0,S.n-1)
        if len(rows)<2.4*PM or (S.green|S.house)[rows,at(rows)].mean()>.2: continue
        mean=lambda d,h: np.mean([L[rows,at(rows,d+j)] for j in range(-h,h+1)],0); bar=P[rows,at(rows)]; lum=mean(0,4); road=np.median([mean(-20,3),mean(20,3)],0); high,low=bar>np.percentile(bar,65),bar<np.percentile(bar,35)
        bright,dark=(float(np.median(lum[m]/road[m])) for m in (high,low)); a=amp[rows,at(rows)].mean(); beyond=max(amp[rows,at(rows,d)].mean() for d in (-19,19))/a; bars=len(find_peaks(np.r_[-1,bar,-1],prominence=.5*a,distance=3)[0]); whole=(G[rows,at(rows)]>.35).mean()
        if hint[s]: ok=best[s]>.5 and bright>1.03 and dark>.9 and whole>.75 # the open map knows of one there: the photo need not be so sure of it
        else: # and on open asphalt: neither lawn before or behind it nor the restless pattern of leaves
            rest=np.mean([L[rows,at(rows,j)] for j in range(-4,5)],0); rest=np.mean(np.std([L[rows,at(rows,j)] for j in range(-4,5)],0))/np.median(rest); ok=best[s]>.76 and a>.045 and bright>1.08 and dark>.97 and beyond<2 and whole>.85 and rest<.12 and max(S.green[rows,at(rows,d)].mean() for d in (-20,-10,0,10,20))<.1
        if not ok or bars<max(4,.85*len(rows)/PM): continue
        if any(abs(S.s[s]-(q[0]*q[3]-q[2]*q[1])/(q[3]-q[1]))<9 for q in out): continue # one, seen twice
        every=np.where((S.o>l[s]-4)&(S.o<r[s]+4))[0]; g=nd.binary_closing(G[every,at(every)]>.35,np.ones(5)); c=(l[s]+r[s])/2; part=[q for q in runs(g) if S.o[every[q[0]]]<c+1.5 and S.o[every[q[1]-1]]>c-1.5]
        a,e=min([l[s]+.3]+[S.o[every[q[0]]] for q in part]),max([r[s]-.3]+[S.o[every[q[1]-1]] for q in part]); out.append([S.s[s]+k*a,a,S.s[s]+k*e,e])
    return out
def shear(a,u,lean):
    """a (rows outwards x along) so that lines leaning that way stand upright: column s is where the line meets u=0."""
    out=np.empty_like(a); n=a.shape[1]; at=np.arange(n)
    for r in range(len(u)): out[r]=a[r][np.clip(at+int(round(lean*u[r]*PM)),0,n-1)]
    return out
LONG=4.4; PRICE=.15; ROW=.8 # a bay across the street is as long as a car; what each line must bring to a row at least, and the whole row
def bays(S,side):
    """Rows of white lines across the edge of the street, evenly one after the other, with or without cars between them. A row is the chain of lines that brings most; from one to the next the spacing may give way by 20 cm."""
    if S.w.L<9: return []
    rows=np.where(S.o*side>.5)[0]; rows=rows[np.argsort(S.o[rows]*side)]; u=S.o[rows]*side; n=S.n; bad=~S.lot[rows]
    line=np.clip((S.across[rows]-.018)/.05,0,1)*~bad; line=nd.maximum_filter1d(line,3,axis=1); car=nd.uniform_filter(S.thing[rows].astype(np.float32),(3,3)); near=int(LONG*PM); A=np.arange(int(1.*PM),int(7.*PM),2); lean=np.arange(-1.,1.01,.1); width=lambda p,k: p/math.hypot(1,k) # how wide a bay is, whatever way it leans
    combo=[(i,p) for i,k in enumerate(lean) for p in range(11,20) if 2.2<=width(p/PM,k)<=2.8]; li=np.array([c[0] for c in combo]); pp=np.array([c[1] for c in combo])
    F=np.empty((len(lean),len(A),n),np.float32); C=np.empty_like(F)
    for i,k in enumerate(lean):
        for src,dst in ((line,F),(car,C)): c=np.cumsum(np.vstack([np.zeros((1,n),np.float32),shear(src,u,k)]),0); dst[i]=(c[A+near]-c[A])/near
    G=F-nd.uniform_filter1d(F,int(2.5*PM)|1,axis=2); m=len(combo); V=np.zeros((n,m,len(A)),np.float32); B=np.zeros((n,m,len(A)),np.int8); late=np.arange(m)
    for s in range(n): # the best chain that ends here
        own=.5*0+G[li,:,s]-.2*C[li,:,s]-PRICE; best=np.zeros_like(own); by=np.zeros(own.shape,np.int8)
        for d in (-1,0,1):
            q=s-pp-d; ok=q>=0; q=np.maximum(q,0); v=V[q,late]+.4*(C[li,:,np.maximum(s-(pp+d)//2,0)]-.5*C[li,:,s]-.5*C[li,:,q])-.02*abs(d); v[~ok]=0; b=v>best; best[b]=v[b]; by[b]=d+2
        V[s]=own+best; B[s]=by
    top=V.reshape(n,-1).max(1); out=[]; free=top.copy(); used=np.zeros(n,bool)
    for _ in range(3000):
        if free.max()<=ROW: break
        s=int(free.argmax()); j,a=np.unravel_index(V[s].argmax(),V[s].shape); i,p=li[j],pp[j]; X=[s]; more=[]
        while B[X[-1],j,a]: # back along the chain, as far as no other row lies there and no three lines in a row are missing
            x=X[-1]-p-(int(B[X[-1],j,a])-2)
            if used[max(0,x+2):X[-1]-1].any(): break
            more.append(float(V[X[-1],j,a]-V[x,j,a])); X.append(x)
            if len(more)>2 and max(more[-3:])<0: X,more=X[:-3],more[:-3]; break
        free[s]=0; score=sum(more)+PRICE; X=np.array(X[::-1])
        if len(X)<4 or score<ROW: continue
        free[X[0]:s]=0
        step,first=np.polyfit(np.arange(len(X)),X,1); q=shear(line,u,lean[i]); g=[q[:,max(0,x-1):x+2].max(1) for x in X]; prof=nd.uniform_filter1d(np.mean(g,0),3); c=A[a]+near//2; level=.4*np.median(prof[A[a]:A[a]+near]); lo=hi=c
        while lo>0 and prof[max(0,lo-3):lo].max()>level: lo-=1
        while hi<len(u)-1 and prof[hi+1:hi+4].max()>level: hi+=1
        inner,outer=u[lo],u[hi]; inner,outer=max(inner,u[A[a]]-.6),min(outer,u[A[a]]+LONG+.8)
        if outer-inner<3.4: continue
        s0,s1=(first+.5)/PM+lean[i]*inner,(first+.5+step*(len(X)-1))/PM+lean[i]*inner; a0,a1=int(max(0,s0*PM)),int(min(n,s1*PM)); area=slice(np.searchsorted(u,inner),np.searchsorted(u,outer))
        if a1-a0<10 or S.house[rows][area,a0:a1].mean()>.15 or S.lot[rows][area,a0:a1].mean()<.7: continue
        held=S.thing[rows][:,a0:a1].mean(1); top2=nd.uniform_filter1d(held,3)[area]
        if top2.max()>.25 and (top2>.45*top2.max()).sum()/PM<2.9: continue # cars one behind the other, not side by side
        full=float(np.mean(g,0)[area].mean()); rest=float(np.mean([np.mean([q[:,max(0,min(n-1,x+int(k*step)))] for x in X],0)[area].mean() for k in (.3,.5,.7)])); few=float(held[area].mean()); used[max(0,a0):a1]|=rest<=.235
        if rest>.235: continue # gravel and rough ground have lines everywhere
        out.append([s0,s1,side*inner,side*outer,step/PM,lean[i],score,few,full,rest])
    out.sort(key=lambda r:-r[6]); keep=[]
    for r in out:
        if all(min(r[1],k[1])-max(r[0],k[0])<1.5 for k in keep): keep.append(r)
    S.rows=getattr(S,'rows',[])+keep; return keep
def cars(S,side):
    """Cars that stand along the street: from, to, how far out their middle is, and whether something but shadow shows. Many are as pale as the road; the small dark shadow each throws to the north gives them all away."""
    if not hasattr(S,'odd'):
        t=S.tone[None]; l=nd.uniform_filter(S.L,3); mid=np.abs(S.o)<1.6; S.tint=np.hypot(S.rg-np.median(S.rg[mid]),S.bg-np.median(S.bg[mid])); dark=l<.62*t; k=int(3.4*PM)
        big=nd.binary_dilation(nd.binary_opening(dark,np.ones((k,k))),np.ones((9,9)))&dark; house=nd.binary_dilation(S.house,np.ones((7,7))); green=nd.binary_opening(S.green,np.ones((4,4))) # the shadows of houses and trees are bigger
        S.hid=big|house|green; S.odd=nd.binary_opening(nd.binary_closing(((dark&~big)|(l>1.33*t)|(S.tint>.13))&~green,np.ones((3,3))),np.ones((4,4)))&~house
    rows=np.where(S.o*side>0)[0]; rows=rows[np.argsort(S.o[rows]*side)]; u=S.o[rows]*side; lab,_=nd.label(S.odd[rows]); z0,z1=(S.w.at(S.s,0*S.s+k)[1] for k in (0,1)); north=(z0-z1)*side; out=[]
    for j,(y,x) in enumerate(nd.find_objects(lab)):
        long,deep=(x.stop-x.start)/PM,(y.stop-y.start)/PM
        if not 3<=long<=30 or deep>3.7 or (long>7 and deep>3.2) or (lab[y,x]==j+1).sum()<1.3*PM**2: continue
        v=north[(x.start+x.stop)//2]; lo,hi=u[y.start]-.1,u[y.stop-1]+.1; mid=hi-.8*v-.95 if v>.5 else lo-.8*v+.95 if v<-.5 else (lo+hi)/2
        q=slice(np.searchsorted(u,mid-1.1),np.searchsorted(u,mid+1.1)); 
        if 2<mid<9: out.append((x.start/PM,x.stop/PM,mid,((np.hypot(S.rg,S.bg)[rows][q,x]>.12)|(S.L[rows][q,x]>1.12*S.tone[x])).mean()>.12))
    return sorted(out),rows,u
def rowsAlong(S,side):
    """Bays along the edge of the street: a strip as wide as a car in which cars stand one behind the other, on paved ground and open to the road. Few cars, or a strip one cannot see, are no row."""
    left,rows,u=cars(S,side); out=[]; full=lambda r: sum(max(4.4,q[1]-q[0]) for q in r)
    while True:
        best=[]
        for i,c in enumerate(left):
            row=[c]
            for d in left[i+1:]:
                if d[0]-row[-1][1]>24: break
                if abs(d[2]-np.median([q[2] for q in row[-3:]]))<.9 and d[0]>row[-1][1]-1: row.append(d)
            if full(row)>full(best): best=row
        if len(best)<3 or full(best)<13: break
        left=[c for c in left if c not in best]; todo=[best]
        while todo:
            r=todo.pop(); v=np.array([q[2] for q in r]); off=lambda v: np.abs(v-np.median(v)).sum(); cut=min(((off(v[:k])+off(v[k:]),k) for k in range(2,len(v)-1)),default=None)
            if cut and off(v)-cut[0]>1.6: todo+=[r[:cut[1]],r[cut[1]:]]; continue # the edge of the street moves out or in: two rows
            a,b,c=max(0,r[0][0]-1),min(S.w.L,r[-1][1]+1),float(np.median(v))
            if full(r)/(b-a)<.3 or len(r)<4 or sum(q[3] for q in r)<.7*len(r): continue
            x=slice(int(a*PM),int(b*PM)); y=slice(np.searchsorted(u,c-1.1),np.searchsorted(u,c+1.1)); way=slice(np.searchsorted(u,1.2),max(np.searchsorted(u,1.2)+1,np.searchsorted(u,c-1.4))); bare=~S.odd[rows][y,x]
            paved=((np.abs(S.L[rows][y,x]/S.tone[x]-1)<.3)&(S.tint[rows][y,x]<.075)&bare).sum()/max(1,bare.sum())
            if paved<.7 or S.hid[rows][y,x].mean()>.25 or (S.hid|S.green)[rows][way,x].mean()>.05 or any(min(b,q[1])-max(a,q[0])>2 for q in out): continue
            out.append([a,b,side*(c-1.1),side*(c+1.1),5.5,0,1,len(r)])
    return out
def sides(S,side,mouth):
    """How far the asphalt reaches, and the edge of the driven lane, for every point along the street; and how sure each is."""
    rows=np.where(S.o*side>0)[0]; rows=rows[np.argsort(S.o[rows]*side)]; u=S.o[rows]*side; road=box(S.road[rows],1.6,1); road[S.house[rows]]=-1; road=np.where(box(S.dark[rows].astype(np.float32),1.6,1)>.6,road*.35,road); kerb=S.kerb[rows]
    gain=np.cumsum(road,0)*STEP+.8*kerb; gain[u<1.2]=-9; far=path(gain,.25); E=u[far]+.1
    at=np.arange(S.n); inn=np.array([road[max(0,r-6):max(1,r-1),i].mean() for i,r in enumerate(far)]); out=np.array([road[r+2:r+7,i].mean() if r+2<len(u) else .5 for i,r in enumerate(far)]); sure=box(inn-out,4,0)+.5*box(kerb[far,at],4,0)
    return E,sure,kerb,u

# ---------------------------------------------------------------- from points to stretches
def stretches(v,ok,cost=6.,least=8):
    """v along the street as pieces of one value each, cut where that pays (sum of misses plus a price for each cut)."""
    out=[]
    for a,b in runs(ok,int(least*PM)):
        g=np.arange(a,b,PM); x=np.array([np.median(v[i:min(b,i+PM)]) for i in g]); n=len(x); best=np.r_[0,np.full(n,1e9)]; cut=np.zeros(n+1,int)
        for j in range(1,n+1):
            for i in range(max(0,j-150),j):
                if j-i<least and (i>0 or j<n): continue
                w=x[i:j]; c=best[i]+np.abs(w-np.median(w)).sum()+cost
                if c<best[j]: best[j]=c; cut[j]=i
        j=n; got=[]
        while j>0: i=cut[j]; got.append((g[i]/PM,(b if j==n else g[j])/PM,float(np.median(x[i:j])))); j=i
        out+=got[::-1]
    return out
GIVE=.0145; END=12 # metres an edge may move for every metre along the street: with the steps it is written in, half a metre of width in ten metres; metres from the end of a street, where others meet it
def even(S,val,ok,rows,wide):
    """The lane as stretches [from, to, left edge, right edge]. Where the photo says one thing here and another ten metres on, the smooth line counts; and where nothing was seen the edge runs over into the width of the road map."""
    n=S.n; edge={}; both=ok[-1]&ok[1]
    for side in (-1,1):
        v=np.full(n,np.nan)
        for a,b in runs(both,8*PM): v[a:b]=nd.median_filter(val[side][a:b],min(20*PM,b-a)|1,mode='nearest')
        edge[side]=v
    both=~np.isnan(edge[1]); both&=(edge[-1]+edge[1]>2.6)&(edge[-1]+edge[1]<13); rim=np.minimum(np.arange(n),n-1-np.arange(n))<END*PM; reach=both.copy(); far=nd.distance_transform_edt(~both)/PM if both.any() else np.full(n,1e9); near=nd.distance_transform_edt(~both,return_indices=True)[1][0] if both.any() else np.zeros(n,int)
    for side in (-1,1):
        v=edge[side]; at=v[near]; gap=np.where(both,v,np.where(at>wide/2,np.maximum(at-GIVE*far,wide/2),np.minimum(at+GIVE*far,wide/2))); reach|=~both&(np.abs(gap-wide/2)>.1); edge[side]=gap
    reach&=both|(far<120); out=[]; keep=lambda v: nd.binary_closing(v,np.ones(3))
    for side in (-1,1):
        v=edge[side].copy()
        for a,b in runs(reach):
            x=v[a:b]; lo,hi=x.copy(),x.copy()
            for i in range(1,b-a): lo[i]=min(lo[i],lo[i-1]+GIVE/PM); hi[i]=max(hi[i],hi[i-1]-GIVE/PM)
            for i in range(b-a-2,-1,-1): lo[i]=min(lo[i],lo[i+1]+GIVE/PM); hi[i]=max(hi[i],hi[i+1]-GIVE/PM)
            x=(lo+hi)/2
            for q in rows: # no bay lies on a lane
                if q[2]*side>0: i,j=int(max(0,q[0]*PM-a-2)),int(max(0,q[1]*PM-a+2)); x[i:j]=np.minimum(x[i:j],abs(q[2]))
            for i in range(1,b-a): x[i]=min(x[i],x[i-1]+GIVE/PM)
            for i in range(b-a-2,-1,-1): x[i]=min(x[i],x[i+1]+GIVE/PM)
            v[a:b]=x
        edge[side]=v
    for a,b in runs(reach,8*PM):
        i=a
        while i<b: # as long as the width stays within two hands
            j=i; lo=[9e9,9e9]; hi=[-9e9,-9e9]
            while j<b:
                x=(edge[-1][j],edge[1][j]); l2=[min(p,q) for p,q in zip(lo,x)]; h2=[max(p,q) for p,q in zip(hi,x)]
                if sum(p-q for p,q in zip(h2,l2))>.2: break
                lo,hi=l2,h2; j+=1
            if lo[0]+lo[1]>2.4: out.append([i/PM,j/PM,-lo[0],lo[1]])
            i=j
    return out
def read(way,ctx):
    S=Strip(way,ctx['air'],ctx['houses']); n=S.n; mouths={}; wide=np.interp(S.s,*zip(*[(s,p['wide']) for p,s in zip(way.parts,np.cumsum([0]+[Way(p['line']).L for p in way.parts]))]))
    for side in (-1,1):
        m=np.zeros(n,bool)
        for q in ctx['cars']:
            if any(q["line"]==p["line"] for p in way.parts): continue
            t=Way(q['line'])
            if t.P[:,0].max()<way.P[:,0].min()-20 or t.P[:,0].min()>way.P[:,0].max()+20 or t.P[:,1].max()<way.P[:,1].min()-20 or t.P[:,1].min()>way.P[:,1].max()+20: continue
            p=t.raw(np.arange(0,min(t.L,1e4)+1,1.)); s,o=way.on(p[:,0],p[:,1]); near=(np.abs(o)<13)&(s>-2)&(s<way.L+2)&(o*side>-1)
            for v in s[near]: m[int(max(0,(v-q['wide']/2-2.5)*PM)):int(max(0,(v+q['wide']/2+2.5)*PM))]=True
        mouths[side]=m
    e={'name':way.name,'line':[[round(float(a),1),round(float(b),1)] for a,b in way.P]}; edge={}; row=[]; yards=[]; lane={}
    for side in (-1,1):
        far,sure,kerb,u=sides(S,side,mouths[side]); across=[]; plain=u[path(np.where((u<1.4)[:,None]|(u>6)[:,None],-3,kerb-.12*np.abs(u[:,None]-(wide/2+.4)[None])),.6,1)]; k0=np.where(S.o*side>0)[0]; k0=k0[np.argsort(S.o[k0]*side)]
        for q in bays(S,side): # nothing stands between a bay and the lane; and a faint row counts where the open map knows of parking
            m=slice(int(max(0,q[0]*PM)),int(q[1]*PM)); edge0=float(np.median(plain[m])); between=(u>edge0+.6)&(u<abs(q[2])-.6)
            if q[6]<(.8 if ctx['open'].parking(way,q) else .95 if q[9]<.2 else 1.1): continue
            if between.sum()>2 and (np.median(kerb[between][:,m],1).max()>.5 or S.lot[k0][between][:,m].mean()<.88): continue
            across.append(q)
        along=[]
        for r in rowsAlong(S,side): # a car has its length either along the street or across it
            over=[q for q in across if min(r[1],q[1])-max(r[0],q[0])>3]
            if all(min(r[1],q[1])-max(r[0],q[0])>.5*(q[1]-q[0]) and q[6]<2*r[7]/3 for q in over): across=[q for q in across if q not in over]; along.append(r)
        inner=np.full(n,np.nan); outer=np.full(n,np.nan)
        for r in across+along:
            a,b=int(max(0,r[0]*PM)),int(min(n,r[1]*PM)+1); inner[a:b]=np.fmin(inner[a:b],abs(r[2])); outer[a:b]=np.fmax(outer[a:b],abs(r[3]))
        # the lane ends at the bays, at a kerb or line, or with the asphalt
        g=1.*kerb-.12*np.abs(u[:,None]-(wide/2+.4)[None]); g[(u<1.4)|(u>6)]=-3; g[u[:,None]>far[None]+.3]=-3
        has=~np.isnan(inner); g=np.where(has[None],-2*np.abs(u[:,None]-np.nan_to_num(inner)[None]),g); g=np.where(mouths[side][None]&~has[None],0,g)
        near=u[path(g,.6,1)]+.1; k=(u[:,None]>near[None])&(u[:,None]<far[None]); r0=np.where(S.o*side>0)[0]; r0=r0[np.argsort(S.o[r0]*side)]; paved=box((S.lot[r0]*k).sum(0)/np.maximum(k.sum(0),1),2,0)>.85; paved&=box(np.where((u[:,None]>near[None]-.4)&(u[:,None]<far[None]-.7),kerb,0).max(0)[None],3,1)[0]<.55; good=(sure>.55)|has; lane[side]=(near,good&(~mouths[side]|has)); edge[side]=far
        for a,b,v in stretches(np.where(has,np.fmax(np.nan_to_num(outer)+.2,0),far),has|(good&~mouths[side]&(far-near>.9)&(far<10)&paved),5):
            yards.append([a,b,side*v])
        row+=[(r,side) for r in across+along]
    # Where something hides an edge for a few metres and it goes on the same behind that, it runs through.
    val,ok={},{}
    for side in (-1,1):
        v,g=lane[side]; v=np.minimum(v,6.5).astype(float); g=nd.binary_opening(g,np.ones(4*PM)); k=np.where(g)[0]
        for (a,b),(c,d) in zip(runs(g),runs(g)[1:]):
            x,y=np.median(v[max(a,b-5*PM):b]),np.median(v[c:min(d,c+5*PM)])
            if (c-b)/PM<8 or (c-b)/PM<40 and abs(x-y)<.7: v[b:c]=np.linspace(x,y,c-b); g[b:c]=True
        for a,b in runs(g):
            if a and a<12*PM and not runs(g[:a]): v[:a]=np.median(v[a:a+5*PM]); g[:a]=True
            if n-b<12*PM: v[b:]=np.median(v[max(a,b-5*PM):b]); g[b:]=True
        val[side],ok[side]=v,g
    rows=[p for q,_ in row for p in ctx['free'](way,q)]
    lanes=even(S,val,ok,rows,wide)
    keep=zebras(S,lanes,float(wide.mean()),ctx['open'].crossings(way))
    rows=[p for q in rows for p in clear(q,keep)]; paths=[]
    for side in (-1,1): paths+=footways(S,side,np.max([val[side]]+[np.where((S.s>=y[0])&(S.s<=y[1]),y[2]*side,0) for y in yards if y[2]*side>0],0),ctx['open'].walks(way))
    e.update(lanes=lanes,yards=yards,bays=rows,zebra=keep,paths=paths,bare=ctx['open'].bare(way,ctx['cars'])); return e,S
def clear(q,crossings):
    """A row of bays without those that lie on a crossing."""
    n=int(round((q[1]-q[0])/q[4])); at=[q[0]+(i+.5)*q[4]+q[5]*abs(q[3]-q[2])/2 for i in range(n)]; o=(q[2]+q[3])/2
    ok=np.array([all(o<min(z[1],z[3])-1 or o>max(z[1],z[3])+1 or abs(z[0]+(z[2]-z[0])*(o-z[1])/(z[3]-z[1])-s)>q[4]/2+1 for z in crossings) for s in at]); return [[q[0]+a*q[4],q[0]+b*q[4],*q[2:]] for a,b in runs(ok,1 if len(q)>6 else 3)] if n else []
def footways(S,side,edge,hints):
    """A paved strip of its own beside the street, as wide as people walk, with something between it and the street."""
    rows=np.where(S.o*side>0)[0]; rows=rows[np.argsort(S.o[rows]*side)]; u=S.o[rows]*side; edge=np.nan_to_num(edge)
    grey=((S.road[rows]>-.3)|((np.abs(S.rg[rows])<.05)&(S.bg[rows]>-.1)&(S.bg[rows]<.06)&(S.L[rows]>.6*S.tone)&(S.L[rows]<1.7*S.tone)))&~S.house[rows]&~S.green[rows]; p=box(box(grey.astype(np.float32),3,1),1.8,0); q=box(grey.astype(np.float32),3,1); k=S.kerb[rows]; d=int(1.3*PM)
    up=lambda a,m: np.vstack([a[m:],np.repeat(a[-1:],m,0)]); down=lambda a,m: np.vstack([np.repeat(a[:1],m,0),a[:-m]]); rim=lambda f: np.maximum(1-f(q,d+2),np.maximum(f(k,d),f(k,d-1)))
    apart=np.minimum(rim(up),rim(down)); near=np.zeros(p.shape,np.float32); kind=np.full(S.n,None)
    for (s,o),what in hints:
        for a,b in zip(s,o):
            i=int(a*PM)
            if b*side>0 and 0<=i<S.n: near[:,max(0,i-6):i+6]=np.maximum(near[:,max(0,i-6):i+6],np.exp(-((u-b*side)/1.2)**2)[:,None]); kind[max(0,i-6):i+6]=what
    score=p+apart+.4*near; score=np.where((u[:,None]>edge+1.35)&(u[:,None]<edge+9),score,-1); r=path(score,.8,1); at=np.arange(S.n); sure=box((score[r,at]-.4*near[r,at])[None],6,1)[0]+.3*box(near[r,at][None],6,1)[0]; ok=(sure>1.5)&(box(p[r,at][None],4,1)[0]>.85); ok=nd.binary_closing(ok,np.ones(8*PM)); out=[]
    for a,b in runs(ok,20*PM):
        y=nd.uniform_filter1d(u[r[a:b]].astype(float),6*PM); g=np.r_[np.arange(a,b-1,8*PM),b-1]; pts=[[float(S.s[i]),side*float(y[i-a])] for i in g]
        while True: # no more points than the bends need
            m=[i for i in range(1,len(pts)-1) if abs(np.interp(pts[i][0],[pts[i-1][0],pts[i+1][0]],[pts[i-1][1],pts[i+1][1]])-pts[i][1])<.2]
            if not m: break
            for i in m[::2][::-1]: del pts[i]
        L=np.median(S.L[rows][r[a:b],np.arange(a,b)]/S.tone[a:b]); what=[v for v in kind[a:b] if v]; out.append(['stone' if any(v in ('paving_stones','sett','cobblestone','unhewn_cobblestone') for v in what) or (not what and L>1.2) else 'tar',pts])
    return out
class Open:
    """What the open map knows: crossings, footways, and which streets matter."""
    def __init__(self,items,o):
        self.nodes=[]; self.lots=[]; self.feet=[]; self.ways=[]
        for v in items:
            t=v.get('tags',{}); h=t.get('highway')
            if v['type']=='node' and h=='crossing': E,N=lambert(v['lon'],v['lat']); self.nodes.append((E-o[0],o[1]-N))
            elif v['type']=='way' and t.get('amenity')=='parking' and len(v.get('geometry',[]))>3: E,N=lambert(np.array([g['lon'] for g in v['geometry']]),np.array([g['lat'] for g in v['geometry']])); self.lots.append(np.stack([E-o[0],o[1]-N],-1))
            elif v['type']=='way' and h and len(v.get('geometry',[]))>1:
                E,N=lambert(np.array([g['lon'] for g in v['geometry']]),np.array([g['lat'] for g in v['geometry']])); w=Way(np.stack([E-o[0],o[1]-N],-1)); w.tags=t; w.kind=h
                if h in ('footway','pedestrian'): t.get('footway')!='crossing' and self.feet.append(w)
                elif h not in ('path','track','steps','cycleway','platform','corridor','via_ferrata'): self.ways.append(w)
        self.nodes=np.array(self.nodes).reshape(-1,2)
    def near(self,w,l,reach=16): return all(l.P[:,k].max()>w.P[:,k].min()-reach and l.P[:,k].min()<w.P[:,k].max()+reach for k in (0,1))
    def crossings(self,w): s,o=w.on(self.nodes[:,0],self.nodes[:,1]) if len(self.nodes) else (np.zeros(0),np.zeros(0)); return s[np.abs(o)<4]
    def parking(self,w,r):
        s=np.linspace(r[0],r[1],9); x,z=w.at(s,(r[2]+r[3])/2); inn=np.zeros(9,bool)
        for l in self.lots:
            if l[:,0].min()-2>x.max() or l[:,0].max()+2<x.min() or l[:,1].min()-2>z.max() or l[:,1].max()+2<z.min(): continue
            a,b=l,np.roll(l,-1,0); up=(a[:,1][None]>z[:,None])!=(b[:,1][None]>z[:,None]); dz=np.where(b[:,1]==a[:,1],1,b[:,1]-a[:,1]); inn|=((up&(x[:,None]<a[:,0]+(z[:,None]-a[:,1])*(b[:,0]-a[:,0])/dz)).sum(1)%2)==1
        return inn.mean()>.5
    def walks(self,w):
        out=[]
        for l in self.feet:
            if self.near(w,l): p=l.raw(np.arange(0,l.L+1,1.)); s,o=w.on(p[:,0],p[:,1]); m=np.abs(o)<14; m.sum()>10 and out.append(((s[m],o[m]),l.tags.get('surface','')))
        return out
    def bare(self,w,cars):
        """Kept bare in winter: what the open map calls tertiary or more, and a street with a name that leads through."""
        p=w.raw(np.arange(0,w.L+5,10.)); got=[(None,None)]*len(p); far=np.full(len(p),7.)
        for l in self.ways:
            if not self.near(w,l): continue
            q=l.raw(np.arange(0,l.L+2,2.)); d=np.hypot(p[:,None,0]-q[None,:,0],p[:,None,1]-q[None,:,1]).min(1)
            for i in np.where(d<far)[0]: far[i]=d[i]; got[i]=(l.kind.replace('_link',''),l.tags.get('name'))
        kinds=collections.Counter(k for k,_ in got).most_common(1)[0][0]; named=sum(bool(n) for _,n in got)>len(got)/2
        through=all(any(all(q["line"]!=p["line"] for p in w.parts) and (key(q['line'][0])==key(e) or key(q['line'][-1])==key(e)) for q in cars) for e in w.P[[0,-1]])
        return int(kinds in ('trunk','primary','secondary','tertiary') or (named and through and kinds in ('residential','unclassified','living_street')) or min(q['imp'] for q in w.parts)<=4)
def standing(folder):
    """The houses as the game has them: no car stands in one. Gives of a row of bays the stretches that are free."""
    B=np.fromfile(os.path.join(folder,'buildings.box.f32'),'<f4').reshape(-1,6)
    def free(way,r):
        cells=max(1,int(round((r[1]-r[0])/r[4]))); s=r[0]+(np.arange(cells)+.5)*r[4]; lean=r[5]*abs(r[3]-r[2]); ok=np.ones(cells,bool)
        for k in (.1,.5,.9): 
            for d in (-.3,0,.3):
                x,z=way.at(s+lean*k+d*r[4],r[2]+(r[3]-r[2])*k); near=B[(B[:,0]>x.min()-60)&(B[:,0]<x.max()+60)&(B[:,1]>z.min()-60)&(B[:,1]<z.max()+60)]
                for hx,hz,a,w,h,_ in near: c,q=math.cos(a),math.sin(a); dx,dz=x-hx,z-hz; ok&=~((np.abs(dx*c+dz*q)<w)&(np.abs(dz*c-dx*q)<h))
        return [[r[0]+a*r[4],r[0]+b*r[4],*r[2:6],*([1] if len(r)>6 and r[6]==1 else [])] for a,b in runs(ok,3)]
    return free
def houses(raw,o):
    R=[]; G=collections.defaultdict(list)
    for f in json.load(open(os.path.join(raw,'vector','batiment.json'),encoding='utf8')):
        for l in rings(f,o):
            p=np.array(l); i=len(R); R.append(l)
            for a in range(int(p[:,0].min()//T),int(p[:,0].max()//T)+1):
                for b in range(int(p[:,1].min()//T),int(p[:,1].max()//T)+1): G[a,b].append(i)
    @lru_cache(16)
    def square(a,b):
        m=Image.new('L',(T*PM,T*PM)); d=ImageDraw.Draw(m)
        for i in G.get((a,b),[]): len(R[i])>2 and d.polygon([((x-a*T)*PM,(z-b*T)*PM) for x,z in R[i]],fill=1)
        return np.asarray(m).astype(bool)
    def at(X,Z):
        out=np.zeros(X.shape,bool); i,j=np.floor(X/T).astype(int),np.floor(Z/T).astype(int)
        for a,b in set(zip(i.ravel(),j.ravel())): m=(i==a)&(j==b); out[m]=square(a,b)[((Z[m]-b*T)*PM).astype(int).clip(0,T*PM-1),((X[m]-a*T)*PM).astype(int).clip(0,T*PM-1)]
        return out
    return at
def draw(S,e,file,k=2,R=100):
    """The finding over the rolled out photo: lanes yellow, asphalt beside them orange, bays blue, zebra crossings red, paths green."""
    h,w=S.img.shape[:2]; n=math.ceil(w/(R*PM)); O=Image.new('RGB',(R*PM*k+30,n*(h*k+16)),'white'); d=ImageDraw.Draw(O)
    for r in range(n):
        y=r*(h*k+16); p=Image.fromarray(S.img[:,r*R*PM:(r+1)*R*PM]); O.paste(p.resize((p.width*k,p.height*k),Image.LANCZOS),(30,y))
        for m in range(0,R+1,10): d.text((30+m*PM*k,y+h*k+2),str(r*R+m),fill='black')
        for m in range(-HALF,HALF,4): d.text((2,y+(m+HALF)*PM*k),str(m),fill='black')
    def line(a,u,b,v,c,t=1):
        m=max(1,int(max(abs(b-a),abs(v-u))/2)); q=[(a+(b-a)*i/m,u+(v-u)*i/m) for i in range(m+1)]
        for (a,u),(b,v) in zip(q,q[1:]):
            r=int(max(0,(a+b)/2)//R); y=r*(h*k+16); d.line((30+(a-r*R)*PM*k,y+(u+HALF)*PM*k,30+(b-r*R)*PM*k,y+(v+HALF)*PM*k),fill=c,width=t)
    for s0,s1,a,b in e.get('lanes',[]): line(s0,a,s1,a,'yellow'); line(s0,b,s1,b,'yellow'); line(s0,a,s0,b,'yellow')
    for y in e.get('yards',[]): line(y[0],y[2],y[1],y[-1],'orange')
    for b in e.get('bays',[]):
        s=b[0]
        while s<b[1]+.1: line(s,b[2],s+b[5]*abs(b[3]-b[2]),b[3],'#20a0ff',2); s+=b[4]
        if len(b)>6 and b[6]==1: line(b[0],b[2],b[1],b[2],'#20a0ff'); line(b[0],b[3],b[1],b[3],'#20a0ff')
    for z in e.get('zebra',[]): line(*z,'red',3)
    for kind,p in e.get('paths',[]):
        for q,r in zip(p,p[1:]): line(*q,*r,'#20ff40' if kind=='tar' else '#ff40ff',2)
    O.save(file)
work={}
def setup(raw,air):
    meta=json.load(open(os.path.join(ROOT,'data','baked','terrain.json'))); o=meta['origin_l93']; lamps=np.fromfile(os.path.join(ROOT,'data','baked','lamps.f32'),'<f4').reshape(-1,3); P,cars=pieces(raw,o,lamps)
    return P,dict(air=Air(air or os.path.join(raw,'air'),o),houses=houses(raw,o),cars=cars,open=Open(openmap(raw,meta),o),free=standing(os.path.join(ROOT,'data','baked')))
def start(raw,air,look): work.update(setup(raw,air)[1],look=look)
def one(q):
    e,S=read(q[1],work)
    if work['look']: draw(S,e,os.path.join(work['look'],f'{q[0]}.png'))
    return e
def one2(q): return q[0],one(q)
def main():
    A=argparse.ArgumentParser(); A.add_argument('raw'); A.add_argument('--air'); A.add_argument('--look'); A.add_argument('--only',nargs='*'); A.add_argument('--jobs',type=int,default=6); A.add_argument('--out',default=str(MOUNTAIN/'survey'/'streets.json')); a=A.parse_args(); t0=time.time()
    P,ctx=setup(a.raw,a.air); W=[w for w in streets(P) if w.L>25]; print(len(W),'streets',round(sum(w.L for w in W)/1000,1),'km',flush=True)
    todo=[(i,w) for i,w in enumerate(W) if not a.only or str(i) in a.only or w.name in a.only]; a.look and os.makedirs(a.look,exist_ok=True)
    if a.only or a.jobs<2: work.update(ctx,look=a.look); out=[one(q) for q in todo]
    else:
        for w in W: # the photo first, one square after the other
            p=w.at(np.arange(0,w.L+5,5.)[None],np.array([-HALF,-8.,0,8,HALF])[:,None]); [ctx['air'].fetch(i,j) for i,j in sorted(set(zip(np.floor(p[0].ravel()/T).astype(int),np.floor(p[1].ravel()/T).astype(int))))]
        print('photo there after',round(time.time()-t0),'s',flush=True)
        with multiprocessing.Pool(a.jobs,start,(a.raw,a.air,a.look)) as pool: out=dict(pool.imap_unordered(one2,sorted(todo,key=lambda q:-q[1].L))); out=[out[i] for i,_ in todo]
    if a.only: return
    out=[slim(e) for e in out if any(e[k] for k in ('lanes','bays','zebra','paths'))]
    with open(a.out,'w',encoding='utf8',newline='\n') as f: f.write('[\n'+',\n'.join(json.dumps(e,ensure_ascii=False,separators=(',',':')) for e in out)+'\n]\n')
    km=lambda k: round(sum(abs(q[1]-q[0]) for e in out for q in e.get(k,[]))/1000,1); full=[sum(q[-3]-(q[0] if len(q)>3 else e['lanes'][i-1][-3]) for i,q in enumerate(e.get('lanes',[]))) for e in out]; print('streets',len(out),'lanes km',round(sum(full)/1000,1),'bays km',km('bays'),'rows',sum(len(e.get('bays',[])) for e in out),'zebra crossings',sum(len(e.get('zebra',[])) for e in out),'paths',sum(len(e.get('paths',[])) for e in out),'bare',sum(e['bare'] for e in out),'bytes',os.path.getsize(a.out),'seconds',round(time.time()-t0))
def slim(e):
    """As small as it stays right: lengths to 10 cm, only a row's spacing and lean to 1 cm; no empty lists; a stretch of lane that begins where the last one ends does not say so."""
    lanes=[list(q) for q in short(e['lanes'],1)]; e=short(e,1)|{'lanes':[q if i==0 or q[0]!=lanes[i-1][1] else q[1:] for i,q in enumerate(lanes)]}|{'bays':[short(q[:4],1)+short(q[4:],2) for q in e['bays']]}; return {k:v for k,v in e.items() if v!=[]}
def short(v,digits=2):
    if isinstance(v,dict): return {k:short(x,digits) for k,x in v.items()}
    if isinstance(v,(list,tuple)): return [short(x,digits) for x in v]
    if isinstance(v,(float,np.floating)): v=round(float(v),digits); return int(v) if v==int(v) else v
    return int(v) if isinstance(v,np.integer) else v
if __name__=='__main__': main()
