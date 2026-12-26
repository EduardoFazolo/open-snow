/** A volume 0..1 as he sees it, as a gain: half way sounds half as loud, which is 10 dB less. */
export const loudness = v => Math.min(Math.max(v, 0), 1) ** (0.5 / Math.log10(2));
