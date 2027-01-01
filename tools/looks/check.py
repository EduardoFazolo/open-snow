"""Run with python3 tools/looks/check.py. Tiny invented shapes, no photos or graphics chip needed."""
import copy
import json
import tempfile
import unittest
from pathlib import Path

import cv2 as cv
import numpy as np

from measure import accepted, geometry, judge, snapshot
from profiles import profiles_of, references, section, unproject


class Checks(unittest.TestCase):
    def test_fit(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            # A 50 mm wide part photographed at two pixels a mm, with the camera rolled.
            image = np.full((240, 240), 255, dtype=np.uint8)
            image[40:201, 70:171] = 0
            image = cv.warpAffine(image, cv.getRotationMatrix2D((120, 120), 90, 1), (240, 240), borderValue=255)
            cv.imwrite(str(root / 'one.png'), image)
            photo = dict(file='one.png', landmarks=[[0, 0, 120, 120], [0, 40, 40, 120], [25, 0, 120, 70]])
            profile = dict(region='door', edge='width', range=[-65, 66], stations=[-30, 30, 10],
                           plane='xy', photos=['one'])
            (root / 'book.json').write_text(json.dumps(dict(photos=dict(one=photo), profiles=[profile])))
            profiles, fit = references(root, dict(references='book.json', weights=dict(door=1)))
            np.testing.assert_equal(profiles[0]['target'], 25)
            self.assertEqual(fit['one'], 0)

    def test_both_edges_of_an_open_panel(self):
        faces = np.array([[[0, 0, 0], [10, 0, 0], [10, 10, 0]]], float)
        spec = dict(axes=[1, 0], edge='width', along=[2, 4, 6])
        for side in [faces, faces[:, ::-1]]:
            np.testing.assert_equal(section(side, spec), [4, 3, 2])

    def test_bilateral_crown_is_measured_from_its_own_midline(self):
        # Same 50 mm high profile, centred 25 mm away from the joint.
        vertices = np.array([[-.125, 0, 0], [.075, 0, 0], [-.025, .05, 0]])
        p = dict(parts=['crown'], frame='hat', axes=[0, 1], edge='top', bilateral=True,
                 centre='span', along=np.array([0., 50., 90.]), target=np.array([50., 25., 5.]))
        profile, = profiles_of(vertices, np.array([[0, 1, 2]]), np.array([1]), ['background', 'crown'],
                               dict(hat=np.eye(4).ravel()), [p])
        self.assertAlmostEqual(profile['centre'], -25)
        np.testing.assert_allclose(profile['error'], 0, atol=1e-6)

    def test_linear_depth(self):
        view = dict(eye=[1, 2, 3], aim=[1, 2, 2], up=[0, 1, 0], fov=90)
        _, p = unproject(view, np.array([[0, 0, 0], [0, 3, 3], [0, 0, 0]]))
        np.testing.assert_allclose(p, [[1, 2, 0], [3, 2, 0]])

    def test_borders_and_winding(self):
        v = np.array([[x, y, 0, 0, 0, 1, 1] for x, y in [(0, 0), (1, 0), (1, 1), (0, 1)]])
        t = np.array([[0, 1, 2], [2, 3, 0]])
        g = geometry(v, t)
        self.assertEqual((g['open_mm'], g['inverted'], g['winding']), (4000, 0, 0))
        t[1] = t[1, ::-1]
        g = geometry(v, t)
        self.assertEqual((g['inverted'], g['winding']), (1, 1))

    def test_regression(self):
        limits = dict(vertices=12, triangles=10, minimum=.1, region=3, view=1)
        view = dict(score=10, pixels=100, reversed=0, holes=[])
        best = dict(score=10, vertices=10, triangles=9, regions=dict(rim=10),
                    views=dict(front=view, side=copy.copy(view)), geometry={})
        trial = copy.deepcopy(best)
        trial['score'] = 6
        trial['views']['front']['score'] = 1
        self.assertEqual(judge(trial, best, limits), [])
        trial['views']['side']['score'] = 12
        self.assertTrue(any('side' in r for r in judge(trial, best, limits)))
        trial['vertices'] = 13
        self.assertIn('vertices over budget', judge(trial, best, limits))

    def test_saves_only_the_named_files(self):
        import contextlib
        with tempfile.TemporaryDirectory() as tmp, contextlib.chdir(tmp):
            Path('part').write_text('best')
            snapshot(Path('round'), ['part'])
            Path('part').write_text('worse')
            Path('other').write_text('unrelated')
            snapshot(Path('round'), ['part'], restore=True)
            self.assertEqual(Path('part').read_text(), 'best')
            self.assertEqual(Path('other').read_text(), 'unrelated')

    def test_bad_ride_overrules_a_good_score(self):
        log = [dict(name='a', rejected=[]), dict(name='b', rejected=['side']),
               dict(name='c', rejected=[]), dict(name='d', rejected=['fall'], reverts='c')]
        self.assertEqual(accepted(log), ['a'])
        log.append(dict(name='e', rejected=[]))
        self.assertEqual(accepted(log), ['a', 'e'])


if __name__ == '__main__':
    unittest.main()
