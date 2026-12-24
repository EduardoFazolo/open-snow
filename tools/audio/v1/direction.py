from scipy.io import wavfile
from scipy.signal import correlate
import numpy as np
f,x=wavfile.read('tools/audio/out/directions.wav')
for i in range(12):
    t=i*1.5+.19
    l,r=x[round(t*f):round((t+.42)*f)].astype(float).T
    ild=10*np.log10((r@r)/(l@l))
    c=correlate(l,r)
    lag=np.argmax(c)-len(r)+1
    print(['level','down','rear'][i//4], 'LR'[i%2], '%.2f dB %.1f us'%(ild,lag*1e6/f))
    expected=(1 if i%2 else -1)*(-1 if i>=8 else 1)
    assert expected*ild>.5 and expected*lag>=3
