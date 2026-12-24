"""Plot clinical landmarks, retained CMU channels and the final skeleton."""
from pathlib import Path
import sys, json, subprocess
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

cmu=np.load(Path(sys.argv[1])/'mean.npz')
def measure(*args):
    return json.loads(subprocess.check_output(['node','tools/rider/compare.mjs',*args]))
firm=measure()
powder=measure('--powder')
x=np.arange(128)/128
def average(run,key):
    phase=np.array([f['phase'] for f in run['frames']])
    v=np.array([f['pose'][key]+(1000*f['sink'] if key=='vertical' else 0) for f in run['frames']])
    if key in ('vertical','lateral'): v-=v.mean()
    return np.array([v[abs((phase-p+.5)%1-.5)<.009].mean() for p in x])

fig,axes=plt.subplots(4,4,figsize=(15,10),layout='constrained')
sources=dict.fromkeys(('hip','knee','ankle','elbow','list'),'Clinical')
sources.update(toe='Boot',vertical='Design')
for ax,k in zip(axes.flat,firm['samples'][0]):
    source=sources.get(k,'CMU')
    ref=cmu[k] if source=='CMU' else np.array([f[k] for f in firm['samples']])
    piste=average(firm,k)
    err=np.sqrt(np.mean((ref-piste)**2))
    unit='mm' if k in ('vertical','lateral') else '°'
    print(k,round(err,2),unit)
    for y,color,label in [(ref,'#172a46','Reference'),(average(powder,k),'#d48d15','Powder'),(piste,'#00847b','Firm')]:
        ax.plot(x*100,y,color=color,label=label,ls='--' if label=='Reference' else '-')
    ax.set_title(f'{k.capitalize()} ({source})   {err:.2f} {unit}',fontsize=10)
    ax.grid(alpha=.18)
    ax.set_xticks([0,25,50,75,100])
for ax in axes.flat[13:]: ax.axis('off')
axes.flat[13].legend(*axes.flat[0].get_legend_handles_labels(),loc='center left',frameon=False)
axes.flat[14].text(0,.5,'Clinical curves interpolate phase landmarks.\nHip is relative to pelvis. Toe is boot pitch.\nVertical travel excludes changes in snow depth.',va='center')
fig.suptitle('Right stride (%)    •    Firm snow RMSE against each reference',fontsize=16)
fig.savefig(Path(sys.argv[2])/'gait.png',dpi=140)
