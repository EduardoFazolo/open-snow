"""Measure parts in their own frames. All dimensions in mm, with up positive in an elevation."""
import json

import cv2 as cv
import numpy as np


def register(photo, root):
    """Weak perspective at the scale of ONE link. No shear or separate X and Y scale to 'fix' its width."""
    im = cv.imread(str(root / photo['file']), cv.IMREAD_UNCHANGED)
    if im is None:
        raise FileNotFoundError(root / photo['file'])
    if im.dtype == np.uint16:
        im = (im >> 8).astype(np.uint8)
    if 'outline' in photo:
        mask = np.zeros(im.shape[:2], np.uint8)
        cv.fillPoly(mask, [np.int32(photo['outline'])], 255)
    elif im.ndim == 3 and im.shape[2] == 4:
        mask = im[:, :, 3]
    else:
        grey = im if im.ndim == 2 else cv.cvtColor(im, cv.COLOR_BGR2GRAY)
        _, mask = cv.threshold(grey, photo.get('threshold', 195), 255, cv.THRESH_BINARY_INV)
        mask = cv.morphologyEx(mask, cv.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    here, there = np.array(photo['landmarks'], np.float64).reshape(-1, 2, 2).transpose(1, 0, 2)
    reflect = np.diag([-1 if photo.get('flip') else 1, -1])
    fit, _ = cv.estimateAffinePartial2D(here @ reflect, there.copy(), method=cv.LMEDS)
    if fit is None:
        raise ValueError('Unusable landmarks for ' + photo['file'])
    fit[:, :2] = fit[:, :2] @ reflect
    scale = np.linalg.norm(fit[:, 0])
    residual = np.linalg.norm(here @ fit[:, :2].T + fit[:, 2] - there, axis=1) / scale
    if not np.isfinite(residual).all() or residual.max() > photo.get('tolerance', 25):
        raise ValueError(f"{photo['file']}: check the pose or the lens (miss by {residual.max():.1f} mm)")
    return mask, fit, residual


def edge(lo, hi, kind):
    if kind in ('width', 'height'):
        return (hi - lo) / 2  # radial error, comparable to that on a single edge
    return hi if kind in ('right', 'top') else -lo


def references(root, config):
    book = json.loads((root / config['references']).read_text())
    photos = {k: register(v, root) for k, v in book['photos'].items()}
    profiles = []
    for spec in book['profiles']:
        start, end, step = spec['stations']
        along = np.arange(start, end + .1, step, dtype=float)
        across = np.arange(*spec['range'], dtype=float)
        x, y = np.meshgrid(across, along)
        vertical = spec['edge'] in ('top', 'bottom', 'height')
        h, v = (y, x) if vertical else (x, y)
        targets = []
        for key in spec['photos']:
            mask, fit, _ = photos[key]
            def sample(u):
                xy = np.stack([u, v], axis=-1) @ fit[:, :2].T + fit[:, 2]
                hits = cv.remap(mask, xy.astype('f'), None, cv.INTER_LINEAR) >= 128
                if not hits.any(axis=1).all():
                    raise ValueError(f"{key}: no outline at {along[~hits.any(axis=1)]} in {spec['region']}")
                return edge(across[hits.argmax(axis=1)], across[-1 - hits[:, ::-1].argmax(axis=1)], spec['edge'])
            target = sample(h)
            if spec.get('bilateral'):
                target = (target + sample(-h)) / 2
            targets.append(target)
        axes = ['xyz'.index(a) for a in spec['plane']]
        profiles.append(dict(spec, along=along, target=np.median(targets, axis=0),
                             axes=axes if vertical else axes[::-1]))
    if set(config['weights']) != {p['region'] for p in profiles}:
        raise ValueError('Need at least one profile for every weighted region')
    return profiles, {k: round(float(d.max()), 2) for k, (_, _, d) in photos.items()}


def local(points, frame):
    m = np.asarray(frame).reshape(4, 4).T
    return ((points - m[:3, 3]) @ m[:3, :3]) * 1000


def section(triangles, spec):
    """Intersect the actual edges with the measuring plane. Sampling only vertices favours dense meshes."""
    axis, across = spec['axes']
    a, b = triangles.reshape(-1, 3), np.roll(triangles, 1, axis=1).reshape(-1, 3)
    keep = a[:, axis] != b[:, axis]
    x, y = a[keep, axis], a[keep, across]
    stop = b[keep, axis]
    slope = (b[keep, across] - y) / (stop - x)
    lo, hi = np.minimum(x, stop), np.maximum(x, stop)
    def measure(at):
        ok = (lo <= at) & (hi >= at)
        cut = y[ok] + (at - x[ok]) * slope[ok]
        if not len(cut):
            return np.nan
        return edge(cut.min(), cut.max(), spec['edge'])
    return np.array([measure(t) for t in spec['along']])


def profiles_of(vertices, triangles, ids, names, frames, profiles, rest=None):
    result = []
    for p in profiles:
        group = [names.index(part) for part in p['parts']]
        faces = triangles[np.isin(ids, group)]
        if 'rest' in p:
            if rest is None:
                raise ValueError('A rest range needs rest.y from the exporter')
            heights = 1000 * rest[faces].mean(axis=1)
            low, high = p['rest']
            faces = faces[(heights >= low) & (heights <= high)]
        frame = frames[p['frame']]
        tri = local(vertices[faces, :3], frame)
        for dim, low, high in p.get('clip', []):
            col = tri[:, :, 'xyz'.index(dim)].mean(axis=1)
            tri = tri[(col >= low) & (col <= high)]
        # A rigid object's joint need not be its midline. Register the
        # middle of the span along the sampling axis only. Preserve the
        # full width and height, and the frame for all the other parts.
        centre = 0.
        if p.get('centre') and tri.size:
            if p['centre'] != 'span' or not p.get('bilateral'):
                raise ValueError("Only a bilateral profile can use centre=span")
            axis = p['axes'][0]
            centre = float((tri[:, :, axis].min() + tri[:, :, axis].max()) * .5)
            tri[:, :, axis] -= centre
        shape = section(tri, p)
        if p.get('bilateral'):
            shape = (shape + section(tri, dict(p, along=-p['along']))) / 2
        # A missing profile is an error, never a perfect match.
        delta = np.nan_to_num(shape - p['target'], nan=-80.)
        result.append(dict(p, frame=frame, group=group, error=delta, centre=centre))
    return result


def unproject(view, distance):
    """Recover the visible surface from the depth pass, including foreshortening."""
    unit = lambda p: p / np.linalg.norm(p)
    eye = np.array(view['eye'])
    f = unit(view['aim'] - eye)
    right = unit(np.cross(f, view['up']))
    up = np.cross(right, f)
    h, w = distance.shape
    y, x = np.nonzero(distance)
    s = 2 * np.tan(np.deg2rad(view['fov']) * .5) / h
    rays = f + s * ((x + .5 - w * .5)[:, None] * right - (y + .5 - h * .5)[:, None] * up)
    return (y, x), eye + rays * distance[y, x, None]


def observe(view, passes, profiles, config, stem):
    depth, shade, ids, reverse = passes.transpose(2, 0, 1)
    pixels, world = unproject(view, depth)
    if len(world) < 50 or not np.isfinite(world).all():
        raise ValueError(f'{stem}: empty or invalid render')
    groups = ids[pixels]
    error = np.zeros(len(groups))
    regions = {name: [] for name in config['weights']}
    for p in profiles:
        selected = np.flatnonzero(np.isin(groups, p['group']))
        if not len(selected):
            continue
        xyz = local(world[selected], p['frame'])
        x = xyz[:, p['axes'][0]] - p['centre']
        if p.get('bilateral'):
            x = abs(x)
        at = p['along']
        inside = (x >= at[0] - 5) & (x <= at[-1] + 5)
        for dim, lo, hi in p.get('clip', []):
            inside &= (xyz[:, 'xyz'.index(dim)] >= lo) & (xyz[:, 'xyz'.index(dim)] <= hi)
        if p.get('surface'):
            axis, sign = p['surface']
            inside &= xyz[:, 'xyz'.index(axis)] * sign > 0
        if inside.sum() < 4:
            continue
        sample = np.interp(x[inside], at, p['error'])
        i = selected[inside]
        error[i] = np.where(abs(sample) > abs(error[i]), sample, error[i])
        regions[p['region']].append(float(np.mean(abs(sample))))
    scores = {k: round(float(np.mean(v)), 3) if v else None for k, v in regions.items()}
    present = [k for k, v in scores.items() if v is not None]
    if not present:
        raise ValueError(f'{stem}: none of the measured parts are in the picture')
    score = np.average([scores[k] for k in present], weights=[config['weights'][k] for k in present])
    grey = np.where(ids, shade, 226).clip(0, 255).astype('u1')
    outline = (ids > 0).astype('u1') * 255
    paint = cv.cvtColor(grey, cv.COLOR_GRAY2BGR)
    intensity = np.minimum(1, abs(error) / 30)[:, None] * .82
    tint = np.where((error > 0)[:, None], [15, 70, 245], [235, 135, 20])
    paint[pixels] = paint[pixels] * (1 - intensity) + tint * intensity
    for suffix, data in [('', grey), ('-error', paint), ('-outline', outline),
                         ('-depth', (depth * 1000).round().clip(0, 65535).astype('<u2'))]:
        if not cv.imwrite(str(stem) + suffix + '.png', data):
            raise IOError(stem)
    # Closed windows in silhouette and the number of back-facing pixels seen from outside.
    _, _, stats, _ = cv.connectedComponentsWithStats(255 - outline)
    h, w = grey.shape
    holes = [int(a) for x, y, dx, dy, a in stats[1:] if x and y and x + dx < w and y + dy < h and a > 3]
    return dict(score=round(float(score), 3), regions=scores, holes=holes,
                reversed=int(reverse.sum()), pixels=len(world))
