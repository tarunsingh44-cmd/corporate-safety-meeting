"""Build a portable Word guide from the checked-in Markdown, using only Python stdlib."""
from pathlib import Path
import re
from html import escape
from zipfile import ZipFile, ZIP_DEFLATED
from xml.etree import ElementTree

root = Path(__file__).resolve().parents[1]
source = root / 'docs' / 'WebRTC_Explained_Simply.md'
destination = source.with_suffix('.docx')
links = []

def run(text, bold=False, code=False):
    properties = ('<w:b/>' if bold else '') + ('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="19"/>' if code else '')
    return f'<w:r><w:rPr>{properties}</w:rPr><w:t xml:space="preserve">{escape(text)}</w:t></w:r>'

def inline(text):
    output = []
    for token in re.split(r'(\[[^\]]+\]\(https?://[^)]+\)|\*\*[^*]+\*\*|`[^`]+`)', text):
        match = re.fullmatch(r'\[([^\]]+)\]\((https?://[^)]+)\)', token)
        if match:
            links.append(match.group(2))
            output.append(f'<w:hyperlink r:id="link{len(links)}">{run(match.group(1))}</w:hyperlink>')
        elif token.startswith('**') and token.endswith('**'):
            output.append(run(token[2:-2], bold=True))
        elif token.startswith('`') and token.endswith('`'):
            output.append(run(token[1:-1], code=True))
        else:
            output.append(run(token))
    return ''.join(output)

def paragraph(text, style='Normal', code=False):
    properties = f'<w:pStyle w:val="{style}"/>'
    if code:
        properties += '<w:spacing w:after="0"/><w:shd w:fill="F1F5F7"/>'
    return f'<w:p><w:pPr>{properties}</w:pPr>{run(text, code=True) if code else inline(text)}</w:p>'

def table(rows):
    table_rows = []
    for index, row in enumerate(rows):
        if all(re.fullmatch(r':?-+:?', value.strip()) for value in row):
            continue
        cells = []
        for cell_index, value in enumerate(row):
            shade = '<w:shd w:fill="DCEEEA"/>' if index == 0 else ''
            width = 3200 if cell_index == 0 else 6200
            content = inline(value.strip()) if index else run(value.strip(), bold=True)
            cells.append(f'<w:tc><w:tcPr><w:tcW w:w="{width}" w:type="dxa"/>{shade}</w:tcPr><w:p><w:pPr><w:spacing w:after="80"/></w:pPr>{content}</w:p></w:tc>')
        header = '<w:tblHeader/>' if index == 0 else ''
        table_rows.append(f'<w:tr><w:trPr><w:cantSplit/>{header}</w:trPr>{"".join(cells)}</w:tr>')
    borders = ''.join(f'<w:{edge} w:val="single" w:sz="4" w:color="CFDDE2"/>' for edge in ['top','left','bottom','right','insideH','insideV'])
    return f'<w:tbl><w:tblPr><w:tblW w:w="9400" w:type="dxa"/><w:tblBorders>{borders}</w:tblBorders><w:tblCellMar><w:top w:w="85" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="85" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="3200"/><w:gridCol w:w="6200"/></w:tblGrid>{"".join(table_rows)}</w:tbl>'

lines = source.read_text(encoding='utf-8').splitlines()
body = []
index = 0
in_code = False
while index < len(lines):
    line = lines[index]
    if line.startswith('```'):
        in_code = not in_code
    elif in_code:
        body.append(paragraph(line or ' ', code=True))
    elif line.startswith('|'):
        rows = []
        while index < len(lines) and lines[index].startswith('|'):
            rows.append(lines[index].strip('|').split('|'))
            index += 1
        body.append(table(rows))
        continue
    elif line.startswith('# '):
        body.append(paragraph(line[2:], 'Title'))
    elif line.startswith('## '):
        body.append(paragraph(line[3:], 'Heading1'))
    elif line.startswith('- '):
        body.append(paragraph('• ' + line[2:]))
    elif line:
        body.append(paragraph(line))
    index += 1

