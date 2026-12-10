import io
from pathlib import Path
import tempfile
import threading
import unittest
from urllib.parse import quote
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from task_uploads import listing, upload


class TestUploads(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.lock = threading.RLock()
        self.work = self.root / 'task-1234567890123456' / 'workspace'
        self.work.mkdir(parents=True)

    def _job(self, ident):
        self.assertEqual(ident, self.work.parent.name)
        return {'workspace': self.work}

    def put(self, name, body):
        return upload(self, self.work.parent.name, quote(name), len(body), io.BytesIO(body))

    def test_retry_and_same_name_revision(self):
        name = '温度数据.csv'
        body = '时间,温度\n1,350\n'.encode('gb18030')
        first = self.put(name, body)
        self.assertEqual(first, self.put(name, body))
        second = self.put(name, b'time,temperature\n2,400\n')
        self.assertNotEqual(first['id'], second['id'])
        path = self.work / 'user-uploads' / first['id']
        self.assertEqual((path / 'original' / name).read_bytes(), body)
        self.assertIn('时间,温度', (path / 'readable.txt').read_text())
        self.assertEqual(len(listing(self, self.work.parent.name)), 2)

    def test_unreadable_document_is_not_published(self):
        with self.assertRaises(ValueError):
            self.put('参数说明.docx', b'Not an Office file')
        self.assertEqual(listing(self, self.work.parent.name), [])
