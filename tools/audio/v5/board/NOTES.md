# Open Snow board v5

Two 44 s stereo loops, 48 kHz Opus. Public files including the v4-style manifest total 1,601,644 bytes. Both masters are equally loud. Set glide much lower in the ride to leave air between turns. Its 1.2–3.5 kHz band sits 10.5 dB lower relative to total power than carve's.

## Listening

I auditioned all three new Sound sessions, the original v4 slide_powder session, four pairs of decoded mixes and both final joins in mono. The first mix lurched and the next glide sounded submerged. Longer individual grains in the third made isolated taps too obvious. The final carve has a close, fine rolling crunch. The glide still has a hollow low wash at full monitoring level. This is the weakest point. I heard no steady beat or obvious join. Confidence is moderate until a blind listener hears the slow ride at game levels. No game or hour-long test here.

## Decoded checks

| Source | Waveform kurtosis | 5 ms RMS kurtosis | Wobble dB | LUFS | dBTP |
| --- | ---: | ---: | ---: | ---: | ---: |
| Gaussian control | 3.001 | 3.006 | 0.318 | | |
| v3 carve_piste_soft | 3.055 | 3.712 | 0.443 | | |
| carve_calm | 3.869 | 4.437 | 0.659 | -23.00 | -11.21 |
| glide_calm | 3.640 | 6.275 | 0.773 | -23.00 | -11.16 |

Pearson kurtosis on mono through the same third-order 1–6 kHz Butterworth bandpass, then on non-overlapping 240-sample linear RMS blocks. The Gaussian control exists only in the test. Larger envelope kurtosis indicates more occasional outliers and cannot identify snow on its own. Glide has fewer prominent grains and a longer tail relative to its quieter high band.

Wobble uses the v3 150–3000 Hz measure over 1.5–12 Hz. Irregular movement is higher than v3. The largest individual Fourier component in that range is 0.123 and 0.128 dB peak respectively. Maximum absolute modulation autocorrelation at lags of at least one second is 0.111 and 0.095. True peaks use v3 fourfold oversampling.

## Sources and rebuild

Original OpenAI Sound stereo sessions. Matching prompts are source0 (edge), source1 (gloved press) and source2 (flat glide, rejected for distant wind). WAV and DAT pairs stay in ignored raw/. The low cushion comes from the original unprocessed v4 slide_powder WAV. No film or third-party material.

The build selects 870 short pieces of cushion and 2,488 pieces of fine snow from the first two new takes. It shuffles, varies playback speed and overlaps windowed pieces around a circle. Tiny pieces recur in different combinations. No full scrape repeats within a loop. The foreground averages 64 pieces per second on edge and 13 on glide. A quieter dense layer fills the gaps. Gain is fixed per layer, with only a tick trim above 9 dB relative to 1.002 seconds of surrounding power and whole-file loudness adjustment. No phase dispersion.

Run here with the v3 Python dependencies and FFmpeg with libopus. Keep the original raw files in place for rebuilding. Verification only needs public audio and the v3 script.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 VECLIB_MAXIMUM_THREADS=1
python3 build.py
python3 build.py --verify
```
