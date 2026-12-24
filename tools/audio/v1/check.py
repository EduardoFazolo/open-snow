from pathlib import Path
import subprocess,re
import numpy as np

for name in 'packed turn powder crust landings lift quiet ride dawn1 dawn2 day1 day2 golden1 golden2 night1 night2'.split():
    report=subprocess.run(['ffmpeg','-hide_banner','-i',f'tools/audio/out/{name}.wav','-af','ebur128=peak=true','-f','null','-'],capture_output=True,text=True,check=True).stderr.split('Summary:')[-1]
    print(name,*re.findall(r'[-.0-9]+ (?:LUFS|LU|dBFS)',report))

for name in 'wind powder edge skid pines village cable'.split():
    raw=subprocess.check_output(['ffmpeg','-loglevel','error','-i',f'public/audio/{name}.opus','-f','f32le','-'])
    x=np.frombuffer(raw,dtype='<f4').reshape(-1,2)
    n=5760
    # The last point in the equal-power overlap is PCM frame n-1.
    delta=np.abs(np.diff(x,axis=0))
    jump=delta[n-1].max()
    ratio=jump/np.percentile(delta,99.9)
    print(name,'wrap %.1f dBFS, %.3f x p99.9 slope'%(20*np.log10(jump),ratio))
    assert ratio < 1
