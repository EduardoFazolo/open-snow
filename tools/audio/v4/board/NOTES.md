# Open Snow board v4

146 single gestures in 14 mono banks, plus four 40 s stereo textures. The 18 Opus files and manifest total 4,829,719 bytes. All decode at 48 kHz. The manifest follows v3. Each pair in `takes` gives the start and length in seconds, excluding the 100 ms guards. Play the full length. Gestures run from lower to higher energy. The 24 entries of `breath_ride.kind` line up with the take indices, 12 in and 12 out. Use that field to alternate directions. The order of the bank alone does not alternate.

## Listening

I listened through every decoded take and texture in mono and through the minute audition. This is an isolated assessment. The game mix, a second listener and a listener on headphones still need to judge the result. The audition gives each family a listening level and preserves the differences within it. Use much less breath, rattle and falling snow under a real ride. The loader folds board textures to mono.

Powder takes longer to carry the rider's weight. The piste stops the board faster and leaves a tighter, brighter scatter. The two slides differ most in the upper grain. A slight cloth swish remains on the soft slide. The air has a steady open rush with very little of the trousers audible. I rejected a take with a voiced catch, small mouth clicks at the end of relief breaths, several hard buckle snaps, a branch whack and distinct clumps in the falling powder. Three second sessions supplied more varied branches, gear and rock.

The weakest three in isolation are **breath_relief** (can read as a long gust), **breath_ride** (quiet and free of chirps, though some inhales sound too evenly filtered) and **body_rock** (short and rough, but the heaviest contacts could still pass for hard snow). Listen for those in context before bringing their levels up. Some low thumps still share a shape, particularly on the firm piste. Keep the take bag active.

## Decoded checks

The strongest 30 ms window in the 35–150 Hz band falls 78–138 ms after the beginning of a powder landing and 62–86 ms on piste. The powder rise lasts 61–85 ms. The difference of about 15 dB below 150 Hz in the reference is relative to the preceding ride. Verify it with the live board and wind levels. It cannot be inferred from the peak of an isolated file.

| Texture | LUFS | dBTP | Mono wobble, dB | Worse channel, dB | L/R correlation |
| --- | ---: | ---: | ---: | ---: | ---: |
| deep_powder | -23.00 | -11.20 | 0.516 | 0.615 | 0.59 |
| slide_powder | -22.99 | -10.94 | 0.411 | 0.485 | 0.75 |
| slide_piste | -22.99 | -11.63 | 0.349 | 0.384 | 0.76 |
| flight | -23.00 | -11.60 | 0.428 | 0.487 | 0.60 |

Wobble uses the v3 150–3000 Hz envelope and 1.5–12 Hz modulation band. The largest absolute waveform autocorrelation after 300 ms was 0.058. The loudest bank reached -4.41 dBTP, measured after decoding with fourfold oversampling. The checker also scans offset arithmetic, silence between events, tails, order, duplicate waveforms and breath labels.

## Sources and edits

21 original OpenAI Sound sessions, with prompts and timing in the named JSON files. Matching WAV and DAT pairs stay in the ignored raw folder. No game, film, or third-party samples. In-house v3 board textures supply additional snow grain, falling spray and edge scrape. The v3 reference spectrum shapes the textures. Each uses two 44 s stretches from different perspectives in the source, one for the centre and one for the stereo difference. Each has a four-second overlap. Both receive spectral and level control before mixing.

Each landing keeps the low part of its own impact with a different stretch of rolling snow under it. The falls retain the original impact and cloth, with a short slide under the contact. A tree pass keeps a little of the low pressure change, with two different pieces of flight wind supplying most of its sound. The original isolated passes had almost identical sweeps.

The generated rider had whistles and voiced catches. The riding breaths use filtered noise shaped by each original breath's envelope and changing broad resonances. Relief uses the same transfer onto recorded air to avoid lip noise and a stuttering stretched tail. Short hit breaths retain the original exhalation with low tones reduced. These sounds do not establish the identity of a real performer.

## Rebuild

Run in this directory with Python 3.11 or newer, NumPy, SciPy, SoundFile with Opus, pyloudnorm, FFmpeg with libopus and the local raw pairs. Keep the v3 tools and board files in place. Run the two builds in order. They share the v3 writer for the manifest and measurements. The source slots in measurements.json are zero-based. A positive lead includes earlier sound and a negative one discards leading room tone.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 VECLIB_MAXIMUM_THREADS=1
python3 build.py
python3 events.py
python3 verify.py
python3 audition.py
```

The last two commands work from the public files without private originals. The audition is 60 s of stereo PCM with a 600 ms gap between families. It writes audition.wav and timestamps.txt in /tmp/open-snow-v4.
