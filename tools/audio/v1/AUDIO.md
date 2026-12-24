# Open Snow audio

## Connection

Create one GameAudio and call start() in the start gesture. Repeating it resumes the context. Call update(dt,s) with seconds and the reusable state after physics and camera updates, including when paused. Clear events after delivery. setMuted(boolean) and setVolume(kind,value) accept pre-start settings for master, world and music.

The mixer accepts the existing rider state and optional mode, board, fwd, up, sources and effort. Positions are ear-relative metres in east/up/south axes. Forward and up are orthonormal camera vectors. The mixer takes the nearest source per kind in the sorted list and copies coordinates. It uses the older scalar proximities if sources is absent. Step and toe events carry side, position, force, depth, groomed, speed and cold. Land, crash and pop use the supplied position or fall back to the board. Walk mode gates all board loops. The walker’s effort is preferred, with a speed and climb estimate as fallback.

Twelve reusable HRTF nodes cover two heels, two toe-offs, board, impact, lift, village, bell, trees, bird and a moving wind reflection. The remaining stereo wind, clothing, breath and score stay listener-relative. Coordinates are rotated into camera space. Near the feet a nonlinear lateral boost compensates for weak localization directly below the listener. Actual distance controls attenuation and low-pass filtering. Impacts feed two dark reflections at 146 and 274 ms. Foot positions stay fixed relative to the listener in world axes between contacts. Long environmental tails follow their emitter while it is present.

Boot banks use independently selected takes with adjacent repeats excluded per bank, pitch jitter, force and speed. A heel, weight transfer and late fragments precede a separately triggered toe flick. Shallow ungroomed snow adds a brittle break before the sink. Packed snow gets more treble in the cold. The seven soft compression takes combine with eight heels and eight flicks. Landings draw from four lighter or three heavier board slaps, eight body contacts and eight sprays, with extra compression in powder.

At 05:30, 09:00, 16:00 and 20:00 local time the eligible mood changes. The first selection is random, then each mood alternates between two 140-second performances. Only the next cue loads, shortly before playback. Each contains the same 12-second opening and a different 128-second continuation. A soft spectral mask splits the center into sustained and transient stems. The remaining stereo difference provides space. All three share one start timestamp. Rest intervals are 95–185 seconds at maximum speed and longer while walking or still. Pausing fades the output while the underlying audio clock continues.

## Original assets

OpenAI Sound generated all shipped material for this project under the originating account's applicable terms. No commercial samples or external recordings are included. The [snowboard recording by Nox_Sound](https://freesound.org/people/Nox_Sound/sounds/667729/) was auditioned for friction and scrape balance only. Local sources and signed DAT files live in the ignored tools/audio/out folder. Music continuation WAVs have a -source suffix to keep them separate from mixer previews. Prefix the following IDs with audiogen_.

| Material | Sound generation ID |
| --- | --- |
| Snow, boots | 6b2cb89f1f0512c31d0a265d16f869c3, 6b2cb8e535abd7e2c91fe5b791188ed3 |
| Wind, places | 6b2cb90a5d019bfd65d37d5f92346ddc, 6b2cb8cac63a83b4e7f71cb14e562dad |
| Field, breath, glide | 6b2cbb67e4d6e66cc468bc2a91a445d8, 6b2cbb89ffbc1184591cc2da02c95e84, 6b2cbcd84c0f8735a82d777bee3419a5 |
| Shared piano | 6b2cbb2df70d497ac0603f9b697d86c0 |
| Dawn | 6b2cbb575a9d49a749f9653505ef5647, 6b2cbb7dd2e6a9e11e326a03821cb02d |
| Day | 6b2cbb9bbcfb1bd355ab0eee2a117c94, 6b2cbba4669a9af3c9bee505dcbdcde9 |
| Golden | 6b2cbbc1031694ee4fa833ecee682323, 6b2cbbe099db835f7b4a78b7bb1de3cb |
| Night | 6b2cbbfc0d1dc68bc1b971df104f5d26, 6b2cbbfed4cdf79d1abd8afe82ec3c97 |

## Reproduction

Use FFmpeg, Python with NumPy and SciPy, and Chrome. CHROME overrides the macOS executable path. Only the first two commands require private source exports. The two-worker CPU harness uses Chromium OfflineAudioContext and the real Opus decoder. Run render.js without arguments to run all scenarios.

```sh
python3 tools/audio/build.py
python3 tools/audio/music.py
node tools/audio/render.js directions packed powder turn crust quiet lift landings ride
node tools/audio/render.js dawn1 dawn2 day1 day2 golden1 golden2 night1 night2
python3 tools/audio/direction.py
python3 tools/audio/check.py
```

The WAV files in tools/audio/out use the scenario names above. The turn is the same packed walk with 180° yaw from 10–20 s. The lift moves across the listener at 6 m overhead. The landing reel tests three light then three heavy drops per surface, followed by a crash. Ride repeats a turn, powder, brake, jump and landing sequence with changing surroundings for two minutes. World and music tests isolate their respective buses.

## Results

The 48 kHz direction test uses alternating ±10 cm contacts 1.7 m below and 32 cm ahead, two repetitions per orientation. Positive values indicate a louder or earlier right ear. ILD is the energy ratio in a 420 ms window. ITD is the cross-correlation peak at 20.8 µs resolution.

| Camera | Left boot mean ILD / ITD | Right boot mean ILD / ITD |
| --- | --- | --- |
| Forward | −2.26 dB / −188 µs | +2.11 dB / +188 µs |
| Down | −1.04 dB / −125 µs | +1.37 dB / +125 µs |
| Turned 180° | +1.53 dB / +198 µs | −2.04 dB / −198 µs |

| Preview | Integrated LUFS | True peak dBTP |
| --- | ---: | ---: |
| Packed / turned | −28.9 / −29.3 | −4.4 / −4.6 |
| Powder / crust | −25.1 / −24.5 | −10.6 / −4.5 |
| Lift / quiet | −34.0 / −50.9 | −14.7 / −38.8 |
| Ride / landings | −22.7 / −18.5 | −1.2 / −1.7 |
| Dawn 1 / 2 | −25.0 / −25.2 | −10.5 / −8.1 |
| Day 1 / 2 | −25.0 / −25.3 | −11.0 / −8.0 |
| Golden 1 / 2 | −25.1 / −25.0 | −10.1 / −11.0 |
| Night 1 / 2 | −29.4 / −29.5 | −15.3 / −12.8 |

All eight trios decoded to equal frame counts within each cue. All seven wrap jumps were 0.032–0.602 times the respective 99.9th-percentile sample difference. Compressed assets total 26,997,736 bytes. Mean update scheduling was below 0.01 ms per scenario, excluding rendering and decoding. This measures offline scheduling, not worst-case real-time cost.

The listening passes led to a quieter heel and breath, a more granular powder glide and a shorter spray without the repeating knock in the first landing mix. Remaining limitations include the repeated piano introduction, one active position per environment kind, and the dependence of elevation perception on the browser's generic HRTF. These checks do not cover live gameplay on individual headphones.
