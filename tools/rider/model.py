"""Build in metres, Y up. The bind pose stacks the limb chains vertically."""
import bpy, math, struct, os
from math import sin, cos, pi, sqrt, exp, copysign
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
import json, subprocess
from pathlib import Path
out=Path(__file__).resolve().parents[2]/'public/rider'
P=[]; F=[]; A=[]; weld=[]
tau=2*pi
# Each swatch has its own textile / hard surface response in the atlas.
ink,slate,jade,fire,rust,bone,steel,glass,boot,strap,tape,zipper,deck,base,gold,shadow=range(16)
joint=0
def vert(p,m,u,v,shade=1,w=None):
    j,k,t=w or (joint,0,0)
    if m==rust and joint!=14: shade*=.58
    A.append(((m%4+.014+.972*u)/4,(m//4+.014+.972*v)/4,shade,j,k,t))
    P.append(p)
def grid(n,h,fn,closed=False,reverse=False):
    for i in range(h+1):
        start=len(P)
        for j in range(n+1):
            a=len(P); fn(j/n,i/h)
            if i and j:
                for f in [(a-n-2,a-1,a),(a-n-2,a,a-n-1)]:
                    F.append(f[::-1] if reverse else f)
        if closed: weld.append((start,start+n))
def signed(x,p): return copysign(abs(x)**p,x)
def loft(m,rows,n=20,p=1,warp=None,arc=(-pi,pi),weight=None):
    def point(u,v):
        i=round(v*(len(rows)-1))
        y,x,z,c,d,*etc=rows[i]
        a=arc[0]+u*(arc[1]-arc[0])
        X=c+x*signed(cos(a),p); Z=d+z*signed(sin(a),p)
        shade=etc[0] if etc else 1
        if warp: X,y,Z,shade=warp(X,y,Z,a,shade)
        vert((X,y,Z),m(u,v) if callable(m) else m,u,v,shade,weight(y) if weight else None)
    grid(n,len(rows)-1,point,arc==(-pi,pi))
def pad(m,x,y,z,rx,ry,rz,n=16,p=.52):
    loft(m,[(y+ry*h,rx*r,rz*r,x,z,b) for h,r,b in [(-1,0,.55),(-.96,.85,.67),(-.68,1,.85),(.68,1,1),(.96,.85,1),(1,0,1)]],n,p)
def cord(m,points,r=.003,n=6,weight=None):
    ps=list(map(Vector,points)); axis=Vector((0,0,1))
    for i,q in enumerate(ps):
        t=(ps[min(len(ps)-1,i+1)]-ps[max(0,i-1)]).normalized()
        if abs(axis.dot(t))>.98: axis=Vector((1,0,0))
        b=t.cross(axis).normalized(); axis=b.cross(t)
        start=len(P)
        for j in range(n+1):
            a=tau*j/n; pt=q+r*(axis*cos(a)-b*sin(a))
            vert(tuple(pt),m,j/n,i/(len(ps)-1),1,weight(pt.y) if weight else None)
            if i and j:
                l=len(P)-1; F.extend([(l-n-2,l-1,l),(l-n-2,l,l-n-1)])
        weld.append((start,start+n))
def blend(j,k,y,a,b):
    t=max(0,min(1,(y-a)/(b-a)))
    return j,k,t*t*(3-2*t)
# Carved rail, laminated core and steel edge. Round tips use denser stations.
def rail(z):
    a=abs(z); return .126+.021*(min(.59,a)/.59)**2 if a<=.59 else .147*sqrt(max(0,1-((a-.59)/.19)**2))
def camber(z): return .012+.007*max(0,1-(z/.56)**2)+1.18*max(0,abs(z)-.56)**2
def sheet(u,v,m,h):
    z=-.78*cos(v*pi); x=(2*u-1)*rail(z)
    vert((x,camber(z)+h,z),m,.5+x/.30 if m==deck else u,(z+.78)/1.56)
grid(6,84,lambda u,v:sheet(u,v,deck,.011))
grid(6,84,lambda u,v:sheet(u,v,base,0),reverse=True)
gear=[]
for s in [-1,1]:
    joint=0
    # Fine exposed steel bevel above the running surface.
    def bevel(u,v):
        z=-.78*cos(v*pi)
        vert((s*rail(z)*(1+.004*u),camber(z)+.00075*u,z),steel,u,v)
    grid(1,84,bevel,reverse=s>0)
    for mat,h,d in [(ink,.00075,.01025)]:
        grid(1,84,lambda u,v:sheet(.5+s*(.502-.002*u),v,mat,h+d*u),reverse=s>0)
    joint=1 if s<0 else 2
    pad(ink,0,.037,0,.142,.011,.072,28)
    pad(strap,0,.047,0,.139,.004,.069,24)
    for side in [-1,1]:
        cord(strap,[(-.108,.045,side*.061),(-.065,.064,side*.073),(.026,.057,side*.072),(.113,.042,side*.06)],.008)
    gear.extend(F); F.clear()
    shoeStart=len(P)
    # Closed upper. The vamp turns up into the tongue at the instep.
    # Use matching rings on the rand and upper to avoid exposed open strips.
    def footform(x,y,z,a,b):
        toe=max(0,cos(a))**7
        taper=max(0,min(1,(x-.066)/.045))*max(0,min(1,(y-.08)/.035))
        return x,y+.011*toe-.012*taper,z*(1-.12*exp(-((x+.035)/.051)**2)),b
    outsole=[(.055,.143,.064,.003,0),(.061,.148,.068,.003,0),(.071,.149,.069,.003,0),(.075,.147,.068,.003,0)]
    loft(shadow,[(.055,0,0,0,0)]+outsole+[(.076,0,0,0,0)],40,.7,footform)
    for k in range(13):
        x=(k-6)*.021
        for side in [-1,1]:
            z=side*(.045-.009*exp(-((x+.035)/.05)**2)-.013*(abs(x)/.126)**5)
            pad(boot,x,.056+.007*max(0,x/.126)**5,z,.008,.006,.021,8,.42)
    loft(strap,[(.071,.149,.069,.003,0),(.076,.15,.07,.003,0),(.08,.148,.069,.003,0),(.083,.144,.067,.003,0)],40,.7,footform)
    upper=[(.072,.146,.068,.003,0),(.084,.148,.068,.003,0),(.097,.146,.068,.003,0),
           (.109,.142,.067,.003,0),(.119,.134,.065,.002,0),(.125,.123,.063,-.004,0),
           (.131,.106,.062,-.019,0),(.143,.094,.063,-.032,0),(.165,.087,.064,-.04,0),
           (.19,.078,.061,-.043,0),(.212,.071,.058,-.043,0),(.218,.064,.054,-.043,0),(.22,0,0,-.043,0)]
    loft(jade,upper,40,.7,footform)
    for y,rx,rz in [(.082,.149,.069),(.113,.14,.067)]:
        cord(ink,[footform(.003+rx*signed(cos(a),.7),y,rz*signed(sin(a),.7),a,1)[:3]
                  for a in [tau*i/40 for i in range(41)]],.00145,5)
    loft(ink,[(.115,.032,.032,.084,0),(.129,.033,.043,.078,0),(.145,.026,.047,.053,0),
              (.163,.019,.05,.041,0),(.199,.018,.049,.036,0),(.22,.015,.043,.038,0),
              (.23,.01,.041,.037,0),(.232,0,0,.036,0)],24,.7)
    track=[(.103,.131),(.078,.146),(.061,.164),(.055,.183),(.054,.204),(.054,.226)]
    for side in [-1,1]:
        cord(strap,[(x-.01,y-.003,side*.042) for x,y in track],.006)
        cord(boot,[(-.106,.094,side*.063),(-.069,.118,side*.061),(-.026,.125,side*.058),(.047,.168,side*.044)],.004)
        for k,(x,y) in enumerate(track[:-1]):
            X,Y=track[k+1]
            pad(steel,x-.009,y,side*.038,.005,.005,.004,8,.84)
            cord(tape,[(x-.007,y,side*.038),((x+X)/2+.003,(y+Y)/2+.003+k*.0003+side*.002,0),
                       (X-.007,Y,-side*.038)],.0023)
    # Lock wheel and rolled tongue binding.
    for mat,r,y in [(boot,.022,.142),(steel,.018,.146),(shadow,.015,.148)]:
        pad(mat,.087,y,0,r*.72,.004,r,16,.96)
    cord(fire,[(.089,.152,-.009),(.089,.152,.004)],.0016)
    # Keep the whole upper in foot coordinates. Mark its high rings (second
    # bone equal to the first) for the ankle blend in geometry(). They used
    # to be on the shin, so the trouser cut tugged on the laces too.
    for i in range(shoeStart,len(P)):
        if P[i][1]>.125: A[i]=(*A[i][:3],joint,joint,0)
    shoeFaces=F[:]; F.clear()
    # Heel cup, curved highback with padded insert, two ratchet straps.
    for m,r in [(strap,.085),(ink,.079)]:
        startFace=len(F)
        loft(m,[(.05,r,.079,-.064,0),(.124,r,.08,-.06,0),(.228,r,.072,-.053,0),(.274,r,.068,-.045,0),(.296,r-.006,.061,-.045,0)],24,warp=lambda x,y,z,a,b:(x,y-.038*(abs(z)/.08)**2*min(1,(y-.05)*9),z,b),arc=(1.53,4.75))
        # The pad faces the calf. The outside shell faces the snow.
        if m==ink: F[startFace:]=[f[::-1] for f in F[startFace:]]
    for sign in [-1,1]:
        cord(strap,[(-.146,.079,sign*.007),(-.136,.144,sign*.016),(-.127,.222,sign*.021),(-.122,.277,sign*.025)],.008)
        cord(ink,[(-.14,.071,sign*.026),(-.13,.151,sign*.04),(-.12,.238,sign*.045),(-.119,.278,sign*.033)],.005)
        pad(steel,-.062,.089,sign*.08,.012,.012,.004,12,.95)
    cord(ink,[(-.045-.084*cos(a),.296-.024*sin(a)**2,.062*sin(a)) for a in [(k/24-.5)*pi for k in range(25)]],.004)
    for x,y,w,r in [(.099,.144,.020,.061),(.038,.176,.028,.069)]:
        def strapPoint(a,offset=0):
            return (x+offset+.004*cos(a),.049+(y-.049)*signed(cos(a),.74),r*signed(sin(a),.78))
        # Width points along X. Face the webbing out in the culled POV pass.
        grid(24,4,lambda u,v:vert(strapPoint((u-.5)*pi,w*(2*v-1)),strap,u,v),reverse=True)
        pad(ink,x,y-.028,0,w,.026,r*.76,12,.8)
        for side in [-1,1]:
            cord(ink,[strapPoint((k/24-.5)*pi,side*w) for k in range(25)],.002)
            pad(ink,x,.055,side*r,w+.002,.011,.006,10)
        pad(strap,x+.004,y,0,w+.002,.006,.039,12)
        pad(ink,x+.004,y+.006,0,w*.75,.002,.032,10)
        # Pivot, lever, bridge and transverse ladder teeth.
        pad(steel,x,.083,s*r,.018,.016,.006,12)
        for side in [-1,1]:
            cord(steel,[(x+side*.013,.08,s*(r+.007)),(x+side*.014,.101,s*(r+.007)),(x+side*.012,.11,s*(r+.003))],.003)
        cord(tape,[(x-.012,.11,s*(r+.003)),(x+.012,.11,s*(r+.003))],.004)
        pad(fire,x,.084,s*(r+.012),.004,.004,.002,8)
        pad(ink,x,.081,s*(r+.009),.01,.007,.003,8)
        for k in range(6):
            X,Y,Z=strapPoint(.56+k*.092)
            pad(ink,X,Y,s*(Z+.002),w*.7,.0018,.002,8)
    for z in [-.07,.07]: pad(strap,-.009,.058,z,.12,.015,.006,14)
    gear.extend(F); F.clear()
    if s<0: boots=shoeFaces
    else: boots.extend(shoeFaces)
F=gear+boots
# Cloth profiles sampled at regular spacing. Bias folds fade around the circumference.
def smooth(y,a,b):
    t=min(1,max(0,(y-a)/(b-a)))
    return t*t*(3-2*t)

# A sleeve ends under the yoke. The outer edge rolls down over the upper arm,
# the edge facing the neck runs on into the shoulder.
def cap(x,y,z,side):
    top=smooth(y,.415,.578)
    return x-.014*top,y-.60*top*(z*side+.014),z-side*.019*top

# Ease across the blades and the two fronts of the jacket. The hollows of the
# lower back and the spine are broad enough to survive the riding list.
def torso(x,y,z):
    def swell(h,w,r,d):
        return exp(-((y-h)/r)**2-((abs(z)-w)/d)**2)
    if x<0:
        x+=smooth(-x,0,.085)*(.011*swell(.268,0,.16,.046)-.019*swell(.347,.112,.091,.061)
                              -.013*swell(.369,.184,.067,.049)-.014*swell(.208,.058,.072,.13)
                              -.011*swell(-.035,.094,.083,.086))
    else:
        x+=smooth(x,0,.075)*(.006*swell(.316,.084,.092,.066)-.004*swell(.33,0,.096,.024)
                              +.009*swell(.366,.176,.061,.048)-.009*swell(.4,0,.066,.172))
    return x,y,z

# The knee projects in front of the shin, the calf behind it and a little to
# the inside. The high part of the instep lifts the front of the trouser end.
def legform(x,y,z,side):
    front=smooth(x,0,.065)
    x+=front*exp(-(z/.043)**2)*(.011*exp(-((y-.421)/.036)**2)+.004*exp(-((y-.313)/.069)**2))
    x-=smooth(-x,0,.064)*.007*exp(-((y-.257)/.056)**2-((z+side*.021)/.05)**2)
    y+=.006*front*(1-smooth(y,.045,.113))
    return x,y,z

def fabric(m,profile,steps,n,phase,amount,weight,p=.87,shape=None):
    rows=[]
    for i in range(steps+1):
        y=profile[0][0]+(profile[-1][0]-profile[0][0])*i/steps
        for j,(a,b) in enumerate(zip(profile,profile[1:])):
            if y<=b[0]+1e-6: break
        # Cubic profile tangents keep the silhouette continuous over the knee and shoulder.
        prev,nxt=profile[max(0,j-1)],profile[min(len(profile)-1,j+2)]
        h=b[0]-a[0]; t=(y-a[0])/h
        def curve(k):
            m=(b[k]-prev[k])*h/(b[0]-prev[0])
            n=(nxt[k]-a[k])*h/(nxt[0]-a[0])
            return a[k]+(b[k]-a[k])*t*t*(3-2*t)+t*(1-t)*((1-t)*m-t*n)
        rows.append([y]+[curve(k) for k in range(1,len(a))])
    def fold(x,y,z,a,ao):
        # Long tension lines and shorter compression folds behind each joint.
        # Diagonal compression on the inside of the elbow and behind the knee.
        inside=cos(a) if m==fire else -cos(a)
        bias=.5+.5*sin(a+phase)
        q=phase+53*y+3.3*sin(a+phase+4*y)+1.4*sin(2*a-7*y)
        ridge=.52*sin(q)-.32*exp(-3*(1+cos(q+.6)))
        d=amount(y)*(ridge*(.56+.30*inside+.14*bias)+.22*sin(5*a+6*y))
        if m in (fire,slate):
            # Short asymmetric ridges pinch into a narrow trough. The elbow
            # faces forward and the back of the knee faces backward.
            arm=m==fire
            crease=y-(.265 if arm else .416)+.026*sin(a+phase)+.011*sin(2*a-phase)
            cuff=y-(.084 if arm else .132)+.018*cos(2*a+phase)
            def tuck(t,width):
                return exp(-((t+width)/width)**2)-1.2*exp(-((t-width*.45)/(.72*width))**2)
            d+=(.34+.66*inside)**2*((.004 if arm else .010)*tuck(crease,.021 if arm else .014)+.005*tuck(crease+.049+.012*sin(a),.013))
            d+=(.004+.002*bias)*tuck(cuff,.012)
            if not arm:
                d+=.006*max(0,-inside)*tuck(y-.545+.022*sin(3*a+phase),.016)
                d+=.004*sin(6*a+phase+9*y)*exp(-85*(y-.615)**2)
            if arm:
                z*=1-.15*min(1,max(0,(y-.032)*16),max(0,(.58-y)*9))
        elif m==rust:
            d+=.006*sin(9*a+27*y)*exp(-340*(y+.062)**2)
        x,y,z=x+d*cos(a),y+.002*sin(3*a+4*y+phase)*min(1,(rows[-1][0]-y)*36),z+d*sin(a)
        if shape: x,y,z=shape(x,y,z)
        return x,y,z,ao*(.98+min(.02,d*6))
    start=len(P)
    loft(m,rows,n,p,fold,weight=weight)
    # Interpolate the actual cut cloth so zips and welts deform with it.
    def surface(a,y,r=.001):
        i=min(steps-1,max(0,int((y-rows[0][0])*steps/(rows[-1][0]-rows[0][0]))))
        v=(y-rows[i][0])/(rows[i+1][0]-rows[i][0])
        u=((a+pi)/tau%1)*n; j=int(u); k=start+i*(n+1)+j
        def row(l): return Vector(P[l]).lerp(Vector(P[l+1]),u-j)
        return tuple(row(k).lerp(row(k+n+1),v)+Vector((r*cos(a),0,r*sin(a))))
    return surface
def welt(surface,m,a,b,y0,y1,w,weight,lift=.002,steps=18):
    def point(u,v):
        y=y0+(y1-y0)*v
        pt=surface(a+(b-a)*v+(2*u-1)*w,y,lift+.0006*sin(pi*u))
        vert(pt,m,u,v,1,weight(pt[1]))
    grid(86 if w==pi else 6,steps,point)
def seam(surface,a,y0,y1,weight,m,r=.001):
    cord(m,[surface(a,y0+(y1-y0)*k/30,.0016) for k in range(31)],r,5,weight)
for s in [-1,1]:
    j=3 if s<0 else 5; joint=j
    leg=lambda y:blend(j,j+1,y,.31,.53)
    fabric(slate,[(.045,.087,.078,0,0,.38),(.069,.093,.084,0,0,.78),(.107,.091,.083,0,0,1),
        (.165,.082,.076,-.003,0,1),(.233,.078,.073,-.008,0,1),(.277,.078,.071,-.006,0,1),
        (.344,.071,.067,.002,0,1),(.388,.077,.07,.008,0,1),(.422,.085,.072,.012,0,1),
        (.46,.081,.072,.008,0,1),(.511,.079,.074,.002,0,.89),(.61,.091,.084,0,0,.92),
        (.699,.098,.091,0,0,.85),(.755,.091,.081,0,0,.73),(.81,.071,.065,0,0,.53),(.86,.05,.041,0,0,.45)],
        76,54,s*2,lambda y:.005+.007*exp(-100*(y-.125)**2)+.006*exp(-120*(y-.42)**2),
        leg,.87,lambda x,y,z:legform(x,y,z,s))
    # The side seam and pocket are sewn into the cloth by CARGO. A second
    # strip on top bridged the tight bends and poked out beside the knee.
    loft(ink,[(.042,.086,.079,0,0),(.059,.091,.084,0,0)],24,
        warp=lambda x,y,z,a,b:(x,y+.006*smooth(x,0,.065),z,b))
    # Wrist to shoulder, articulated through the elbow.
    j=7 if s<0 else 9; joint=j
    sleeve=lambda y:blend(j,j+1,y,.14,.40)
    arm=fabric(fire,[(0,.048,.046,0,0,.48),(.038,.059,.057,0,0,.85),(.085,.065,.063,0,0,1),(.16,.072,.07,0,0,1),(.267,.088,.084,-.009,0,.98),(.36,.079,.077,0,0,1),
        (.423,.082,.076,0,0,1),(.485,.086,.075,0,0,1),(.522,.084,.069,0,0,1),
        (.55,.074,.056,0,0,1),(.575,.047,.033,0,0,1),(.59,.001,.001,0,0,1)],
        76,50,s*.9,lambda y:(.006+.004*exp(-260*(y-.26)**2)+.005*exp(-450*(y-.082)**2))*min(1,abs(y-.59)*14,y*24),
        sleeve,.80,lambda x,y,z:cap(x,y,z,s))
    loft(rust,[(.004,.044,.042,0,0),(.001,.05,.049,0,0),(.005,.053,.052,0,0),(.032,.061,.06,0,0),(.036,.058,.056,0,0)],36)
    seam(arm,s*2.41,.036,.553,sleeve,rust,.00145)
    # The hook-and-loop tab wraps the outer cuff, independently of
    # the gathered fabric underneath it.
    loft(ink,[(.008,.055,.054,0,0),(.01,.056,.055,0,0),(.025,.0605,.0595,0,0),(.027,.0605,.0595,0,0)],12,arc=(s*1.59-.68,s*1.59+.68))
    angle=s*1.55
    welt(arm,rust,angle,angle,.368,.493,.52,sleeve,.0015)
    welt(arm,zipper,s*1.19,s*1.19,.376,.484,.056,sleeve,.003)
    cord(gold,[arm(s*1.19,.481,.005),arm(s*1.23,.469,.006),arm(s*1.26,.455,.006)],.0018,6,sleeve)
    joint=11 if s<0 else 12
    loft(ink,[(-.038,.044,.04,0,0),(-.025,.049,.043,0,0),(.015,.047,.046,0,0)],28)
    # Insulated palm, four curled finger stalls and an opposed thumb.
    loft(ink,[(-.112,.048,.026,.002,-s*.003),(-.093,.055,.033,0,0),(-.076,.053,.034,0,0),(-.05,.044,.036,0,0),(-.023,.043,.036,0,0)],32,.77)
    for k in range(4):
        x=.039-.026*k; l=[.074,.082,.075,.059][k]
        curl=.61+.115*k+s*.132
        rings=[(1,0),(.975,.57),(.93,.86),(.86,1),(.73,.93),(.66,1),(.49,1),(.43,.93),(.36,1),(.17,1.04),(0,1)]
        # Sweep each ring in the normal plane of its curved centreline.
        def finger(t,r,a):
            w=t*curl; h=r*.016*sin(a)
            return (x+(.007-.003*k)*t+r*.0128*cos(a),
                    -.095-l*sin(w)/curl-s*h*sin(w),
                    -s*(.003+l*(1-cos(w))/curl)+h*cos(w))
        joint=18+(0 if s<0 else 4)+k
        for m,angle in [(boot,(-pi,0)),(ink,(0,pi))]:
            def stall(u,v):
                t,r=rings[round(v*(len(rings)-1))]
                mat=m if s>0 else (ink if m==boot else boot)
                vert(finger(t,r,angle[0]+u*pi),mat,u,v)
            grid(8,len(rings)-1,stall)
        cord(strap,[finger(t,r,0) for t,r in rings],.00095,5)
        joint=11 if s<0 else 12
        # Follow the superellipse rather than bridging open air at the knuckle.
        def piping(rx,rz,y):
            X=x*min(1,rx/.053)
            return X,y,s*(rz*(1-abs(X/rx)**(2/.77))**(.77/2)+.0005)
        cord(shadow,[piping(*r) for r in [(.053,.029,-.103),(.055,.033,-.093),(.053,.034,-.076),(.049,.035,-.062)]],.0012)
    loft(boot,[(-.133,0,0,.05,-s*.049),(-.13,.012,.014,.052,-s*.048),(-.118,.018,.018,.058,-s*.04),(-.10,.018,.019,.061,-s*.03),(-.085,.022,.022,.056,-s*.021),(-.067,.022,.023,.04,-s*.014),(-.049,.017,.016,.027,-s*.01)],22,.91)
    loft(strap,[(-.046,.045,.038,0,0),(-.043,.047,.04,0,0),(-.028,.05,.044,0,0),(-.026,.047,.041,0,0)],28)
    pad(boot,0,-.036,s*.041,.025,.01,.003,12)
    pad(strap,-.008,-.036,s*.045,.013,.008,.002,10)
    cord(tape,[(.007,-.042,s*.045),(.007,-.03,s*.045)],.001)
    loft(boot,[(-.116,0,0,0,-s*.019),(-.11,.044,.011,0,-s*.019),(-.101,.049,.014,0,-s*.021),(-.075,.047,.015,0,-s*.022),(-.051,.037,.012,0,-s*.026),(-.045,0,0,0,-s*.026)],24,.8)
    cord(strap,[(-.039,-.101,-s*.031),(0,-.092,-s*.038),(.035,-.099,-s*.032)],.0012)
joint=13
loft(slate,[(y,.127*r,.177*r,-.012,0) for y,r in [(-.108,.28),(-.094,.68),(-.065,.91),(-.021,1),(.034,.96),(.068,.76),(.089,0)]],40,.88)
joint=14
coat=lambda y:blend(16,14,y,-.075,.145)
# A single yoke from the neck to the outside of the shoulder, cut high under the arm.
shell=fabric(rust,[(-.103,.143,.196,-.005,0,.48),(-.08,.161,.213,-.009,0,.78),
    (-.033,.169,.219,-.013,0,1),(.06,.162,.209,-.008,0,1),(.17,.147,.19,-.003,0,1),
    (.244,.145,.199,-.008,0,1),(.315,.141,.231,-.014,0,1),(.366,.131,.252,-.017,0,1),
    (.395,.123,.249,-.019,0,1),(.422,.114,.238,-.018,0,1),(.451,.105,.219,-.014,0,1),
    (.474,.096,.189,-.011,0,1),(.494,.09,.15,-.005,0,1),(.513,.078,.112,0,0,1),
    (.53,0,0,0,0,.6)],74,86,.63,lambda y:(.005+.008*exp(-95*(y-.01)**2))*min(1,max(0,(.39-y)*12)),
    coat,.86,torso)
# Turn the cut edge inward, then gather it into the pelvic liner. Sample
# the hem itself so flutter and delayed yaw cannot split the outer join.
def lining(u,v):
    a=tau*u-pi
    lip=Vector(shell(a,-.103,0))
    seat=Vector((.094*cos(a)-.012,-.047,.142*sin(a)))
    pt=lip.lerp(seat,v)
    pt.y-=.021*sin(pi*v)
    vert(pt,rust,u,v,.48-.3*v,(16,13,v))
grid(86,3,lining,True,True)
welt(shell,rust,0,0,-.102,-.084,pi,coat,.002,3)
for s in [-1,1]:
    seam(shell,s*2.52,-.082,.351,coat,rust,.0014)
    welt(shell,rust,s*.94,s*.68,-.016,.165,.067,coat,.0024)
    welt(shell,zipper,s*.94,s*.68,-.016,.165,.021,coat,.0038)
    cord(gold,[shell(s*.68,.165,.006),shell(s*.71,.144,.008),shell(s*.725,.134,.008)],.002,6,coat)
welt(shell,rust,0,0,-.1,.501,.106,coat,.004,80)
welt(shell,zipper,0,0,-.1,.501,.022,coat,.0055,80)
# Interdigitated moulded teeth on the centre tape, weighted like the shell.
for i in range(188):
    y=-.096+.00315*i
    sign=(-1)**i
    cord(strap,[shell(sign*.022,y,.006),shell(-sign*.002,y,.007)],.00135,5,coat)
for s in [-1,1]: seam(shell,s*.09,-.082,.345,coat,fire,.0008)
welt(shell,zipper,-.48,-.42,.219,.345,.025,coat,.0026)
cord(gold,[shell(-.42,.345,.004),shell(-.43,.317,.006)],.0019)
cord(ink,[shell(0,.449,.008),shell(0,.43,.009)],.005)
cord(gold,[shell(0,.431,.01),shell(.015,.394,.014)],.002)
bodyEnd=len(F)
# A hood hangs from the nape. Its broad bottom folds under, the middle
# draws in on one side and the lip rolls back inside the opening.
hood=lambda y:blend(17,14,y,.32,.545)
def drape(x,y,z,a,b):
    rim=smooth(y,.37,.55)
    rear=max(0,-cos(a))
    tuck=.009*sin(5*a+36*y)+.006*sin(3*a-54*y)
    fold=(1-rim*.76)*(.003*sin(7*a+26*y)+tuck)*smooth(y,.318,.391)
    return (x+cos(a)*fold, y+rim*(.009-.053*rear**2)+.005*sin(3*a+19*y),
            z+sin(a)*fold,b)
loft(fire,[(.322,.012,.042,-.155,0,.35),(.325,.025,.061,-.158,0,.43),
    (.328,.036,.081,-.161,0,.57),(.332,.043,.096,-.164,0,.74),
    (.339,.054,.114,-.166,0,.87),(.351,.062,.126,-.166,0,.94),
    (.369,.067,.135,-.168,0,.98),(.385,.07,.139,-.166,0,1),
    (.398,.069,.142,-.164,0,1),(.422,.062,.145,-.155,0,1),
    (.448,.071,.148,-.146,0,.92),(.466,.069,.149,-.14,0,.82),
    (.483,.081,.147,-.132,0,1),(.508,.086,.141,-.12,0,1),
    (.527,.084,.136,-.111,0,.82),(.538,.086,.134,-.103,0,1),
    (.546,.087,.133,-.099,0,1),(.551,.083,.128,-.096,0,.93),
    (.548,.076,.122,-.095,0,.63),(.532,.072,.119,-.099,0,.42),
    (.513,.065,.114,-.105,0,.36),(.493,.056,.108,-.11,0,.25),
    (.47,.049,.104,-.126,0,.21),(.446,.035,.098,-.144,0,.16),
    (.428,.026,.076,-.148,0,.15),(.411,.016,.054,-.153,0,.13)],52,.86,drape,weight=hood)

# The stand grows from the yoke, opens around the chin and turns
# in at the top. Draw the pull and the two cord stops on that surface.
def collar(x,y,z,a,b):
    front=max(0,cos(a))
    t=max(0,min(1,(y-.445)/.125))
    dip=.053*front**6+.009*front
    x+=t*(.021*exp(-((abs(a)-.71)/.31)**2)+.003*sin(3*a))
    return x,y-t*dip+.002*sin(4*a),z,b
stand=[(.412,.085,.123,-.009,0,.48),(.442,.098,.133,-.01,0,.8),
    (.465,.108,.133,-.008,0,1),(.498,.115,.127,-.006,0,1),
    (.52,.119,.122,-.005,0,.9),(.531,.117,.121,-.002,0,.9),
    (.551,.119,.123,0,0,1),(.568,.121,.123,.001,0,1),
    (.574,.12,.122,.001,0,1),(.577,.116,.118,0,0,.75),
    (.572,.111,.114,0,0,.45),(.547,.103,.108,-.002,0,.38),
    (.502,.087,.094,-.003,0,.28),(.473,.08,.092,-.004,0,.2)]
loft(fire,stand,72,.9,collar)
def lip(i,a,h):
    y,x,z,c,d,b=stand[i]
    return collar(c+(x+h)*signed(cos(a),.9),y,d+(z+h)*signed(sin(a),.9),a,b)[:3]
cord(zipper,[shell(0,.44,.006)]+[lip(i,0,.004) for i in range(2,9)],.0048,8)
for s in [-1,1]:
    a=s*.75
    pin=lip(6,a,.004)
    tip=lip(3,a,.009)
    pad(boot,*pin,.005,.005,.005,8,.9)
    cord(ink,[pin,lip(5,a,.006),lip(4,a,.009),tip],.0024,6)
    pad(boot,*tip,.004,.008,.004,8,.75)
joint=15
# The same pivot as the skeleton. The gaiter wraps the throat before
# widening at the jaw. Leave space for his chin to turn inside the collar.
headStart=len(P)
def gaiter(x,y,z,a,b):
    front=max(0,cos(a))
    face=front**3
    nose=exp(-(z/.021)**2-((y+.046)/.019)**2)
    cheek=exp(-((abs(z)-.049)/.024)**2-((y+.039)/.025)**2)
    lip=exp(-(z/.028)**2-((y+.078)/.011)**2)
    crease=sin(13*a+131*y)*.0012+sin(4*a-174*y)*.0019
    ease=(1-face)*.72+face*(1-smooth(y,-.116,-.078))
    return (x+face*(.018*nose+.006*cheek+.004*lip)+ease*crease*cos(a),
            y+.003*sin(4*a+30*y)*ease,z+ease*crease*sin(a),b*(1-.13*lip))
loft(slate,[(-.207,.062,.063,-.026,0,.32),(-.17,.068,.064,-.024,0,.46),
    (-.148,.069,.064,-.021,0,.52),(-.132,.071,.065,-.016,0,.6),
    (-.119,.08,.065,-.01,0,.7),(-.112,.086,.065,-.005,0,.82),
    (-.104,.089,.066,-.002,0,.92),(-.095,.091,.069,0,0,.97),
    (-.087,.092,.07,.001,0,1),(-.08,.093,.073,.001,0,1),
    (-.073,.094,.075,.001,0,.91),(-.065,.096,.078,.001,0,.96),
    (-.058,.097,.08,.001,0,1),(-.051,.097,.081,0,0,1),
    (-.044,.097,.082,-.001,0,1),(-.037,.098,.083,-.002,0,.96),
    (-.03,.098,.085,-.002,0,.84),(-.02,.097,.086,-.002,0,.72),
    (0,.096,.086,-.004,0,.55),(.03,.099,.085,-.006,0,.5),
    (.07,.091,.077,-.01,0,.38)],56,.92,gaiter)
# The helmet sits above the goggles in front and drops down over the
# nape. Both sides of the rolled lower edge follow that same line.
def brim(a):
    c=cos(a)
    return .036*smooth(c,.08,.92)-.023*smooth(-c,.04,.5)-.041*smooth(-c,.53,.81)
def crown(a,t):
    h=t*pi/2
    r=0 if t==1 else cos(h)
    return Vector((.003*sin(h)+.141*r**.91*signed(cos(a),.94),
                   .017+.125*sin(h)+brim(a)*(1-sin(h))**2,
                   .114*r**.86*signed(sin(a),.94)))

# Keep the openings in the shell itself. A dark strip laid on the outside
# used to float off the helmet at grazing angles. Each cut turns down to a
# dark floor, so it reads as a slot from the side too.
sides=80
levels=[0,.019,.043,.064,.085,.11,.14,.18,.22,.26,.302,.325,.348,.375,.4,.425,
        .45,.475,.5,.54,.58,.62,.66,.7,.74,.78,.82,.86,.9,.94,.973,1]
vents=[(44,49,2,4),(69,75,10,12),(70,75,14,16),(64,66,20,24)]
vents+=[(sides-b,sides-a,c,d) for a,b,c,d in vents]
top=len(P)
for i,t in enumerate(levels):
    for j in range(sides+1):
        k=len(P)
        vert(tuple(crown(-pi+tau*j/sides,t)),bone,j/sides,t,.92 if i==0 else 1)
        if i and j and not any(a<j<=b and c<i<=d for a,b,c,d in vents):
            F.extend([(k-sides-2,k-1,k),(k-sides-2,k,k-sides-1)])
    weld.append((k-sides,k))
for left,right,low,high in vents:
    u,v=(left+right)/2,(levels[low]+levels[high])/2
    edge=([(left,i) for i in range(low,high)]+[(j,high) for j in range(left,right)]+
          [(right,i) for i in range(high,low,-1)]+[(j,low) for j in range(right,left,-1)])
    inner=[]
    for j,i in edge:
        corner=j in (left,right) and i in (low,high)
        # Round just the ends. Inset in both directions before descending.
        a=-pi+tau*(u+(j-u)*(1-(.65 if corner else .18)/(right-left)))/sides
        t=v+(levels[i]-v)*(1-(.62 if corner else .19)/(high-low))
        inner.append(crown(a,t))
    def join(outer,inside):
        for k in range(len(outer)):
            F.extend([(outer[k-1],outer[k],inside[k]),(outer[k-1],inside[k],inside[k-1])])
    last=[top+(sides+1)*i+j for j,i in edge]
    for material,depth,light in [(bone,.001,.72),(shadow,.001,.43),(shadow,.0045,.28)]:
        row=[]
        for pt in inner:
            n=(pt-Vector((0,.012,0))).normalized()
            row.append(len(P))
            vert(tuple(pt-depth*n),material,.5,.5,light)
        if material==bone or depth>.001: join(last,row)
        last=row
    centre=len(P)
    pt=crown(-pi+tau*u/sides,v)
    vert(tuple(pt-.005*pt.normalized()),shadow,.5,.5,.26)
    for k in range(len(last)): F.append((last[k-1],last[k],centre))

def gasket(x,y,z,a,b):
    # Turn the brow up over the glass, including both upper corners.
    return x,y+brim(a)+.009*smooth(cos(a),.42,.86),z,b
loft(ink,[(.021,.113,.092,0,0,.46),(.009,.124,.1,0,0,.64),(.007,.134,.107,0,0,.82),
          (.009,.138,.111,0,0,1),(.014,.14,.113,0,0,1),(.02,.139,.112,0,0,.9)],sides,.94,gasket)

# The liner fills the space under the strap when seen from below.
def liner(x,y,z,a,b):
    return x-.018*smooth(x,.04,.099),y+.029*smooth(cos(a),.06,.86)-.027*smooth(-cos(a),.1,.8),z,b
loft(ink,[(-.038,.099,.086,-.008,0,.46),(-.027,.116,.099,-.008,0,.66),
          (-.019,.126,.108,-.007,0,.78),(-.012,.132,.113,-.003,0,.83),
          (.004,.134,.114,-.002,0,.86),(.023,.13,.109,-.002,0,.76)],56,.9,liner)
# Padded ears and the two webbing straps which meet just under each ear.
for s in [-1,1]:
    pad(ink,-.028,-.03,s*.084,.052,.063,.019,20,.81)
    pad(boot,-.03,-.036,s*.094,.042,.049,.012,16,.85)
    cord(strap,[(-.073,-.008,s*.086),(-.054,-.049,s*.098),(-.017,-.077,s*.086),
                (.009,-.094,s*.068),(.034,-.108,s*.041)],.0054,7)
    cord(strap,[(.012,.002,s*.097),(.011,-.045,s*.099),(.009,-.094,s*.068)],.005,7)
    pad(ink,.009,-.089,s*.072,.011,.008,.005,10,.74)

# The elastic follows the shell right around the nape, through a retainer.
def band(x,y,z,a,b):
    return x,y+.016*cos(a)+.018*sin(a)**2*(1-smooth(cos(a),.12,.75)),z,b
loft(strap,[(-.016,.141,.114,0,0,.66),(-.015,.145,.118,0,0,.88),
    (-.012,.146,.119,0,0,1),(.019,.146,.119,0,0,1),(.022,.145,.118,0,0,.89),
    (.023,.141,.114,0,0,.7)],56,.94,band,(.932,tau-.932))
loft(boot,[(-.044,.002,.012,-.144,0,.65),(-.04,.005,.014,-.146,0,.9),
    (-.027,.005,.014,-.147,0,1),(.012,.005,.014,-.146,0,1),
    (.025,.005,.013,-.14,0,.91),(.03,.003,.01,-.135,0,.78)],14,.52)
pad(ink,-.152,-.022,0,.002,.005,.012,10,.75)
for s in [-1,1]:
    pad(ink,.074,.011,s*.101,.015,.025,.008,12,.67)
    pad(boot,.077,.011,s*.106,.009,.016,.003,10,.63)

# A single curved lens. Its thin rim and the deeper foam seal share the
# actual boundary, including the notch above the bridge of the nose.
def visor(u,v,size=1,depth=0):
    q=2*u-1
    high=.045-.019*q**8-.004*q*q
    low=-.043+.019*q**8+.003*q*q+.026*exp(-(q/.216)**2)
    z=.105*sin(1.046*q)*size
    # The reflection is continuous through the notch. The surface has
    # one curvature in height, independent of where the frame cuts it.
    y=size*(low+v*(high-low))
    x=.139-.081*(1-cos(1.21*q*size))-2.65*y*y-depth*(1+.27*q*q)
    return x,.004+y,z
U,V=48,14
grid(U,V,lambda u,v:vert(visor(u,v),glass,u,v))
border=([(0,i/V) for i in range(V)]+[(j/U,1) for j in range(U)]+
        [(1,i/V) for i in range(V,0,-1)]+[(j/U,0) for j in range(U,0,-1)])
for material,section in [(ink,[(1,0,1),(1.037,-.0007,1),(1.057,0,.89)]),
                         (boot,[(1.057,0,.89),(1.13,.001,1),(1.15,.004,1),(1.135,.013,.83)]),
                         (ink,[(1.135,.013,.83),(1.115,.019,.7),(1.08,.035,.46),(.98,.049,.34)])]:
    def trim(u,v):
        size,depth,shade=section[round(v*(len(section)-1))]
        pt=border[round(u*len(border))%len(border)]
        vert(visor(*pt,size,depth),material,u,v,shade)
    grid(len(border),len(section)-1,trim,True)
# The neck meets the skull off the old centreline (AT.skull).
for i in range(headStart,len(P)):
    x,y,z=P[i]
    P[i]=x,y,z-.025
# Blender computes smooth normals before packing indexed arrays for a single draw.
mesh=bpy.data.meshes.new('Snow Trip Simulator'); mesh.from_pydata(P,[],F); mesh.update()
N=[v.normal.copy() for v in mesh.vertices]
for i,j in weld: N[i]=N[j]=(N[i]+N[j]).normalized()
# Bake the short-range visibility of the articulated outfit. The far field
# changes with the pose and is deliberately excluded from this local bake.
pose=json.loads(subprocess.check_output(['node',str(Path(__file__).with_name('pose.mjs'))]))
M=[Matrix([a[i:i+4] for i in range(0,16,4)]).transposed() for a in pose]
def skin(p,n,attr):
    _,_,_,j,k,t=attr
    m=M[j]*(1-t)+M[k]*t
    return m@Vector(p),(m.to_3x3()@n).normalized()
posed,normals=zip(*(skin(*item) for item in zip(P,N,A)))
tree=BVHTree.FromPolygons(posed,F,all_triangles=True)
print("mesh",len(P),len(F),flush=True)
assert len(P)<65536
samples=24
rays=[Vector((sqrt(t)*cos(i*2.39996),sqrt(t)*sin(i*2.39996),sqrt(1-t))) for i in range(samples) for t in [(i+.5)/samples]]
for i,(p,n) in enumerate(zip(posed,normals)):
    if not n.length: continue
    orient=Vector((0,0,1)).rotation_difference(n)
    start=p+n*.002; occ=0
    for ray in rays:
        distance=tree.ray_cast(start,orient@ray,.064)[3]
        if distance is not None: occ+=1-distance/.064
    u,v,shade,j,k,t=A[i]
    A[i]=(u,v,shade*max(.67,1-.52*occ/samples) if j in (7,9,14,16,17) else shade*max(.36,1-.92*occ/samples),j,k,t)
print('vertices',len(P),'triangles',len(F))
assert len(P)<65536
with open(out/'shell.bin','wb') as f:
    f.write(struct.pack('<3I',len(P),3*len(gear),3*bodyEnd))
    for p,n,a in zip(P,N,A): f.write(struct.pack('<12f',*p,*n,*a))
    for face in F: f.write(struct.pack('<3H',*face))
