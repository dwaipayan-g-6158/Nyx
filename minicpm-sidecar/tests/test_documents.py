from zipfile import ZipFile
import pytest
from gateway.documents import extract, LIMIT


def test_plain_text_limit_and_extensions(tmp_path):
    path = tmp_path / 'notes.md'
    path.write_text('a' * (LIMIT + 1))
    assert len(extract(path)) == LIMIT
    with pytest.raises(ValueError):
        extract(path.rename(tmp_path / 'notes.exe'))


def test_word_and_excel(tmp_path):
    doc = tmp_path / 'test.docx'
    with ZipFile(doc, 'w') as z:
        z.writestr('word/document.xml', '<doc xmlns="word"><p><r><t>Hello </t><t>Nyx</t></r></p></doc>')
    assert extract(doc) == 'Hello Nyx'
    book = tmp_path / 'test.xlsx'
    with ZipFile(book, 'w') as z:
        z.writestr('xl/sharedStrings.xml', '<sst><si><t>Sales</t></si></sst>')
        z.writestr('xl/worksheets/sheet1.xml', '<worksheet><row><c r="A1" t="s"><v>0</v></c><c r="B1"><v>123</v></c></row></worksheet>')
    assert 'A1: Sales | B1: 123' in extract(book)
