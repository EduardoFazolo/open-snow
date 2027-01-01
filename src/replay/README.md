# Snow Trip Simulator rides

Open Replays on the title screen or press P while riding. Save keeps the last twenty minutes locally in this browser. Watch plays the ring without saving. Import and Export use `.firn` files. Space pauses, V changes view, left and right skip five seconds, Shift with an arrow steps one sixtieth of a second, and Escape returns.

## Film writer

Use `encodeRide(ride)` from [format.js](./format.js) in Node or the browser. It returns an ArrayBuffer. Write a Uint8Array view of it to disk. `decodeRide(bytes)` accepts a buffer or a view. Call `game.replay.start(ride)` with the decoded object, or import the file. The film list accepts `film: true` or a head path. No video or audio is embedded.

```js
const ride = {
  name, run, date, film: true, duration, lens: { fovY: 71 },
  tracks: {
    position: { hz: 30, values: xyz },
    heading: { hz: 30, values: radians },
    normal: { hz: 30, values: normals },
    headPosition: { hz: 60, values: eyeXYZ },
    headOrientation: { hz: 60, values: eyeXYZW },
    hour: { hz: 1, values: [10.5] },
    day: { hz: 1, values: [358] },
  },
  events: [], weather: [],
};
```

Time is seconds from the first sample. Each track is a flat array or typed array, with sample i at i / hz. Include the last endpoint. A single sample holds for the whole ride. The board position is required. All positions are metres in game coordinates, Y up, north along negative Z. Heading is clockwise from north. Camera rotations are local-to-world XYZW quaternions, forward along camera negative Z. Use vertical FOV in degrees. Keep consecutive quaternion signs consistent for smaller files.

See `schema` in [format.js](./format.js) for component counts, precision and interpolation. Stance is an index into `stances`. Grounded is 0 or 1, speed is m/s, crash is remaining seconds, edge and slip are radians. In the stance `fly` tracks of the board carry the flight instead: edge is his bank, slip his pitch, drift how he leans on it, tweak the strain on the wing, load what it carries (g), skid how far the suit is open, tuck 1 under the canopy, charge how far that is open, brake how hard he flares, sink the seconds since he stood. Cabin has two bits: 1 in a cabin, 2 wearing the suit. Day is the one-based solar day of the year, hour is local decimal time, and date is the ISO library date. Exposure is the absolute renderer value and whiteBalance is linear RGB gain. Weather is preserved as opaque JSON. Events have time and type plus the corresponding game fields (jump power, land impact/air/spin/flips, crash speed, Walker step or toe fields).

## Binary layout

FIRN magic, little-endian uint32 version 1, little-endian uint32 byte length of the UTF-8 JSON directory, directory, then concatenated track payloads in directory order. Unknown tracks carry their descriptor and an uninterpreted Uint8Array named raw. Each known component is independently quantised to signed 32 bits and delta coded in blocks of sixteen. The block header byte gives the bit width of each zigzag-coded residual. Bits are low first with zero padding to the next byte. Predictor history crosses block boundaries and resets at the next component.

Run `node --test tests/*.test.js` and, with Vite running on a separate port, `ALONE=1 bash tools/turn.sh node tools/replay/check.mjs <port>`.
