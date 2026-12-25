"""How strong the forms in the snow are, by size, in percent of the brightness: contrast.py <picture> [x0 y0 x1 y1 in parts of the picture] ...
The reference film (drifts beside the run): 0.8 1.3 2.3 3.4 3.4 2.7 from 1 to 64 px, brightness 165. It has to rise from fine to coarse."""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as soft
box, files = (0.12, 0.66, 0.88, 0.97), []
for a in sys.argv[1:]:
    if a.count(',') == 3: box = tuple(map(float, a.split(',')))
    else: files.append((a, box))
print(f"{'':44}bright   2%  98%   lit r g b     shade r g b    1-2  2-4  4-8 8-16 16-32 32-64 px")
for f, (x0, y0, x1, y1) in files:
    im = Image.open(f).convert('RGB'); w, h = im.size
    a = np.asarray(im.crop((int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h)))).astype(float); y = a @ [.2126, .7152, .0722]
    s = [y] + [soft(y, q) for q in (1, 2, 4, 8, 16, 32)]
    hi, lo = a[y >= np.percentile(y, 80)].mean(0), a[y <= np.percentile(y, 10)].mean(0)
    print(f"{f.split('/')[-1][:43]:44}{y.mean():5.0f} {np.percentile(y, 2):5.0f}{np.percentile(y, 98):5.0f}  " + ' '.join(f'{v:4.0f}' for v in hi) + '  ' + ' '.join(f'{v:4.0f}' for v in lo) + '   ' + ' '.join(f'{100 * (s[i] - s[i + 1]).std() / y.mean():4.1f}' for i in range(6)))
