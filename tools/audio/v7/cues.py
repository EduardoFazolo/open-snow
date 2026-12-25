"""Original one-shots. All excitations come from the local random generator."""
import numpy as np
from scipy import signal

from bake import OUT, SR, save

rng = np.random.default_rng(20082)
u = rng.uniform


def friction(t, lo, hi):
    x = signal.sosfilt(signal.butter(2, [lo, hi], fs=SR, output='sos', btype='band'), rng.normal(size=len(t)))
    return x / x.std()


def pulse(t, rise, decay):
    return (1 - np.exp(-t/rise))*np.exp(-t/decay)


def wood(t, body=False):
    # A broad initial shock, damped irregular board modes and the edge
    # rebounding a few times under decreasing load.
    x = np.zeros_like(t)
    delay = 0
    scale = u(.72, 1.25)
    for j in range(1 if body else rng.integers(2, 6)):
        s = np.maximum(t-delay, 0)
        y = friction(t, 65, 500)*pulse(s, .002, .032)
        for freq, amp, tau in [(81, .95, .057), (177, .82, .034), (337, .53, .019), (694, .23, .011)]:
            phase = freq*scale*u(.85, 1.15)*(s + .0018*(1-np.exp(-s/.009)))
            y += amp*np.sin(2*np.pi*phase)*pulse(s, .0009, tau)
        x += y * .56**j
        delay += u(.016, .061)
    if body:
        x += 1.9*friction(t, 30, 140)*pulse(t, .005, .07)
        x += .48*friction(t, 280, 2400)*pulse(t, .012, .13)
    return x


def clothes(t):
    x = np.zeros_like(t)
    for _ in range(7):
        s = np.maximum(t-u(0, .24), 0)
        x += friction(t, u(140, 400), u(900, 3300))*pulse(s, .018, u(.03, .11))
    return x


def binding(t):
    x = wood(t)*.36
    for i in range(rng.integers(5, 14)):
        s = np.maximum(t-.053-i*u(.007, .012), 0)
        x += pulse(s, .0004, .005)*np.sin(2*np.pi*u(950, 1450)*s)
    return x


def breath(t):
    air = friction(t, 180, 770) + .6*friction(t, 820, 1740) + .24*friction(t, 2300, 3700)
    return air*pulse(t, u(.08, .22), u(.27, .43)) * (1+.12*friction(t, 2, 9))


if __name__ == '__main__':
    import json
    path = OUT/'manifest.json'
    manifest = json.loads(path.read_text())
    for name, fn, n, span in [('slap', wood, 16, .45), ('body', lambda t: wood(t, True), 4, .8),
                               ('cloth', clothes, 5, .7), ('creak', binding, 5, .4), ('breath', breath, 6, 1.55)]:
        # Pack variants with a small silent margin; select by offset at playback.
        frames = []
        for _ in range(n):
            x = fn(np.arange(round(SR*span))/SR)
            x[-1600:] *= np.linspace(1, 0, 1600)
            frames.append(x * (.68 / np.max(np.abs(x))))
        save(name, np.concatenate(frames))
        manifest[name] = dict(file=name+'.opus', count=n, span=span)
    path.write_text(json.dumps(manifest, indent=2)+'\n')
