"""Take a measurement, or try a bounded sequence of edits against the best measurement."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

import cv2 as cv
import numpy as np

from profiles import references, profiles_of, observe


def geometry(vertices, faces):
    # Weld UV cuts for the edge count. Turned hems, straps and the underside of a visor
    # have real borders, so compare length and winding against the same pose of the best.
    p = vertices[:, :3].astype(float) * 1000
    weld = np.unique(np.round(p, 1), axis=0, return_inverse=True)[1].reshape(-1)
    a, b, c = p[faces].transpose(1, 0, 2)
    normal = np.cross(b - a, c - a)
    twice = np.linalg.norm(normal, axis=1)
    live = twice > .01
    smooth = vertices[faces, 3:6].mean(axis=1)
    inside = (normal * smooth).sum(axis=1) < -.5 * twice
    f = weld[faces[live]]
    i, j = f.ravel(), np.roll(f, -1, axis=1).ravel()
    key = np.minimum(i, j).astype(np.int64) * len(p) + np.maximum(i, j)
    _, first, back, count = np.unique(key, return_index=True, return_inverse=True, return_counts=True)
    winding = np.bincount(back, np.where(i < j, 1, -1))
    edges = np.stack([b - a, c - b, a - c], axis=1)
    lengths = np.linalg.norm(edges, axis=2)
    boundary = lengths[live].ravel()[first[count == 1]]
    # A spur has two long sides and very little altitude. A narrow welt has only one long axis.
    shortest = lengths.min(axis=1)
    longest = lengths.max(axis=1)
    spikes = live & (longest > 35) & (twice < 1.5 * longest) & (shortest > 2.5)
    return dict(open_mm=round(float(boundary.sum())), borders=len(boundary),
                winding=int(((count == 2) & (winding != 0)).sum()), inverted=int((inside & (twice > 5)).sum()),
                spikes=int(spikes.sum()), degenerate=int((~live).sum()))


def measure(model, path, refs, folder):
    profiles, fit = references(refs, model)
    views, health, samples = {}, {}, {}
    with tempfile.TemporaryDirectory(prefix='looks-') as tmp:
        root = Path(tmp)
        subprocess.run([*model['export'], path, root], check=True)
        scene = json.loads((root / 'mesh.json').read_text())
        subprocess.run(['bash', 'tools/turn.sh', os.getenv('BLENDER', 'blender'), '-b', '--factory-startup',
                        '-t', '2', '--python-exit-code', '1', '-P', Path(__file__).with_name('render.py'),
                        '--', path, root], check=True)
        rest = np.fromfile(root / 'rest.y', '<f4') if (root / 'rest.y').exists() else None
        for pose in scene['poses']:
            name = pose['name']
            vertices = np.fromfile(root / (name + '.v'), '<f4').reshape(-1, 7)
            faces = np.fromfile(root / (name + '.t'), '<u4').reshape(-1, 3)
            ids = np.fromfile(root / (name + '.id'), np.uint8)
            if 'full' in pose:
                faces, ids = faces[:pose['full']], ids[:pose['full']]
            health[name] = geometry(vertices, faces)
            health[name]['crossings'] = json.loads((root / (name + '.contacts')).read_text())
            parts = profiles_of(vertices, faces, ids, scene['parts'], pose['frames'], profiles, rest)
            samples[name] = [dict(region=p['region'], parts=p['parts'], edge=p['edge'], plane=p['plane'],
                                  centre=round(p['centre'], 2), at=p['along'].tolist(),
                                  target=p['target'].round(2).tolist(),
                                  delta=p['error'].round(2).tolist()) for p in parts]
            for view in pose['views']:
                key = name + '-' + view['name']
                data = np.load(root / (key + '.npy'))
                views[key] = observe(view, data, parts, model, folder / key)
                views[key]['weight'] = next(v.get('weight', 1) for v in model['views'] if v['name'] == view['name'])
    scores = {}
    for region in model['weights']:
        scores[region] = round(float(np.mean([np.mean(np.abs(p['delta'])) for row in samples.values()
                                              for p in row if p['region'] == region])), 3)
    score = np.average([v['score'] for v in views.values()], weights=[v['weight'] for v in views.values()])
    worst = sorted(scores, key=lambda k: model['weights'][k] * scores[k], reverse=True)
    return dict(score=round(float(score), 3), worst=worst, regions=scores, views=views, geometry=health,
                vertices=scene['count'], triangles=scene['triangles'], fit=fit, samples=samples)


def judge(trial, best, limits):
    reasons = []
    for cost in ['vertices', 'triangles']:
        if trial[cost] > limits[cost]:
            reasons.append(f'{cost} over budget')
    if best is None:
        return reasons
    if trial['score'] > best['score'] - limits['minimum']:
        reasons.append('below minimum improvement')
    for k, old in best['views'].items():
        v = trial['views'][k]
        if v['score'] > old['score'] + limits['view']:
            reasons.append(f"{k} worse by {v['score'] - old['score']:.2f} mm")
        # Two-sided pieces such as the bottom of a ski are allowed. Count any *extra*
        # inside-out pixels against the original area, even if the trousers get narrower.
        if v['reversed'] - old['reversed'] > old['pixels'] * .005:
            reasons.append(k + ' more back faces')
        if len(v['holes']) > len(old['holes']) + 3:
            reasons.append(k + ' new holes')
    for name, score in trial['regions'].items():
        if score > best['regions'][name] + limits['region']:
            reasons.append(name + ' regressed')
    for name, g in trial['geometry'].items():
        before = best['geometry'][name]
        for stat, allowance in [('inverted', 10), ('spikes', 2), ('winding', 0), ('open_mm', 500)]:
            if g[stat] > before[stat] * 1.05 + allowance:
                reasons.append(f'{name} {stat} increased')
        for pair, n in g['crossings'].items():
            if n > before['crossings'][pair] * 1.1:
                reasons.append(f'{name} {pair} interpenetration')
    return reasons


def read(folder):
    return json.loads((folder / 'score.json').read_text())


def accepted(history):
    # A ride, a fall or a closer look can overrule a good measurement later.
    vetoed = {r['reverts'] for r in history if 'reverts' in r}
    return [r['name'] for r in history if not r['rejected'] and r['name'] not in vetoed]


def snapshot(folder, files, restore=False):
    for file in files:
        a, b = Path(file), folder / 'saved' / file
        if a.is_absolute() or '..' in a.parts:
            raise ValueError('Snapshot paths must be relative to the checkout')
        if restore:
            a, b = b, a
            if b.is_file() and b.read_bytes() == a.read_bytes():
                continue
        b.parent.mkdir(exist_ok=True, parents=True)
        shutil.copyfile(a, b)


def fingerprint(path, model, refs):
    h = hashlib.sha256()
    book = refs / model['references']
    scripts = [Path(__file__).with_name(n) for n in ['measure.py', 'profiles.py', 'render.py']]
    scripts.extend(Path(v) for v in model['export'] if Path(v).is_file())
    for f in [path, *scripts, book, *(refs / p['file'] for p in json.loads(book.read_text())['photos'].values())]:
        h.update(f.read_bytes())
    return h.hexdigest()


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('model', type=Path)
    cli.add_argument('label')
    cli.add_argument('--out', type=Path, required=True)
    cli.add_argument('--refs', type=Path, required=True)
    cli.add_argument('--rounds', type=int, default=1)
    cli.add_argument('--regions', nargs='+', help='Only propose changes to these parts. Still judge the whole model.')
    cli.add_argument('--restore', action='store_true', help='Also restore a rejected hand edit from the best snapshot')
    cli.add_argument('--veto', metavar='REASON', help='Reject the current best after inspection and restore its predecessor')
    cli.add_argument('--try', dest='propose', nargs=argparse.REMAINDER, help='Trusted local command, last argument group')
    args = cli.parse_args()
    cv.setNumThreads(1)
    root, path = args.out, args.model
    model = json.loads(path.read_text())
    limits = model['limits']
    files = model['save'] if 'save' in model else [model['mesh']]
    if args.regions and not set(args.regions) <= model['weights'].keys():
        cli.error('Unknown region')
    if args.rounds < 1:
        cli.error('Need at least one round')
    if not args.label.replace('-', '').replace('_', '').isalnum():
        cli.error('Use a short name without spaces')
    root.mkdir(exist_ok=True, parents=True)
    log = root / 'history.jsonl'
    history = [json.loads(line) for line in log.read_text().splitlines()] if log.exists() else []
    signature = fingerprint(path, model, args.refs)
    if history and history[-1]['inputs'] != signature:
        cli.error('The model settings or photo inputs changed. Start a separate history.')
    kept = accepted(history)
    best = root / kept[-1] if kept else None
    if args.propose or args.veto is not None:
        if not best or any((best / 'saved' / f).read_bytes() != Path(f).read_bytes() for f in files):
            cli.error('This operation needs a checkout identical to the saved best.')
    if args.veto is not None:
        if not args.veto.strip() or args.propose or args.rounds != 1 or len(kept) < 2:
            cli.error('A veto needs a reason, a previous accepted model and no other operation.')
        record = dict(name=f'{len(history):03}-{args.label}', inputs=signature, reverts=kept[-1],
                      restores=kept[-2], rejected=[args.veto])
        snapshot(root / kept[-2], files, restore=True)
        with log.open('a') as stream:
            stream.write(json.dumps(record) + '\n')
        print('restored:', kept[-2], 'after', args.veto)
        return
    if args.propose is not None and not args.propose:
        cli.error('Missing builder command')
    if not args.propose and args.rounds != 1:
        cli.error('Multiple rounds require --try')
    if args.propose and read(best)['score'] <= limits.get('target', 0):
        print('target already reached:', best)
        return
    stalls = 0
    for index in range(min(args.rounds, limits['rounds'])):
        label = f'{len(history):03}-{args.label}'
        folder = Path(tempfile.mkdtemp(prefix=label + '-pending-', dir=root))
        previous = read(best) if best else None
        try:
            if args.propose:
                region = next(k for k in previous['worst'] if not args.regions or k in args.regions)
                env = dict(os.environ, LOOKS_REGION=region, LOOKS_BEST=str(best.resolve()), LOOKS_ROUND=str(index))
                subprocess.run(args.propose, env=env, check=True)
            score = measure(model, path, args.refs, folder)
            (folder / 'score.json').write_text(json.dumps(score, indent=2, allow_nan=False) + '\n')
            reasons = judge(score, previous, limits)
            if not reasons:
                snapshot(folder, files)
            entry = dict(name=label, inputs=signature, score=score['score'], worst=score['worst'][0],
                         regions=score['regions'], rejected=reasons)
            folder = folder.rename(root / label)
            with log.open('a') as stream:
                stream.write(json.dumps(entry) + '\n')
        except BaseException:
            if best and (args.propose or args.restore):
                snapshot(best, files, restore=True)
            raise
        history.append(entry)
        print(label, score['score'], score['regions'], flush=True)
        if reasons:
            print('rejected:', ', '.join(reasons))
            if best and (args.propose or args.restore):
                snapshot(best, files, restore=True)
            stalls += 1
            if stalls >= limits['patience']:
                break
        else:
            best, stalls = folder, 0
            print('kept:', best, 'next:', entry['worst'])
            if score['score'] <= limits.get('target', 0):
                break
    if not history or (not args.propose and history[-1]['rejected']):
        raise SystemExit(1)


if __name__ == '__main__':
    main()
