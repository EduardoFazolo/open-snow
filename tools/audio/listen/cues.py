"""Render the listening room's original wood, ice and air gestures."""
from pathlib import Path
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
import soundfile as sf

root = Path(__file__).parent
rng = np.random.default_rng(414)
sr = 48000
# Length, peak dB, air direction & strength, then (time, Hz, decay seconds, weight).
cues = {
    'move': (.14,-27,0,0, (0,740,.013,1)),
    'choose': (.52,-19,1,.08, (0,440,.031,1),(.046,880,.079,.44)),
    'back': (.38,-21,-1,.12, (0,440,.026,.75),(.053,294,.043,1)),
    'open': (1.18,-20,1,.54, (0,147,.11,1),(.135,440,.162,.32)),
    'close': (.64,-21,-1,.48, (0,294,.065,.55),(.127,147,.06,1)),
    'place': (.84,-21,1,.13, (0,294,.035,1),(.031,440,.061,.38)),
    'drop': (1.45,-25,-1,.83, (0,247,.035,.51),(.07,165,.062,.42),(.126,147,.046,.13)),
    'pause': (.48,-22,-1,.19, (0,330,.049,1),(.045,220,.062,.56)),
    'resume': (.56,-22,1,.23, (0,220,.038,.69),(.055,330,.087,1)),
    'weather': (1.24,-25,1,.68, (0,330,.062,.44),(.14,494,.077,.14)),
    'time': (1.12,-24,-1,.21, (0,392,.033,.76),(.155,294,.048,.56)),
    'land': (1.03,-21,1,.14, (0,220,.082,1),(.066,330,.12,.53),(.13,494,.15,.32)),
    'save': (1.16,-21,1,.14, (0,247,.042,.83),(.081,370,.062,.56),(.188,440,.087,.34)),
}

def noise(t, lo, hi):
    y = sosfilt(butter(2,[lo,hi],fs=sr,btype='band',output='sos'),rng.normal(size=len(t)))
    return y / y.std()

for name,(duration,peak,direction,air,*notes) in cues.items():
    t = np.arange(round(duration*sr))/sr
    dry = np.zeros_like(t)
    for start,f,d,g in notes:
        u = np.maximum(t-start,0)
        attack = 1-np.exp(-u/.0014)
        dry += g*attack*noise(t,680,4800)*np.exp(-u/.003)*.34
        for ratio,level in [(1,1),(2.013,.29),(3.92,.135),(5.41,.065)]:
            phase = 2*np.pi*f*ratio*(u+.00026*(1-np.exp(-u/.006)))
            dry += g*attack*level*np.sin(phase)*np.exp(-u*ratio**.65/d)
    channels = []
    for side in [-1,1]:
        x = np.clip((t-.008*side)/(.64*duration),0,1)
        bright = x if direction>0 else 1-x
        wind = ((1-bright)*noise(t,100,630)+bright*noise(t,580,2600)*.42)
        wet = noise(t,290,3800)*np.exp(-t/min(.112,duration*.14))*(1-np.exp(-t/.032))
        wet /= np.linalg.norm(wet)
        y = dry + air*.31*wind*np.sin(np.pi*x)**2 + .081*fftconvolve(dry,wet)[:len(t)]
        channels.append(y*np.clip((duration-t)/.04,0,1)**2)
    audio = np.array(channels).T
    sf.write(root/(name+'.wav'),audio*10**(peak/20)/np.max(abs(audio)),sr)
