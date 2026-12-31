from build import *
import re
manifest=json.loads((out/'manifest.json').read_text())
metrics=json.load(open('measurements.json'))
notes="""# Snow Trip Simulator · mountain ambience

All audio comes from new OpenAI Sound generations. Reference camera recordings were analysed locally for dynamics and spectral balance only. No samples of them entered a prompt, render or export.

## Mix

Use the suggested dB trims in the manifest after equal-power interpolation. Keep only one altitude air bed dominant. Start valley at −12 dB, slope at −11 and summit at −9. Interpolate toward night air at −17 after dusk. The exposed crest can carry ridge wind at −5 and drift at −15 during blowing snow. In calm weather use soft wind at −12. In the trees reduce exposed wind by 10–16 dB and bring sheltered spruce up to −10. Fade toward canopy wind at −9 as weather rises. Offset the two forest playheads independently.

Crossfade helmet air through 20, 45 and 80 km/h at −12, −6 and 0 dB. Ease it out below walking speed. Reduce weather by 3–6 dB at speed. Give the board transient priority. Keep village day, evening and night mutually exclusive at −7, −10 and −14. Open chairs at −6 retain outdoor air. In a gondola use −8 and attenuate outdoors by 15–20 dB. Crossfade the terminal at −5 only near the station. Trigger rollers from tower crossings, never on a timer. Keep distant events sparse and avoid extra long reverbs on already distant sources.

## Production and checks

Run `python3 build.py` from this directory to add missing exports with local source pairs. Explicit asset names force a rebuild. Requires numpy, scipy, soundfile, pyloudnorm and FFmpeg with libopus. Run `python3 check.py` to check the decoded banks. The raw directory holds original paired WAV and signed DAT exports locally. Per-render JSON preserves the prompt and timed sections. The manifest uses seconds in decoded 48 kHz audio. Each mono bank has 100 ms between edits.

Beds use 56-second windows from two 62-second recordings with 8-second equal-power overlaps, including the wrap. The slow helmet recording had two isolated excessive transients, removed with overlaps. Low-frequency filtering, stereo balance, slow envelope adjustment and peak control precede constrained VBR encoding. Selection favours quiet boundaries and clear transients. Selection indices in measurements.json are zero-based recording and slot pairs.

Listening review used short mono excerpts of the decoded beds and event families, including checks on the distant calls, mechanical creaks and snow. Measurements cover the full decoded files except the sampled spectral windows. No claim of verified species, absence of incidental syllables or music, or subjective realism. Audition village and voice recordings for stray words before release. Forest day isolates diffuse movement from the two canopy recordings, so it shares material with forest wind. Branch snow has ten source falls and four staggered, speed-adjusted two-fall combinations (recording index 2). The corresponding interrupted requests could not be confirmed and were not repeated.

The chairlift cable recordings were almost mono, so separate chair_air recordings provide outdoor width. Extra recordings at index 2 use chair_flex for chair creaks, powder_shift for settling and far_voices_extra for laughter. Repetitive calls and hard mechanical knocks were culled. Use similarity.py to check pairs inside each bank.

The least convincing details in spot checks were the sustained chair groans, the thin distant whoops and the limited granular detail of wind drift. Keep creaks very low and infrequent. Avoid triggering similar calls together. Keep drift below the main wind.

## Decoded measurements

AC is maximum absolute normalized mono autocorrelation from one second onward. LR is channel correlation. Seam is the boundary step divided by RMS sample step. Swing is P90 minus P10 of mono 50 ms RMS. Bands are energy below 400 Hz and above 3500 Hz relative to total, using sampled Hann windows. True peak uses 4× oversampling.

|Bed|LUFS|dBTP|AC|LR|Seam|Swing dB|Low dB|High dB|Max DC|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
"""
for k,v in manifest['textures'].items():
 q=metrics[k]
 notes+='|'+k+'|'+'|'.join(f'{a:.3f}' for a in [v['lufs'],q['dbtp'],q['ac'],q['corr'],q['seam'],*q['swing_low_high']])+f"|{q['dc']:.2e}|\n"
notes+='\n## Generation ledger\n\nThe two perspectives used sheltered location microphones and a wider documentary perspective. Source descriptions below are prompt excerpts.\n\n'
for p in sorted(Path('.').glob('*[01].json')):
 a=json.load(open(p));ids=re.findall('audiogen_[a-z0-9]+',a['t'])
 notes+=f"- {p.stem} · {', '.join(ids)} · {a['args']['caption']['description'].split(' French Alps')[0]}\n"
Path('NOTES.md').write_text(notes)
