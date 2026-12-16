"""Extract a bounded local preview from a file chosen in the native picker."""
from itertools import islice
from pathlib import Path
from zipfile import ZipFile

from defusedxml.ElementTree import fromstring
from pypdf import PdfReader


LIMIT = 50000


def office_lines(path):
    with ZipFile(path) as archive:
        if sum(item.file_size for item in archive.infolist()) > 32 * 1024 * 1024:
            raise ValueError("Expanded document exceeds 32 MB")
        if path.suffix.lower() == '.docx':
            root = fromstring(archive.read('word/document.xml'))
            for paragraph in root.iterfind('.//{*}p'):
                yield ''.join(t.text or '' for t in paragraph.iterfind('.//{*}t'))
            return
        strings = []
        if 'xl/sharedStrings.xml' in archive.namelist():
            root = fromstring(archive.read('xl/sharedStrings.xml'))
            strings = [''.join(si.itertext()) for si in root.findall('{*}si')]
        for name in archive.namelist():
            if not name.startswith('xl/worksheets/sheet') or not name.endswith('.xml'):
                continue
            yield Path(name).stem
            for row in fromstring(archive.read(name)).iterfind('.//{*}row'):
                values = []
                for cell in row.findall('{*}c'):
                    value = cell.findtext('{*}v', '')
                    if cell.get('t') == 's' and value:
                        value = strings[int(value)]
                    elif cell.get('t') == 'inlineStr':
                        value = ''.join(cell.itertext())
                    values.append(f"{cell.get('r', '')}: {value}")
                yield ' | '.join(values)


def extract(path: Path) -> str:
    if not path.is_file() or path.stat().st_size > 10 * 1024 * 1024:
        raise ValueError('Choose a file under 10 MB')
    ext = path.suffix.lower()
    if ext in ('.txt', '.csv', '.md'):
        return path.read_text(encoding='utf-8-sig')[:LIMIT].strip()
    if ext == '.pdf':
        lines = (f"[Page {number}]\n{page.extract_text()}" for number, page in enumerate(islice(PdfReader(path).pages, 30), 1))
    elif ext in ('.docx', '.xlsx'):
        lines = office_lines(path)
    else:
        raise ValueError('Unsupported format')
    result = ''
    for line in lines:
        result += line + '\n'
        if len(result) >= LIMIT:
            break
    return result[:LIMIT].strip()