document = f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>{''.join(body)}
<w:sectPr><w:footerReference w:type="default" r:id="footer"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1000" w:right="1253" w:bottom="1000" w:left="1253" w:header="500" w:footer="500"/></w:sectPr></w:body></w:document>'''
styles = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/><w:color w:val="243D4B"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="280" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="260"/></w:pPr><w:rPr><w:b/><w:sz w:val="52"/><w:color w:val="126A62"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="140"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/><w:color w:val="126A62"/></w:rPr></w:style>
</w:styles>'''
relationships = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
relationships += '<Relationship Id="styles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
relationships += '<Relationship Id="footer" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>'
for number, link in enumerate(links, 1):
    relationships += f'<Relationship Id="link{number}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="{escape(link, quote=True)}" TargetMode="External"/>'
relationships += '</Relationships>'
footer = '<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="right"/></w:pPr>' + run('Corporate Safety Meeting | WebRTC guide | ') + '<w:fldSimple w:instr="PAGE"/></w:p></w:ftr>'
files = {
    '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>',
    '_rels/.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="document" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml': document, 'word/styles.xml': styles,
    'word/_rels/document.xml.rels': relationships, 'word/footer1.xml': footer
}
with ZipFile(destination, 'w', ZIP_DEFLATED) as archive:
    for path, content in files.items():
        ElementTree.fromstring(content)
        archive.writestr(path, content.encode('utf-8'))
with ZipFile(destination) as archive:
    assert archive.testzip() is None
print(f'Generated {destination.name}: {destination.stat().st_size} bytes, {len(links)} source links.')

# A printable HTML copy provides a renderer-independent fallback and PDF source.
def html_inline(value):
    value = escape(value)
    value = re.sub(r'\[([^\]]+)\]\((https?://[^)]+)\)', r'<a href="\2">\1</a>', value)
    value = re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', value)
    return re.sub(r'`([^`]+)`', r'<code>\1</code>', value)

html_parts = []
index = 0
while index < len(lines):
    line = lines[index]
    if line.startswith('```'):
        block = []
        index += 1
        while index < len(lines) and not lines[index].startswith('```'):
            block.append(lines[index])
            index += 1
        html_parts.append('<pre><code>' + escape('\n'.join(block)) + '</code></pre>')
    elif line.startswith('|'):
        rows = []
        while index < len(lines) and lines[index].startswith('|'):
            cells = [c.strip() for c in lines[index].strip('|').split('|')]
            if not all(re.fullmatch(r':?-+:?', c) for c in cells):
                tag = 'th' if not rows else 'td'
                rows.append('<tr>' + ''.join(f'<{tag}>{html_inline(c)}</{tag}>' for c in cells) + '</tr>')
            index += 1
        html_parts.append('<table><thead>' + rows[0] + '</thead><tbody>' + ''.join(rows[1:]) + '</tbody></table>')
        continue
    elif line.startswith('# '):
        html_parts.append('<h1>' + html_inline(line[2:]) + '</h1>')
    elif line.startswith('## '):
        html_parts.append('<h2>' + html_inline(line[3:]) + '</h2>')
    elif line:
        html_parts.append('<p>' + html_inline('• ' + line[2:] if line.startswith('- ') else line) + '</p>')
    index += 1
html_document = '''<!doctype html><html lang="en"><meta charset="utf-8"><title>How the video meeting works</title><style>
@page{size:A4;margin:18mm}body{font:11pt/1.55 Calibri,Arial,sans-serif;color:#243d4b;max-width:900px;margin:30px auto;padding:0 20px}h1{font-size:30pt;color:#126a62;line-height:1.15}h2{font-size:17pt;color:#126a62;margin-top:28px;break-after:avoid}p{margin:10px 0}a{color:#087a75}table{width:100%;border-collapse:collapse;margin:18px 0;font-size:10pt}th{text-align:left;background:#dceeea}th,td{border:1px solid #cfdee2;padding:8px;vertical-align:top;overflow-wrap:anywhere}td:first-child{width:34%}tr{break-inside:avoid}code{font:9pt Consolas,monospace}pre{background:#f1f5f7;padding:14px;white-space:pre-wrap;overflow-wrap:anywhere;border-radius:5px;break-inside:avoid}thead{display:table-header-group}@media print{body{margin:0;padding:0;max-width:none}a{text-decoration:none}}
</style><body>''' + ''.join(html_parts) + '</body></html>'
source.with_suffix('.html').write_text(html_document, encoding='utf-8')
print('Generated printable HTML guide.')
