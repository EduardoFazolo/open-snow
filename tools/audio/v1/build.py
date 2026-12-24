"""Master the local Sound exports. Run from repository root."""
from pathlib import Path
import subprocess
import numpy as np
from scipy import signal
from scipy.io import wavfile


F = 48000
out = Path('tools/audio/out')
def read(name, a, b, low=35, high=16000):
    rate, raw = wavfile.read(out / (name+'.wav'), mmap=True)
    assert rate == F
    x = raw[round(a*F):round(b*F)].astype(float)/32768
    return signal.sosfilt(signal.butter(2,[low,high],'band',fs=F,output='sos'),x,axis=0)

def encode(name,x):
    subprocess.run(['ffmpeg','-loglevel','error','-y','-f','f32le','-ar','48000','-ac',str(x.shape[1]),'-i','-',
                    '-c:a','libopus','-b:a','128k','public/audio/'+name+'.opus'],input=x.astype('<f4').tobytes(),check=True)

def master(x,rms=.1):
    return x * min(.82/abs(x).max(),rms/np.sqrt(np.mean(x*x)))

def fade(x, attack, release):
    for y, t in [(x,attack),(x[::-1],release)]:
        n=round(t*F)
        y[:n]*=np.sin(np.linspace(0,np.pi/2,n))[:,None]**2
    return x

def bed(name,x,overlap):
    n=round(F*overlap)
    phase=np.linspace(0,np.pi/2,n)[:,None]
    x[-n:]=x[-n:]*np.cos(phase)+x[:n]*np.sin(phase)
    # Put the wrap inside contiguous audio. Runtime also crossfades codec boundaries.
    encode(name,master(np.roll(x[n:],len(x)//3,axis=0)))

powder=master(read('glide',1.4,23.4,85,4600))
powder+=master(read('wind',1,23,75,1150),.053)
bed('powder',powder,3.5)
bed('edge',read('snow',14,26,170,11500),2.2)
skid=master(read('snow',29.9,35.93,280,12500))
skid+=master(read('snow',2,8.03,470,10500),.083)
bed('skid',skid,1.4)
bed('pines',read('places',3.2,11.92,110,4800),1.7)
bed('village',read('places',12.2,23.9,190,2450),2.5)
bed('cable',read('places',26,35.96,55,2400),1.8)
bed('wind',read('wind',1,23,52,3200),4)
for name,a,b,h in [('rollers',36,39.6,5400),('bell',48,59,5400),('chough',62.28,70.5,7500)]:
    encode(name,master(fade(read('places',a,b,100,h),.012,.55),.075))

for name,a,b,h in [('soft',.915,1.76,2400),('hard',11.61,12.45,6100),('pop',13.81,14.4,3900)]:
    x=master(read('boots',a,b,48,h),.15) * (.45 if name=='pop' else .78)
    spray=master(read('snow',48.55,48.55+len(x)/F,250,h),.115)
    encode(name,fade(x+fade(spray,.018,.37),.004,.12))
encode('spill',master(fade(read('snow',51.19,52.77,65,5900),.01,.3)))

# Fixed-length slots keep codec delay out of event timing. Fades end before each boundary.
def bank(name, source, peaks, length, pre, low, high):
    takes=[]
    for p in peaks:
        x=read(source,p-pre,p-pre+length,low,high).mean(1,keepdims=True)
        takes.append(master(fade(x,.008,length*.29),.115))
    encode(name,np.concatenate(takes))

bank('heel','boots',[1.06,2.05,2.99,4,4.97,5.98,7.03,8.03],.42,.115,48,1900)
bank('sink','field',[.82,2.28,3.62,4.93,6.26,7.7,9.26],.58,.105,65,2600)
bank('pack','field',[12.69,13.55,15.16,16.63,17.46,18.2,20.5,21.86],.38,.08,170,10200)
bank('break','field',[24.06,24.66,25.43,26.23,27.09,27.68,29.23,32.12],.36,.09,210,12100)
bank('cloth','field',[38.24,38.76,39.85,40.42,41.13,41.74,42.18,42.88],.36,.13,300,7200)
bank('flick','field',[28.83,29.98,30.6,31.48,32.89,33.53,34.39,35.07],.24,.055,430,9400)
bank('slap','field',[59.94,61.38,63.38,65.08,66.89,68.63,70.4],.8,.105,42,10500)
bank('spray','glide',[2.6,4.4,6.3,8.3,11.5,14.7,18.2,22.2],.82,.13,100,7300)
bank('lung','breath',[4.94,7.7,10.7,13.6,16.4],2.62,1.3,160,5200)
