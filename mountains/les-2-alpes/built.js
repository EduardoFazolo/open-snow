// What was built by hand for this one mountain: the two stations of its chairlift from the plaza with the huts round them, the small things the films show standing there all winter,
// and the mark on its cabins. Everything else comes from the general parts in src/resort/.
export { summit as build } from './built/summit.js';
export { default as lasting } from './built/lasting.json' with { type: 'json' };
/** The resort's own mark: a white disc with the number between the two words. x: a canvas, w and h its size. */
export function mark(x, w, h) {
  x.font = `bold ${h * 0.5}px sans-serif`;
  x.textAlign = 'right';
  x.fillText('les', w * 0.36, h * 0.56);
  x.textAlign = 'left';
  x.fillText('alpes', w * 0.58, h * 0.56);
  x.beginPath();
  x.arc(w * 0.47, h * 0.5, h * 0.42, 0, 7);
  x.fill();
  x.fillStyle = '#0c0d10';
  x.textAlign = 'center';
  x.font = `bold ${h * 0.8}px sans-serif`;
  x.fillText('2', w * 0.47, h * 0.55);
}
