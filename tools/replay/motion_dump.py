# all djmd records of a film -> npz: t(s), quat(4), acc(3), wb, iso, shutter
import sys,struct,numpy as np
src=open(__file__.replace('motion_dump','djmd_dump')).read().split('# top level')[0]; exec(src)
b=open(sys.argv[1],'rb').read(); i=0; R=[]
def unpack(s):
    o=[];i=0
    while i<len(s): v,i=varint(s,i); o.append(v)
    return o
while i<len(b):
    k,j=varint(b,i); n,j=varint(b,j); m=b[j:j+n]; i=j+n
    if k>>3!=3: continue
    d={}
    def rec(m,p):
        for f,t,v in m:
            if t=='m': rec(v,p+(f,))
            else: d[p+(f,)]=v
    rec(parse(m),())
    g=lambda *k: d.get(k,0.)
    sh=unpack(d[(2,4,1)])
    R.append([g(1,2)*1e-6,g(2,9,1),g(2,9,2),g(2,9,3),g(2,9,4),g(2,10,2),g(2,10,3),g(2,10,4),g(2,6,1),g(2,3,1),sh[0]/sh[1],g(2,13,2),g(2,13,3)])
a=np.array(R); np.savez(sys.argv[2],t=a[:,0]-a[0,0],q=a[:,1:5],a=a[:,5:8],wb=a[:,8],iso=a[:,9],shutter=a[:,10],x13=a[:,11:13])
print(a.shape, a[-1,0]-a[0,0], np.diff(a[:,0]).min(),np.diff(a[:,0]).max(), np.linalg.norm(a[:,1:5],axis=1).std())
