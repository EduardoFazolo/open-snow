import sys,struct
b=open(sys.argv[1],'rb').read(); 
def varint(b,i):
    r=s=0
    while True:
        c=b[i]; i+=1; r|=(c&127)<<s; s+=7
        if c<128: return r,i
        if s>63: raise ValueError
def parse(b,depth=0):
    i=0; out=[]
    while i<len(b):
        k,i=varint(b,i); f,w=k>>3,k&7
        if f==0 or f>4000: raise ValueError
        if w==0: v,i=varint(b,i); out.append((f,'v',v))
        elif w==5: out.append((f,'f',struct.unpack('<f',b[i:i+4])[0])); i+=4
        elif w==1: out.append((f,'d',struct.unpack('<d',b[i:i+8])[0])); i+=8
        elif w==2:
            n,i=varint(b,i)
            if i+n>len(b): raise ValueError
            s=b[i:i+n]; i+=n
            try: out.append((f,'m',parse(s,depth+1)) if n else (f,'s',b''))
            except Exception: out.append((f,'s',s))
        else: raise ValueError
    return out
def show(m,p='',lim=[0]):
    for f,t,v in m:
        if lim[0]>170: return
        lim[0]+=1
        if t=='m': print(f'{p}{f}:'); show(v,p+'  ',lim)
        else: print(f'{p}{f} {t} {v if t!="s" else v[:50]}')
# top level: repeated fields, one per frame packet
i=0; msgs=[]
try:
    while i<len(b) and len(msgs)<30000:
        k,j=varint(b,i); f,w=k>>3,k&7
        if w==2: n,j=varint(b,j); msgs.append((f,b[j:j+n])); i=j+n
        elif w==0: _,i=varint(b,j)
        elif w==5: i=j+4
        elif w==1: i=j+8
        else: print('stop',i,w); break
except Exception as e: print(e)
print(len(b),'bytes',len(msgs),'messages'); from collections import Counter; print(Counter(f for f,_ in msgs).most_common(6))
seen=set()
for n,(f,m) in enumerate(msgs[:400]):
    if f in seen: continue
    seen.add(f); print('--- field',f,len(m)); 
    try: show(parse(m),'',[0])
    except Exception as e: print('raw',m[:80])
