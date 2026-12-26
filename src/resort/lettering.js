// Words on boards and banners, drawn into a small picture.
import { CanvasTexture, LinearMipmapLinearFilter, SRGBColorSpace } from 'three/webgpu';
/** lines: one or more rows. wide: width over height of the board. back: its colour, or nothing for bare letters. more(context, width, height) may add to it. high: its pixels. */
export function lettering(lines, wide, back, ink = '#111', more, high = 128) {
  const c = document.createElement('canvas');
  c.height = high;
  c.width = Math.round(high * wide);
  const x = c.getContext('2d');
  if (back) {
    x.fillStyle = back;
    x.fillRect(0, 0, c.width, c.height);
  }
  x.fillStyle = ink;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  lines.forEach((l, i) => {
    let size = (c.height / lines.length) * 0.78;
    x.font = `bold ${size}px sans-serif`;
    size *= Math.min(1, (c.width * 0.92) / x.measureText(l).width);
    x.font = `bold ${size}px sans-serif`;
    x.fillText(l, c.width / 2, ((i + 0.54) * c.height) / lines.length);
  });
  more?.(x, c.width, c.height);
  const t = new CanvasTexture(c);
  Object.assign(t, { colorSpace: SRGBColorSpace, anisotropy: 8, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
  return t;
}
