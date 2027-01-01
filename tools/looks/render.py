"""Blender CPU renderer. One first-hit query gives all three passes, with no lights, textures or denoising."""
import json
import sys
from pathlib import Path

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

config, out = map(Path, sys.argv[sys.argv.index('--') + 1:])
model = json.loads(config.read_text())
scene = json.loads((out / 'mesh.json').read_text())
width, height = model['size']


def unit(x):
    return x / np.maximum(1.e-12, np.linalg.norm(x, axis=-1, keepdims=True))


def render(view, tree, points, triangles, ids, path):
    eye = np.array(view['eye'])
    look = unit(view['aim'] - eye)
    right = unit(np.cross(look, view['up']))
    up = np.cross(right, look)
    focal = height / (2 * np.tan(np.deg2rad(view['fov']) * .5))
    y, x = np.mgrid[:height, :width]
    rays = (look + (x[..., None] + .5 - width * .5) * right / focal
            - (y[..., None] + .5 - height * .5) * up / focal)
    # Trace only the rectangle that can see a triangle. Never trim a face crossing the eye plane.
    p = points[np.unique(triangles.ravel()), :3] - eye
    z = p @ look
    pixels = np.arange(width * height)
    if z.min() > 0:
        xx = width * .5 + (p @ right) * focal / z
        yy = height * .5 - (p @ up) * focal / z
        pixels = np.flatnonzero((x >= xx.min() - 1) & (x <= xx.max()) & (y >= yy.min() - 1) & (y <= yy.max()))
    origin = Vector(eye)
    cast = tree.ray_cast
    dirs = rays.reshape(-1, 3)[pixels]
    hit = np.fromiter((i if i is not None else -1 for i in
                       (cast(origin, Vector(r))[2] for r in dirs.tolist())), np.int32, len(dirs))
    valid = hit >= 0
    pixels, dirs, hit = pixels[valid], dirs[valid], hit[valid]
    a, b, c = points[triangles[hit]].transpose(1, 0, 2)
    # Reconstruct linear camera depth and smooth vertex light in the actual hit triangle.
    ab, ac = b[:, :3] - a[:, :3], c[:, :3] - a[:, :3]
    ao = eye - a[:, :3]
    dot = lambda v, w: (v * w).sum(axis=1)
    q, r = np.cross(dirs, ac), np.cross(ao, ab)
    det = dot(ab, q)
    if not (np.abs(det) > 0).all():
        raise ValueError('Degenerate first hit in ' + str(path))
    u, v, t = dot(ao, q) / det, dot(dirs, r) / det, dot(ac, r) / det
    normal = a[:, 3:] + (b[:, 3:] - a[:, 3:]) * u[:, None] + (c[:, 3:] - a[:, 3:]) * v[:, None]
    n = unit(normal[:, :3])
    light = unit(up * .8 - right * .48 - look * .42)
    intensity = (90 + 117 * np.maximum(0, n @ light) + 27 * (n @ up)) * (.32 + .68 * normal[:, 3])
    image = np.zeros((height * width, 4), np.float32)
    image[pixels] = np.stack([t, intensity, ids[hit], det < 0], axis=1)
    np.save(path, image.reshape(height, width, 4))


for pose in scene['poses']:
    name = pose['name']
    points = np.fromfile(out / (name + '.v'), '<f4').reshape(-1, 7)
    indices = np.fromfile(out / (name + '.t'), '<u4').reshape(-1, 3)
    ids = np.fromfile(out / (name + '.id'), np.uint8)
    assert np.isfinite(points).all() and indices.max() < len(points) and len(indices) == len(ids)
    xyz = points[:, :3].tolist()
    def tree(triangles):
        return BVHTree.FromPolygons(xyz, triangles.tolist(), all_triangles=True)

    full = pose.get('full', len(indices))
    trees, faces, contacts = {}, {}, {}
    for pair in model.get('collisions', []):
        for part in pair:
            if part not in trees:
                faces[part] = indices[:full][ids[:full] == scene['parts'].index(part)]
                trees[part] = tree(faces[part])
        # A material cut can duplicate the common edge of two panels,
        # for instance around a lens. Ignore only those touching faces.
        a, b = pair
        contacts['/'.join(pair)] = sum(
            not any(xyz[u] == xyz[v] for u in faces[a][i] for v in faces[b][j])
            for i, j in trees[a].overlap(trees[b]))
    (out / (name + '.contacts')).write_text(json.dumps(contacts))
    interval = None
    for view in pose['views']:
        visible = slice(view.get('first', 0), view.get('end', full))
        if visible != interval:
            interval = visible
            bvh = tree(indices[visible])
        render(view, bvh, points, indices[visible], ids[visible], out / (name + '-' + view['name']))
    print('rendered', name, contacts, flush=True)
