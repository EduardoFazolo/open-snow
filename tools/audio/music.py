"""Separate only existing Sound performances. One clock and one gain for all three stems."""
import numpy as np
from scipy import signal,ndimage
from scipy.io import wavfile
import subprocess,sys,re
from pathlib import Path
def load(name):
    f,x=wavfile.read('tools/audio/out/'+name+'.wav')
    assert f==48000
    return x.astype(np.float32)/32768

def process(name):
    x=np.concatenate([load('motif'),load(name+'-source')])
    x[-480000:]*=np.cos(np.linspace(0,np.pi/2,480000))[:,None]**2
    raw=['ffmpeg','-hide_banner','-f','f32le','-ar','48000','-ac']
    r=subprocess.run(raw+['2','-i','-','-af','ebur128=peak=true','-f','null','-'],input=x.tobytes(),capture_output=True,check=True)
    l,*_,p=map(float,re.findall(r'([-.0-9]+) (?:LUFS|dBFS)',r.stderr.decode().split('Summary:')[-1]))
    print(name,l,p,flush=True)
    x*=10**(min(-19-l,-1-p)/20)
    mid=x.mean(1)
    opts=dict(nperseg=1024,noverlap=768)
    _,_,z=signal.stft(mid,48000,**opts)
    # Soft temporal mask separates attacks without modifying the summed signal.
    smooth=ndimage.uniform_filter1d(abs(z),33,axis=1)
    _,body=signal.istft(z*np.minimum(1,smooth/(abs(z)+1e-9)),48000,**opts)
    body=body[:len(mid)]
    for stem,y,rate in [('body',body[:,None],72),('detail',(mid-body)[:,None],56),('space',x-mid[:,None],72)]:
        subprocess.run(raw+ [str(y.shape[1]),'-i','-','-c:a','libopus','-b:a',str(rate)+'k','-y','public/audio/'+name+'-'+stem+'.opus'],input=y.tobytes(),check=True,capture_output=True)
for name in sys.argv[1:] or [m+n for m in ('dawn','day','golden','night') for n in '12']:
    process(name)
