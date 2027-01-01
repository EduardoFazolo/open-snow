# VR

Open the game over HTTPS or on localhost in a WebXR browser with WebGPU. **Enter VR** appears on the title and pause screens when the browser reports a headset. Leaving VR pauses the ride in place. **Resume** uses your previous view and settings.

Lean forward to go, sideways to turn and back to brake. Or steer with the left stick and use the right trigger to go or the left one to brake. On Touch controllers press B or Y for the menu, point and squeeze a trigger.

Without a headset, open `/?vr=pretend` on localhost. Move the mouse to look around, ride with the usual keys and press Escape to leave. Right-click for the menu, look at a choice and click it. Add `&gl` to try the WebGL copy.

## One ride, two eyes

Each headset frame advances the ride once. One camera encloses both views to choose ground, buildings and trees. The eyes share shadows, cloud lighting and snow maps. Each eye uses its own position in metres and its own off-centre lens. Only the depth scale changes.

Each eye goes through the game's drawing and smoothing, remembering its own colour, depth, motion, shade and clouds. WebGPU draws straight into the headset when available. Otherwise WebGL copies each finished canvas. Joining the copies slowed all three test rides.

Scene size follows the usual sharpness steps, counting missed headset refreshes. Both eyes always get a fresh view. Near the rim of each lens we reuse more of the last picture on still ground. This saved work at the same resolution. Moving shadows and newly exposed edges still get painted immediately.

## Checks

With Vite running, replace `PORT` with its port. The simulator has two 1440 × 1584 views 64 mm apart, a 72 Hz clock and two controllers.

```sh
bash tools/turn.sh node tools/vr/session.mjs PORT
bash tools/turn.sh node tools/vr/see.mjs PORT gpu
bash tools/turn.sh node tools/vr/see.mjs PORT gl thick
PLAIN=1 ALONE=1 bash tools/turn.sh node tools/vr/speed.mjs PORT
```

`see` puts the two eyes above the ordinary game at the same moment in `shots/vr/`. `speed` counts uncapped pairs at 60 km/h including the monitor copy. Add `GL=1` for the WebGL path.

On an M3 Pro, Medium was the highest level above 72 FPS on all three rides with direct WebGPU. It reached 90 FPS on the slope, 74 in the forest and 85 in the village. With WebGL the highest was Low. A real headset still needs testing for speed, tracking, comfort and controller fit.
