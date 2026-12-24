from build import *
m=json.load(open(out/'manifest.json'))
for k,v in m['takes'].items():
 y=np.frombuffer(subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(out/v['file']),'-ar','6000','-f','f32le','-']),dtype='f')
 clips=[y[round(t*6000):round((t+d)*6000)] for t,d in v['takes']]
 scores=[(float(abs(s.correlate(a,b,method='fft')).max()/np.sqrt((a@a)*(b@b))),i,j) for i,a in enumerate(clips) for j,b in enumerate(clips[:i])]
 print(k,round(max(scores)[0],3),[(i,j) for v,i,j in scores if v>.65])
