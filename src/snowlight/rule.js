import { wgslFn } from 'three/tsl';
// ?light=new. One rule for every form in the snow, fitted to traced snow (docs/SNOW_LIGHT.md; the same in numbers: `rule` in tools/snowlight/ours.py).
// Tracks, boots, the board's cut and broken lumps only say how they lean and how much of the sun other snow hides from them.
/** Sun on snow, against its angle to the sun `nl`. level: the same for the ground without the form. own: 1 where the form also knows its shadow. Light goes a good centimetre through
    snow, so a side turned away is never as dark as its angle says; what is only slope and throws no shadow (drifts, swells) has to show its far side by the angle alone. */
export const snowSun = wgslFn(`fn snowSun(nl:f32, level:f32, own:f32)->f32{
  if(nl>=level){return max(nl,0.0);}
  let w=mix(0.22,1.5,own); let l=max(level,0.0);
  return (sqrt(nl*nl+w*w)+nl)/(sqrt(l*l+w*w)+l)*l;
}`);
/** Share of the sun left in a small shadow: some always comes through and round. */
export const LEAK = 0.05;
/** What sunlit snow throws into the shade beside it: of the sun a small form loses (hidden or turned away) its neighbours give this share back, and into his own long shadow a little too.
    Measured on four pictures of the reference film, brightness by brightness (blue over red at 140 of 255: film 1.06 to 1.12, without it 1.23, with it 1.14): shade between crumbs is nearly grey,
    only wide shade is blue. With the open sky alone every track on a run was drawn in dark blue. */
export const NEXT = 0.14,
  ROUND = 0.035;
/** And the sky's own light over sunlit ground comes mixed with what the snow has thrown up: this much less colour. */
export const PALER = 0.22;
export const paler = wgslFn(`fn paler(sky:vec3f, much:f32)->vec3f{
  let grey=dot(sky,vec3f(0.3,0.52,0.18))*vec3f(0.93,1.0,1.1);
  return max(mix(sky,grey,much),vec3f(0.0));
}`);
