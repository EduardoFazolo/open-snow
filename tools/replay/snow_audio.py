"""Low-rate film controls and isolated low-band contacts. No sample audio."""
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.signal import find_peaks, butter, sosfilt
import subprocess
from breaths import breaths


def wind_levels(path, start, duration):
    # Analyse at 2 kHz. Discard the audio and retain only slow absolute levels.
    raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-ss', str(start), '-i', str(path),
        '-t', str(duration), '-map', '0:a:0', '-ac', '1', '-ar', '2000', '-f', 'f32le', '-'])
    x = np.frombuffer(raw, '<f4')
    at = np.arange(int(np.ceil(4*duration))+1)/4
    values = []
    for low, high in [(40, 84), (84, 135), (135, 300)]: # rumble, the hum of the air round the helmet, flutter
        y = sosfilt(butter(4, [low, high], fs=2000, btype='band', output='sos'), x)
        level = 10*np.log10((y[:len(y)//100*100].reshape(-1, 100)**2).mean(1)+1e-10)
        slow = gaussian_filter1d(level, 1.6)
        slow += .25*(slow-gaussian_filter1d(slow, 8))
        values.append(np.interp(at+.06, np.arange(len(level))*.05+.02, slow))
    return dict(hz=4, values=np.stack(values, 1).round(1).ravel().tolist())


def breath_events(path, start, duration):
    return [dict(time=round(b['time']-start, 2), type='breath', length=round(b['length'], 2), high=round(b['high'], 1), low=round(b['low'], 1))
            for b in breaths(path) if 0 <= b['time']-start < duration]


def without_breath(track, width, events):
    # The measured loudness holds the breath too. Bridge it, or the snow would swell with every breath; never by more than 6 dB, for a real slap.
    v, hz = np.array(track['values'], float).reshape(-1, width), track['hz']
    at, line = np.arange(len(v))/hz, v.copy()
    for e in events:
        a, b = e['time']-1.2/hz, e['time']+e['length']*1.3+1.2/hz
        i = (at > a) & (at < b)
        if i.any() and a > 0 and b < at[-1]:
            for j in range(width):
                bridge = np.interp(at[i], [a, b], np.interp([a, b], at, line[:, j]))
                v[i, j] = np.maximum(np.minimum(v[i, j], bridge), line[i, j]-6)
    track['values'] = v.round(1).ravel().tolist()


def add_snow(ride, bands, path):
    start = ride['source']['from_']
    t = np.arange(len(bands))/30 + 1024/24000  # centre of the measurement window
    at = start + np.arange(int(np.ceil(4*ride['duration']))+1)/4
    slow = gaussian_filter1d(bands, 2.8, axis=0)
    levels = np.stack([np.interp(at+.06, t, slow[:, j]) for j in (3, 2, 1)], 1)
    ride['tracks']['snowBands'] = dict(hz=4, values=levels.round(1).ravel().tolist())
    ride['tracks']['windBands'] = wind_levels(path, start, ride['duration'])
    fast = gaussian_filter1d(bands, 1, axis=0)
    times = start + np.arange(int(np.ceil(10*ride['duration']))+1)/10
    riding = np.stack([np.interp(times+.04, t, fast[:, j]) for j in (3, 2, 1)], 1)
    ride['tracks']['edgeBands'] = dict(hz=10, values=riding.round(1).ravel().tolist())
    # A board slap has a low transient AND a short upper body to it.
    # Reject wind-only peaks, lift noise and the already marked body blows.
    low, body = bands[:, 0], bands[:, 1]
    prominence = low - gaussian_filter1d(low, 7)
    peaks, _ = find_peaks(prominence, height=5, distance=6, prominence=6)
    stance = ride['tracks']['stance']
    events = [e for e in ride['events'] if e['type'] not in ('knock', 'chatter', 'exhale', 'breath')]
    hits = [e['time'] for e in events if e['type'] == 'hit']
    for i in peaks:
        when = float(t[i] - start)
        if not 0 <= when < ride['duration'] or any(abs(when-u) < .3 for u in hits):
            continue
        if stance['values'][min(int(when*stance['hz']), len(stance['values'])-1)] != 1:
            continue
        if body[i] < slow[i, 1]+1 or low[i] < 25:
            continue
        force = np.clip((prominence[i]-3)/12, .12, 1)
        events.append(dict(time=round(when, 3), type='knock', force=round(float(force), 2)))
    # Local cracks in the board range can have almost no deep transient.
    residual = body - gaussian_filter1d(body, 4)
    cracks, _ = find_peaks(residual, height=3.4, prominence=5, distance=3)
    contacts = [e['time'] for e in events if e['type'] == 'knock']
    for i in cracks:
        when = float(t[i]-start)
        if not 0 <= when < ride['duration'] or body[i]<21:
            continue
        if stance['values'][min(int(when*stance['hz']), len(stance['values'])-1)] != 1:
            continue
        if any(abs(when-u)<.45 for u in hits) or any(abs(when-u)<.08 for u in contacts):
            continue
        force = np.clip((residual[i]-2)/8, .12, 1)
        events.append(dict(time=round(when, 3), type='chatter', force=round(float(force), 2)))
    puffs = breath_events(path, start, ride['duration'])
    for key in ('snowBands', 'edgeBands'):
        without_breath(ride['tracks'][key], 3, puffs)
    events += puffs
    ride['events'] = sorted(events, key=lambda e: e['time'])

