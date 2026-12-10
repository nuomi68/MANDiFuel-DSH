"""Publish a named result from a workbench task and print its download link."""
import argparse
import filecmp
import os
from pathlib import Path
import re
import shutil
import tempfile
from urllib.parse import quote


FOLDER = Path('delivery/downloads')
LIMIT = 64 * 1024 * 1024
EXTENSIONS = {'.csv', '.tsv', '.json', '.txt', '.md', '.pdf', '.png', '.jpg', '.jpeg', '.webp', '.zip', '.xlsx'}


def valid_name(name):
    return (0 < len(name.encode()) <= 220 and not name.startswith('.') and
            not any(ord(c) < 32 or c in '/\\<>[]' for c in name) and
            Path(name).suffix.lower() in EXTENSIONS)


def published_file(work, relative):
    path = work / relative
    if (Path(relative).parent != FOLDER or not valid_name(path.name) or
            path.resolve() != path or not path.is_file() or path.stat().st_size > LIMIT):
        raise ValueError('该结果文件未发布或已移除')
    return path


def published_names(work):
    folder = work / FOLDER
    if folder.resolve() != folder or not folder.is_dir():
        return []
    names = []
    for p in folder.iterdir():
        try:
            published_file(work, str(FOLDER / p.name))
        except (OSError, ValueError, RuntimeError):
            continue
        names.append(p.name)
    return sorted(names)


def publish(work, source, name):
    source = source.resolve()
    if not source.is_relative_to(work) or not source.is_file() or source.stat().st_size > LIMIT:
        raise ValueError('只能发布本任务内不超过 64 MiB 的结果文件')
    if not valid_name(name) or source.suffix.lower() != Path(name).suffix.lower():
        raise ValueError('请使用与原文件格式相同的下载文件名')
    dest = work / FOLDER / name
    if dest.parent.resolve() != dest.parent:
        raise ValueError('下载目录不可使用符号链接')
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=dest.parent, prefix='.publish-', delete=False) as out:
        temp = Path(out.name)
    try:
        shutil.copyfile(source, temp)
        if temp.stat().st_size > LIMIT:
            raise ValueError('文件超过下载大小限制')
        try:
            os.link(temp, dest)
        except FileExistsError:
            if dest.is_symlink() or not dest.is_file() or not filecmp.cmp(temp, dest, shallow=False):
                raise ValueError('同名下载已存在，请给新版本选择不同名称') from None
    finally:
        temp.unlink(missing_ok=True)
    relative = str(dest.relative_to(work))
    return f'/workbench/api/tasks/{work.parent.name}/file?path={quote(relative, safe="")}'


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--name', help='给用户显示的文件名，包含扩展名')
    args = parser.parse_args()
    cwd = Path.cwd().resolve()
    work = next((p for p in (cwd, *cwd.parents) if p.name == 'workspace'
                 and re.fullmatch(r'task-[0-9a-f]{16}', p.parent.name)), None)
    if work is None:
        parser.error('请在当前网页任务的工作区运行')
    name = args.name or args.source.name
    try:
        url = publish(work, args.source, name)
    except (OSError, ValueError) as error:
        parser.exit(1, str(error) + '\n')
    print(f'[{name}]({url})')
