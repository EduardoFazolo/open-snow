// Numbers that are the same for everything in one picture: sun, air, time, lamps, where the camera stands.
// three.js gives every single thing that is drawn a copy of its own of every number, compares them all for each of them and sends each one that changed: with 150 things
// that were some 870 tiny letters to the graphics chip for one picture. Made here, a number is kept, compared and sent once for a whole drawing (or computing) step.
// Not for what differs from thing to thing (`onObjectUpdate`), nor for what is changed while things are being drawn (`onBeforeRender`): those take `uniform` from three/tsl.
import { uniform as each, uniformArray as eachArray, renderGroup } from 'three/tsl';
export const uniform = (value, type) => each(value, type).setGroup(renderGroup);
export const uniformArray = (values, type) => eachArray(values, type).setGroup(renderGroup);
