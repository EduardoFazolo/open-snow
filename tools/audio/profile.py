import numpy as np,sys
from scipy.io import wavfile
for k in sys.argv[1:]:
 f,x=wavfile.read('tools/audio/out/'+k+'.wav')
 x=x.mean(1)/32768
 for i in range(0,len(x)//f,12):
  y=x[i*f:(i+12)*f].reshape(-1,f//4)
  print(k,i, ' '.join(str(int(a)) for a in -10*np.log10((y**2).mean(1)+1e-10)))
