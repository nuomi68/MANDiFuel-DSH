"""Link the exact WebGL 1 shader sources shipped to the browser."""
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest


class ModelShaderTests(unittest.TestCase):
    @unittest.skipUnless(shutil.which('glslangValidator'), 'requires glslangValidator')
    def test_link_glsl_es_100(self):
        module = Path(__file__).resolve().parents[1] / 'assets/model-viewer.js'
        source = module.read_text(encoding='utf-8')
        with tempfile.TemporaryDirectory() as folder:
            stages = []
            for name, suffix in [('VERTEX', 'vert'), ('FRAGMENT', 'frag')]:
                shader = re.search(r'const ' + name + r' = `(.*?)`;', source, re.S)
                self.assertIsNotNone(shader, name)
                path = Path(folder) / ('model.' + suffix)
                path.write_text('#version 100\n' + shader.group(1), encoding='utf-8')
                stages.append(str(path))
            result = subprocess.run(['glslangValidator', '-l', *stages], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
