"""Store user-supplied references separately from solver inputs and results."""
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import unicodedata
from urllib.parse import unquote

MAX_FILE = 10 * 1024**2
MAX_TASK = 64 * 1024**2
EXTENSIONS = {'.xlsx', '.xls', '.csv', '.tsv', '.docx', '.pdf', '.txt', '.md'}
PARSERS = threading.BoundedSemaphore(2)
DIRECTORY = 'user-uploads'


def workspace(manager, ident):
    with manager.lock:
        work = manager._job(ident)['workspace']
    if work.resolve() != manager.root.resolve() / ident / 'workspace':
        raise ValueError('工作区路径不可用')
    return work


def list_at(fd):
    entries = []
    for key in sorted(os.listdir(fd)):
        if len(key) != 64 or any(c not in '0123456789abcdef' for c in key):
            continue
        flags = os.O_DIRECTORY | os.O_NOFOLLOW
        folder = os.open(key, flags, dir_fd=fd)
        try:
            originals = os.open('original', flags, dir_fd=folder)
            try:
                for name in os.listdir(originals):
                    size = os.stat(name, dir_fd=originals, follow_symlinks=False).st_size
                    entries.append({'name': name, 'bytes': size, 'id': key})
            finally:
                os.close(originals)
        finally:
            os.close(folder)
    return entries


def listing(manager, ident):
    path = workspace(manager, ident) / DIRECTORY
    try:
        fd = os.open(path, os.O_DIRECTORY | os.O_NOFOLLOW)
    except FileNotFoundError:
        return []
    try:
        return list_at(fd)
    finally:
        os.close(fd)


def upload(manager, ident, name_header, length, stream):
    name = unquote(name_header, errors='strict')
    if (not name or name != name.strip() or name.startswith('.') or
            len(name.encode()) > 180 or any(c in '/\\:' or unicodedata.category(c)[0]=='C' for c in name)):
        raise ValueError('文件名无效')
    if Path(name).suffix.lower() not in EXTENSIONS:
        raise ValueError('请选择 Excel、CSV、TSV、Word (.docx)、PDF 或文本文件')
    if not 0 < length <= MAX_FILE:
        raise ValueError('文件为空或超过 10 MB')
    work = workspace(manager, ident)
    if not PARSERS.acquire(blocking=False):
        raise ValueError('其他资料正在读取，请稍后再试')
    try:
        with tempfile.TemporaryDirectory(prefix='.upload-', dir=work.parent) as tmp:
            stage = Path(tmp)/'entry'
            originals = stage/'original'
            originals.mkdir(parents=True)
            src = originals/name
            digest = hashlib.sha256(name.encode()+b'\0')
            with src.open('wb') as dst:
                remaining = length
                while remaining:
                    chunk = stream.read(min(remaining, 65536))
                    if not chunk:
                        raise ValueError('上传中断，请重试')
                    dst.write(chunk)
                    digest.update(chunk)
                    remaining -= len(chunk)
            key = digest.hexdigest()
            dest = work/DIRECTORY
            dest.mkdir(mode=0o700, exist_ok=True)
            fd = os.open(dest, os.O_DIRECTORY | os.O_NOFOLLOW)
            try:
                def check():
                    entries = list_at(fd)
                    if any(e['id']==key for e in entries):
                        return True
                    if len(entries)>=32 or sum(e['bytes'] for e in entries)+length>MAX_TASK:
                        raise ValueError('本任务资料已达上限（32 份或 64 MB）')
                    return False
                if not check():
                    result = subprocess.run([sys.executable, '-I', '-B', str(Path(__file__).with_name('upload_reader.py')),
                                             str(src), str(stage/'readable.txt')], capture_output=True, timeout=30)
                    if result.returncode:
                        raise ValueError(result.stdout.decode('utf-8', 'replace').strip()[:160] or '资料过大或格式无法读取')
                    with manager.lock:
                        if not check():
                            os.rename(stage, key, dst_dir_fd=fd)
                return {'name': name, 'bytes': length, 'id': key}
            finally:
                os.close(fd)
    except subprocess.TimeoutExpired as exc:
        raise ValueError('资料解析超时，请拆分后上传') from exc
    finally:
        PARSERS.release()
