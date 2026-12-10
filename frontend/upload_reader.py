"""Produce bounded, offline-readable text for one task attachment."""
import csv
from pathlib import Path
import resource
import sys
from zipfile import ZipFile

MAX_TEXT = 24 * 1024 * 1024
MAX_CELLS = 1500000


def check_office(path):
    with ZipFile(path) as archive:
        members = archive.infolist()
        if len(members) > 5000 or sum(m.file_size for m in members) > 100 * 1024**2:
            raise ValueError('Office 文档解压后过大，请按页或工作表拆分')


def spreadsheet(path, output):
    from openpyxl import load_workbook
    book = load_workbook(path, read_only=True, data_only=False, keep_links=False)
    values = load_workbook(path, read_only=True, data_only=True, keep_links=False)
    writer = csv.writer(output, delimiter='\t', lineterminator='\n')
    count = 0
    try:
        for sheet in book:
            output.write(f'\n[工作表] {sheet.title}\n')
            # Stream actual XML rows even if an exporter wrote an incorrect dimension.
            sheet.reset_dimensions()
            cached = values[sheet.title]
            cached.reset_dimensions()
            for row, result in zip(sheet.rows, cached.values):
                count += len(row)
                if count > MAX_CELLS:
                    raise ValueError('表格展开后过大，请按工作表拆分')
                writer.writerow([r if c.data_type != 'f' or r is not None else c.value
                                 for c, r in zip(row, result)])
    finally:
        book.close()
        values.close()


def extract(path, output):
    ext = path.suffix.lower()
    if ext in {'.docx', '.xlsx'}:
        check_office(path)
    if ext == '.xlsx':
        spreadsheet(path, output)
    elif ext == '.xls':
        import xlrd
        book = xlrd.open_workbook(str(path), on_demand=True)
        writer = csv.writer(output, delimiter='\t', lineterminator='\n')
        count = 0
        for sheet in book.sheets():
            count += sheet.nrows * sheet.ncols
            if count > MAX_CELLS:
                raise ValueError('表格展开后过大，请按工作表拆分')
            output.write(f'\n[工作表] {sheet.name}\n')
            for i in range(sheet.nrows):
                writer.writerow([xlrd.xldate_as_datetime(c.value, book.datemode)
                                 if c.ctype == xlrd.XL_CELL_DATE else c.value
                                 for c in sheet.row(i)])
        book.release_resources()
    elif ext == '.docx':
        from defusedxml.ElementTree import fromstring
        ns = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
        with ZipFile(path) as archive:
            body = fromstring(archive.read('word/document.xml')).find(ns + 'body')
        if body is None:
            raise ValueError('Word 文档缺少正文')
        for event in body:
            if event.tag == ns + 'tbl':
                for row in event.findall(ns + 'tr'):
                    output.write('\t'.join(' '.join(t.text or '' for t in cell.iter(ns+'t'))
                                           for cell in row.findall(ns+'tc')) + '\n')
            else:
                for paragraph in event.iter(ns + 'p'):
                    output.write(''.join(t.text or '' for t in paragraph.iter(ns+'t')) + '\n')
    elif ext == '.pdf':
        from pypdf import PdfReader
        doc = PdfReader(path)
        if doc.is_encrypted:
            raise ValueError('请上传解除密码保护的 PDF')
        has_text = False
        for i, page in enumerate(doc.pages, 1):
            text = page.extract_text() or ''
            if text.strip():
                has_text = True
                output.write(f'\n[第 {i} 页]\n{text}\n')
        if not has_text:
            raise ValueError('PDF 未提取到文字，请先做 OCR 或上传表格')
    else:
        raw = path.read_bytes()
        encodings = ['utf-16'] if raw.startswith((b'\xff\xfe', b'\xfe\xff')) else ['utf-8-sig', 'gb18030']
        for encoding in encodings:
            try:
                text = raw.decode(encoding)
                break
            except UnicodeError:
                continue
        else:
            raise ValueError('请将文本另存为 UTF-8 再上传')
        if '\0' in text or not text.strip():
            raise ValueError('文件为空或不是可读文本')
        output.write(text)


if __name__ == '__main__':
    resource.setrlimit(resource.RLIMIT_CPU, (20, 22))
    resource.setrlimit(resource.RLIMIT_AS, (512 * 1024**2,) * 2)
    resource.setrlimit(resource.RLIMIT_FSIZE, (MAX_TEXT,) * 2)
    libs = Path.home() / '.local/share/mandifuel-upload-libs'
    if libs.is_dir():
        sys.path.insert(0, str(libs))
    try:
        with Path(sys.argv[2]).open('w', encoding='utf-8', newline='') as stream:
            extract(Path(sys.argv[1]), stream)
            if not stream.tell():
                raise ValueError('文件没有可读取的正文')
    except Exception as exc:
        print(str(exc) if isinstance(exc, ValueError) and str(exc).startswith(
            ('表格展开', '文件为空', '请将', '请上传', 'Office 文档', 'PDF 未', '文件没有', 'Word 文档')) else
            '无法读取文件，请检查格式、大小或密码保护')
        sys.exit(1)
