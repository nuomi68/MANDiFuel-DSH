import json
import re
from pathlib import Path
import shutil
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from display_evidence import time_coverage
from export_case import export_case
from presentation import saved_case_facts


class TimelineCoverageTests(unittest.TestCase):
    def test_complete_on_disk_but_partial_export(self):
        source = Path(__file__).parent / 'fixtures/radial-52'
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            case = root / 'case'
            shutil.copytree(source, case)
            for step in range(1, 11):
                if step != 1:
                    shutil.copytree(case/'1', case/str(step))
                # Secondary field is written only after the initial condition.
                native = (case/str(step)/'T').read_text()
                (case/str(step)/'Tcopy').write_text(re.sub(r'(\bobject\s+)T\b', r'\g<1>Tcopy', native))
            (case/'.mandifuel-execution.json').write_text(json.dumps({'status':'completed','solver_steps':37}))
            self.assertEqual(saved_case_facts(root,case)['execution']['solver_steps'],37)
            for selected, expected, missing in [('2,5,8,10', 4, 6), ('all', 10, 0)]:
                out = root/'viewer.json'
                export_case(case,out,selectors=['T','Tcopy'],time=selected,write_handoff=False)
                bundle = json.loads(out.read_text())
                facts = time_coverage(case,bundle['task']['fields'],bundle['data']['frames'])
                self.assertEqual(facts['commonSavedFrames'],10)
                self.assertEqual(facts['exportedFrames'],expected)
                self.assertEqual(facts['unexportedCount'],missing)
                self.assertFalse(facts['includesZeroOnDisk'])
            # A partial disk history is a different diagnosis from partial export.
            (case/'3/Tcopy').unlink()
            facts=time_coverage(case,bundle['task']['fields'],[{'time':float(i)} for i in (2,5,8,10)])
            self.assertEqual((facts['commonSavedFrames'],facts['exportedFrames'],facts['unexportedCount']),(9,4,5))
