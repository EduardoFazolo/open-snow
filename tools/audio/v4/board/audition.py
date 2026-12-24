"""One minute of representative decoded takes. No shortening of events."""

import json
from pathlib import Path

import numpy as np
import soundfile as sf

from build import S, base, out

folder = Path("/tmp/open-snow-v4")
folder.mkdir(exist_ok=True)
manifest = json.loads((out / "manifest.json").read_text())
selection = {
    "weight_powder": [1, 6, 11],
    "weight_piste": [1, 6, 11],
    "powder_spill": [2, 8],
    "body_powder": [3, 10],
    "body_piste": [1, 5, 11],
    "body_wood": [1, 5],
    "branch_brush": [1, 6, 10],
    "body_wall": [0, 2, 4],
    "body_rock": [0, 3, 5],
    "gear_rattle": [1, 4, 7],
    "breath_ride": [8, 15],
    "breath_hit": [1, 4, 8],
    "breath_relief": [3],
    "tree_whoosh": [1, 5, 11],
}
clips = {}
for k, ids in selection.items():
    v = manifest["takes"][k]
    x, sr = sf.read(out / v["file"])
    pieces = []
    for i in ids:
        a, b = v["takes"][i]
        if pieces:
            pieces.append(np.zeros(round(0.135 * S)))
        pieces.append(x[round(a * S) : round((a + b) * S)])
    y = np.concatenate(pieces)
    clips[k] = np.column_stack([y, y])
    if k == "breath_ride":
        assert [v["kind"][i] for i in ids] == ["in", "out"]

silence = np.zeros((round(0.6 * S), 2))
n = 60 * S - sum(map(len, clips.values())) - 17 * len(silence)
for i, (k, v) in enumerate(manifest["textures"].items()):
    length = n // (4 - i)
    n -= length
    assert length > 2 * S
    x, sr = sf.read(out / v["file"], start=(6 + 4 * i) * S, frames=length)
    x[:4800] *= np.linspace(0, 1, 4800)[:, None]
    x[-4800:] *= np.linspace(1, 0, 4800)[:, None]
    clips[k] = x
parts = []
lines = ["48 kHz stereo · start and end in seconds · zero-based take indices"]
position = 0
for k, y in clips.items():
    if parts:
        parts.append(silence)
        position += len(silence)
    # One audition gain per family leaves differences between gestures intact.
    target = -28 if k.startswith("breath") or k == "gear_rattle" else -24
    y *= base.amp(min(target - base.meter.integrated_loudness(y), -3.5 - base.peak(y)))
    parts.append(y)
    label = ", ".join(map(str, selection[k])) if k in selection else "stereo excerpt"
    if k == "breath_ride":
        label += " (in, out)"
    lines.append(
        f"{position / S:06.3f} – {(position + len(y)) / S:06.3f}   {k:16s}  {label}"
    )
    position += len(y)
assert position == 60 * S
sf.write(folder / "audition.wav", np.concatenate(parts), S, subtype="PCM_24")
(folder / "timestamps.txt").write_text("\n".join(lines) + "\n")
print("\n".join(lines))
