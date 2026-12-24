# dbgi -> npz: per frame stabiliser quaternions and brightness records
import sys,struct,numpy as np,mmap
f=open(sys.argv[1],'rb'); b=mmap.mmap(f.fileno(),0,access=mmap.ACCESS_READ)
def varint(b,i):
    r=s=0
    while True:
        c=b[i]; i+=1; r|=(c&127)<<s; s+=7
        if c<128: return r,i
def fields(m):
    i=0; o={}
    while i<len(m):
        k,i=varint(m,i); w=k&7
        if w==0: v,i=varint(m,i)
        elif w==5: v=struct.unpack('<f',m[i:i+4])[0]; i+=4
        elif w==1: v=m[i:i+8]; i+=8
        else: n,i=varint(m,i); v=m[i:i+n]; i+=n
        o[k>>3]=v
    return o
i=0; F=[];Q3=[];Q4=[];X=[];T=[];C=[];CN=[];E=[]
fl=lambda s,n: np.frombuffer(s,'<f4')[:n] if s else np.zeros(n)
while i<len(b):
    k,j=varint(b,i); n,j=varint(b,j); m=b[j:j+n]; i=j+n
    if k>>3!=2: continue
    r=fields(fields(m)[1]); h=fields(r[1]); s=fields(fields(r[11]).get(7,b'')) if 11 in r else {}
    T.append(h.get(2,0)); F.append(h.get(3,0)); Q3.append(fl(s.get(3),4)); Q4.append(fl(s.get(4),4)); X.append([s.get(1,0),s.get(5,0) if isinstance(s.get(5,0),float) else 0,len(s)])
    a=fields(r[21]) if 21 in r else {}
    E.append(np.concatenate([fl(a.get(12),3),fl(a.get(16),3),fl(a.get(17),3),fl(a.get(31),3),[a.get(13,0),a.get(35,0) or 0]]))
    if 20 in r and len(F)%30<2:
        e=fields(r[20]); C.append(fl(e.get(82),256)); CN.append([len(F)-1]+[e.get(q,0) if isinstance(e.get(q,0),(int,float)) else 0 for q in (1,2,3,4,5,8,9,10,48,49,57,70,76)])
np.savez(sys.argv[2],t=np.array(T)*1e-6,f=np.array(F),q3=np.array(Q3),q4=np.array(Q4),x=np.array(X),e=np.array(E),curve=np.array(C),cn=np.array(CN))
print(len(F),len(C))
