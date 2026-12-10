import math
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from display_evidence import display_evidence
from test_axisymmetric import wedge


class EvidenceTests(unittest.TestCase):
    def test_legacy_mesh_has_measured_face_angles_without_a_shape_label(self):
        points, faces, _, _, _ = wedge()
        indices = [i for face in faces for i in (face[0], face[1], face[2])]
        mesh = {'points': points, 'triangles': indices}
        facts = display_evidence({'task': {}, 'data': {'mesh': mesh}})
        angles = facts['surfaceOrientations']['acutePlaneAngles']
        self.assertAlmostEqual(angles[0]['degrees'], math.degrees(.04), places=4)
        self.assertEqual(angles[0]['anglePreservingPlane'], 'xy')
        self.assertEqual(set(facts['projectedVertices']['planes']), {'xy', 'xz', 'yz'})
        self.assertNotIn('boundaryGeometry', facts)

    def test_profile_and_fields_use_the_requested_saved_frame(self):
        data = {'r': [.2, .4], 'frames': [
            {'time': 0, 'fields': {'T': [300, 300]}},
            {'time': 8, 'fields': {'T': [305, 315]}}]}
        bundle = {'task': {'profileAxis': 'radius'}, 'data': data}
        facts = display_evidence(bundle, 0)
        self.assertNotIn('projectedVertices', facts)
        self.assertEqual(facts['fields']['T']['distinctLevels'], [{'value': 300, 'cells': 2}])
        self.assertEqual(display_evidence(bundle)['fields']['T']['range'], [305, 315])
