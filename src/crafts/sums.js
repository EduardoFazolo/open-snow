// Small sums every craft and the rider do a hundred times a picture.
export const G = 9.81;
export const clamp = (v, a, b) => Math.min(Math.max(v, a), b), mix = (a, b, t) => a + (b - a) * t, ease = (r, dt) => 1 - Math.exp(-r * dt);
export const ramp = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
