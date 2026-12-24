# Open Snow board, snow and body

OpenAI Sound originals. Each JSON session record contains the prompt, timeline and generation ID. The raw directory holds the paired original WAV and signed DAT files locally. The recovered session has uncertain prompt provenance after an interruption and is excluded from the masters. No camera audio was used as source material. Four reference clips informed only local aggregate measurements.

## Selection and playback

The continuous prompts described the same board at changing speeds, with pressure changes and no discrete gestures. The second hardpack session had better low-frequency weight than the first fast pass. The first powder session kept the same perspective at all speeds. The more direct isolated-action prompts supplied extra impacts, binding and boot takes. Timed generation sections are approximate. The measurements file records the selected source and offset for each take.

The selection process rejected sections with large level discontinuities, excess treble, sustained periodicity or overly strong peaks by ranking competing windows. It excluded short guards, overlaps without adequate decay and weak events, then ranked candidates by envelope, attack, tail and duration. Each event is a contiguous excerpt. Each complete step is intended to play once at heel contact with no separate toe layer. No steps were assembled from pieces.

The 42 s loops use 45 s of source with a 3 s equal-power overlap. A short boundary taper at a quiet point protects the Opus seam. The alternate skids were effectively mono, so the stereo difference from the first corresponding performance follows the main envelope at about −14 dB. This cancels on mono fold-down. All speed tiers aim at −23 LUFS with no baked gain progression. Bring up speed in the engine.

Start with one glide at unity and equal-power fades between adjacent tiers. Keep board_body 14–18 dB below it. On loaded turns bring the carve up to −6 to −2 dB while dipping glide by 3–5 dB. Trade carve for skid as slip grows. Use spray_fall about 12 dB below the skid and let it die away after release. Leave jacket and breath 18–24 dB below close impacts. These are starting points for the mixing lab.

## Limits

All checks were numerical. No listening or game review was available. In particular speech, timbre, real-world scale, action identity, complete boot motion and perceived repetition require listening. Prioritize breath_effort for naturalness and absence of phonation, skid_powder for texture and repetition, and glove_snow for a few slow attacks and residual tail noise. The motion of continuous sound may be narrower than the camera reference, which included wind and automatic gain. Short fades are used at the outer edges of the selected events.

## Rebuild

From this directory with Python, NumPy, SciPy, SoundFile with Opus, pyloudnorm and FFmpeg with libopus installed, run sequentially. The first two commands produce the core manifest on a clean build. The full-rate correlation check evaluates lag from 300 ms through the end on the decoded mono sum. Peak estimates use fourfold oversampling. Band values in measurements.json are summed power relative to below 400 Hz, split at 400, 1200 and 3500 Hz. Swing is the 90th minus 10th percentile in 50 ms windows. Seam is the greatest absolute channel discontinuity in dBFS.

```sh
python3 build.py hard hardSecond carvepiste carvepisteSecond carvepowder carvepowderSecond powder powderAlt piste skid skidAlt
python3 shots.py core coreB contact
python3 build.py detail detailSecond
python3 shots.py body bodyRoom land landRoom fallClose fallCloseRoom feet bootClose motionAlt clumps
python3 check.py
```

## Sound generation records

- `body` — `removed`
- `bodyRoom` — `removed`
- `bootClose` — `removed`
- `carvepiste` — `removed`
- `carvepisteSecond` — `removed`
- `carvepowder` — `removed`
- `carvepowderSecond` — `removed`
- `clumps` — `removed`
- `contact` — `removed`
- `core` — `removed`
- `coreB` — `removed`
- `detail` — `removed`
- `detailSecond` — `removed`
- `fallClose` — `removed`
- `fallCloseRoom` — `removed`
- `feet` — `removed`
- `hard` — `removed`
- `hardSecond` — `removed`
- `land` — `removed`
- `landRoom` — `removed`
- `motionAlt` — `removed`
- `piste` — `removed`
- `powder` — `removed`
- `powderAlt` — `removed`
- `recovered` — `removed`
- `skid` — `removed`
- `skidAlt` — `removed`

## Verified export

The 37 files and manifest occupy 13,332,693 bytes. The 200 events were selected from 848 candidates after initial screening. All decoded at 48 kHz. The highest estimated true peak was −4.16 dBTP. Across textures the greatest absolute full-rate autocorrelation beyond 300 ms was 0.086, the largest seam step was −52.3 dBFS, and all stereo correlations were above 0.66. The 50 ms level swings were 8.65–13.59 dB. Fast powder and gentle sideslip were below 10 dB. Most non-body layers were about 10–15 dB down in the presence band and 15–20 dB down above 3.5 kHz. The deliberately muffled board_body was 30 and 41 dB down.
