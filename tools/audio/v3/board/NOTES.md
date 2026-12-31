# Snow Trip Simulator · board on snow, second recording

The library contains 17 stereo loops of 40 seconds each and 106 mono events in eight banks. All 25 files use 48 kHz Opus. The files and manifest total 12,255,963 bytes. Play each event once using the manifest offset and duration in decoded seconds. A 100 ms guard separates events. Leave the full tail audible.

## Listening

I compared mono auditions of the decoded textures (two 10 s windows per loop, at 3 and 24 s) with the old ride at 23–27 and 31–34 s. I also auditioned every event family. These were isolated audio checks. I did not audition a new ride in the game. The first reference passage has bright irregular fine spray over a much quieter body. The second has a pronounced low swell, then settles quickly. The loops deliberately hold a steadier pressure than either excerpt. Let the pressure and speed curves in the game supply the larger arc. Equal loudness across speeds leaves room to set that gain in the engine.

The powder passes have a soft rolling center, with much less ticking than the initial edits. The firm piste passes have a tighter, brighter hiss. The piste edge has a finer intermittent crackle than the powder carve. I rejected an early fast powder edit with rattling and a mid-speed edit with audible pops despite low measured wobble. I also dropped hollow boot clicks, repeated clacking landings, wet impacts and an overly loud spray treatment. Some generated takes share a gesture even after duplicate screening. Avoid immediate repeats.

My three weakest sounds are **glide_piste_fast** (a faint pitched swish at speed), **land_piste_light** (a few attacks still sound wet or sharp) and **step_cold_pack** (the crisp crunch has less squeak and more similar timing across the set than I wanted). The chough calls include several whistle and trill shapes. Species identity is unverified. Set their distance with the game mix.

## Decoded measurements

Values are dB of mono fold-down band power relative to total power, followed by RMS envelope wobble in dB, integrated LUFS and estimated dBTP. The reference row uses the whole old ride. The other reference rows show why the two gestures should differ. Wobble uses 150–3000 Hz RMS in 10 ms blocks, subtracts a centered 1 s median in dB and measures the standard deviation after a 1.5–12 Hz zero-phase Butterworth bandpass. True peaks use fourfold oversampling. Stereo correlations run from 0.62 to 0.82. The largest single-channel wobble was 0.56 dB.

| Sound | 30–150 | 150–400 | 400–1200 | 1.2–3.5k | 3.5–8k | >8k | Wobble | LUFS | dBTP |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Old ride | -6.16 | -5.35 | -4.94 | -9.16 | -17.57 | -23.63 | 2.567 | — | — |
| 23–27 s | -12.45 | -7.94 | -6.76 | -3.34 | -10.86 | -16.04 | 0.987 | — | — |
| 31–34 s | -3.33 | -5.22 | -7.55 | -13.25 | -20.94 | -27.67 | 1.217 | — | — |
| glide_powder_slow | -5.69 | -4.3 | -5.7 | -11.13 | -21.06 | -26.08 | 0.445 | -23.0 | -11.58 |
| glide_powder_mid | -5.84 | -4.57 | -5.42 | -10.55 | -19.98 | -25.02 | 0.436 | -22.99 | -11.43 |
| glide_powder_fast | -6.23 | -4.79 | -5.1 | -10.01 | -19.03 | -23.01 | 0.467 | -23.0 | -10.22 |
| glide_piste_slow | -7.28 | -4.58 | -4.85 | -9.41 | -17.69 | -22.99 | 0.436 | -22.99 | -11.7 |
| glide_piste_mid | -6.81 | -4.97 | -4.99 | -8.93 | -16.85 | -21.85 | 0.432 | -23.0 | -11.69 |
| glide_piste_fast | -6.33 | -5.54 | -5.35 | -8.02 | -15.71 | -20.57 | 0.416 | -22.99 | -10.81 |
| glide_hard_mid | -8.4 | -5.75 | -4.7 | -6.91 | -14.54 | -19.69 | 0.383 | -22.99 | -11.63 |
| glide_hard_fast | -8.05 | -5.95 | -5.03 | -6.63 | -13.57 | -18.66 | 0.403 | -22.99 | -12.39 |
| carve_piste_soft | -7.6 | -5.41 | -4.8 | -7.76 | -15.06 | -20.77 | 0.443 | -22.99 | -9.18 |
| carve_piste_hard | -6.22 | -5.11 | -6.17 | -7.77 | -15.07 | -20.0 | 0.435 | -22.98 | -11.43 |
| carve_powder_soft | -5.34 | -4.59 | -6.09 | -10.42 | -18.0 | -22.15 | 0.441 | -22.99 | -5.27 |
| carve_powder_hard | -4.94 | -4.86 | -6.6 | -10.08 | -16.31 | -21.04 | 0.44 | -22.99 | -10.32 |
| skid_piste_soft | -7.7 | -5.01 | -5.05 | -8.0 | -14.93 | -19.93 | 0.415 | -22.99 | -11.02 |
| skid_piste_hard | -6.67 | -5.46 | -5.71 | -7.48 | -14.11 | -19.08 | 0.435 | -22.99 | -11.52 |
| skid_powder | -6.04 | -4.51 | -5.77 | -9.82 | -17.12 | -21.17 | 0.444 | -22.99 | -12.12 |
| slide_scrape | -8.55 | -5.3 | -4.45 | -7.74 | -15.51 | -20.57 | 0.419 | -22.99 | -7.53 |
| spray_fall | -12.03 | -7.44 | -4.4 | -5.39 | -11.28 | -15.21 | 0.475 | -22.98 | -5.63 |

## Sources and processing

All source audio came from new OpenAI Sound sessions. The old ride contributed only a smoothed power spectrum, saved in reference.txt. No ride samples, additional wind bed or v2 recordings were mixed in. The session JSON files record prompts and timing. The ignored raw directory contains 28 retained original WAV and DAT pairs. Unused sessions were deleted after selection. Rejected portions of a retained session stay in that original.

Each texture had three candidates. Selection ranked level stability, resonances, waveform repetition and tone. The edits use regional level control, phase dispersion to spread out hard ticks, and surface-specific spectral weighting. The piste and skid edits let more of the direct high frequencies through. For nearly mono sources the stereo difference uses a second recording of the same action, identified in measurements.json. It cancels in mono. Each 44 s selection has a 4 s equal-power overlap with the playback boundary placed at a low-energy point.

The events came from two or three differently prompted sessions per family. Each uses a separate original gesture with its recorded decay. The edits include small speed changes and gain matching. I reinforced the board events with different excerpts of this library's snow and falling spray, mixed into each take. Steps include a little sideslip grain. Source rows in measurements.json give session, source seconds, tail level relative to the peak block, playback speed and leading samples trimmed after retiming.

## Local rebuild

Run here with Python, NumPy, SciPy, SoundFile with Opus support, pyloudnorm and FFmpeg with libopus. Keep measurements.json for the original candidate rankings. The retained raw files are local only.

```sh
python3 build.py powder piste hard carvepiste carvepowder skid detail
python3 events.py
python3 verify.py
```
