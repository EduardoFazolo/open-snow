"""Synthetic film layers, generated entirely from new noise and impulses."""
import json
import numpy as np
from scipy import signal
from bake import OUT, SR, save

rng = np.random.default_rng(13987)
u = rng.uniform


def noise(t, lo, hi):
    y = signal.sosfilt(signal.butter(3, [lo, hi], fs=SR, btype='band', output='sos'), rng.normal(size=len(t)))
    return y/y.std()


def contact(t, chip=False):
    x = np.zeros_like(t)
    hard = rng.random()
    delay = .002
    for j in range(rng.integers(1, 5) if chip else rng.integers(2, 8)):
        start = int(delay*SR)
        s = t[:len(t)-start]
        if chip:
            y = noise(s, u(850, 1650), u(2400, 4400)) + u(.25, 1)*noise(s, 3900, 10300)
            attack, release = u(.00003, .00021), u(.00035, .0015)
        else:
            # Each patch bends and releases a different length of edge.
            # Most rebounds are damped before a second cycle.
            y = noise(s, u(95, 330), u(430, 850)+hard*520)
            y += u(.07, .29)*noise(s, 950, 2600)
            if rng.random() < .23:
                y += u(.25, .65)*np.sin(2*np.pi*s*u(185, 950))*np.exp(-s/u(.002, .01))
            attack, release = u(.00012, .003), u(.004, .022)
        x[start:] += y*(1-np.exp(-s/attack))*np.exp(-s/release)*u(.65, 1.2)*.74**j
        delay += u(.0003, .003) if chip else u(.004, .036)
    x[-64:] *= np.linspace(1, 0, 64)
    return x*.65/np.max(abs(x))


def moving_air(t, cloth):
    slow = noise(t, .13, .85)
    if cloth:
        x = noise(t, 130, 520)*.6 + noise(t, 510, 1800)*.28 + noise(t, 1800, 4700)*.08
        x *= .6 + .65*np.maximum(noise(t, .65, 3.7), 0)**1.4
    else:
        x = noise(t, 54, 174) + noise(t, 190, 610)*.62 + noise(t, 560, 2100)*.29 + noise(t, 2050, 5500)*.11
        x *= np.exp(.21*noise(t, 4, 15))
    x *= np.exp(.31*slow)
    return .056*x/x.std()


if __name__ == '__main__':
    path = OUT/'manifest.json'
    manifest = json.loads(path.read_text())
    for name, count, span in [('rebound', 64, .32), ('grit', 60, .05)]:
        t = np.arange(round(SR*span))/SR
        save(name, np.concatenate([contact(t, name=='grit') for _ in range(count)]))
        manifest[name] = dict(file=name+'.opus', count=count, span=span)
    for name in ['helmet', 'sleeve']:
        t = np.arange(SR*31)/SR
        save(name, moving_air(t, name=='sleeve'))
        manifest[name] = [name+'.opus']
    path.write_text(json.dumps(manifest, indent=2)+'\n')
