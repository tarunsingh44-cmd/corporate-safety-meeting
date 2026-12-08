"""Render the illustrated project manual with Python's standard library.

The Node exporter supplies Chrome-rendered PNG versions of the SVG diagrams for
Word. Screenshots are captured separately; this builder never contacts the API.
"""
from pathlib import Path
from html import escape
from zipfile import ZipFile, ZIP_DEFLATED
from xml.etree import ElementTree
import base64
import re
import struct
import sys

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'docs/Project_Help_Manual.md'
ASSETS = SOURCE.parent / 'manual-assets'
SECTIONS = re.split(r'\n---\s*\n', SOURCE.read_text(encoding='utf-8').strip())
TITLES = [re.search(r'^##? (.+)', section, re.M).group(1) for section in SECTIONS]
NS = 'http://schemas.openxmlformats.org/'


def svg_start(width, height, title):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}" role="img" aria-label="{escape(title)}">
<title>{escape(title)}</title><defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#437d87"/></marker></defs>
<rect width="100%" height="100%" rx="18" fill="#f3f8fa"/>
<g font-family="Segoe UI,Arial,sans-serif" fill="#173342">'''


def label(x, y, lines, size=23, color='#173342', weight=400, anchor='middle'):
    if isinstance(lines, str):
        lines = [lines]
    return ''.join(f'<text x="{x}" y="{y + i * (size + 8)}" font-size="{size}" fill="{color}" font-weight="{weight}" text-anchor="{anchor}">{escape(line)}</text>' for i, line in enumerate(lines))


def box(x, y, w, h, title, subtitle='', dark=False, dashed=False):
    fill, foreground = ('#116c69', '#ffffff') if dark else ('#ffffff', '#173342')
    dash = 'stroke-dasharray="9 7"' if dashed else ''
    result = f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="{fill}" stroke="#9bbfc6" stroke-width="2" {dash}/>'
    result += label(x+w/2, y+(38 if subtitle else h/2+8), title, 24, foreground, 650)
    if subtitle:
        result += label(x+w/2, y+69, subtitle, 19, '#e4f5f0' if dark else '#49616d')
    return result


def arrow(x1, y1, x2, y2, dashed=False):
    dash = 'stroke-dasharray="9 7"' if dashed else ''
    return f'<path d="M{x1} {y1} L{x2} {y2}" fill="none" stroke="#437d87" stroke-width="3" marker-end="url(#arrow)" {dash}/>'


def diagrams():
    ASSETS.mkdir(parents=True, exist_ok=True)
    s = svg_start(1100, 680, 'The complete meeting workflow')
    steps = [
        (35, 35, '1  Account access', 'Administrator'),
        (395, 35, '2  Create series', 'Organizer / administrator'),
        (755, 35, '3  Save schedule', 'Add a rule if repeating'),
        (755, 220, '4  Generate dates', 'Actual occurrences now exist'),
        (395, 220, '5  People + agenda', 'Assign roles; publish invitations'),
        (35, 220, '6  Start meeting', 'Scheduled becomes Active'),
        (35, 405, '7  Join + connect', 'Attendance first; media by choice'),
        (395, 405, '8  End + review', 'Attendance; approve minutes'),
    ]
    for x, y, title, subtitle in steps:
        s += box(x, y, 310, 100, title, subtitle, dark=True)
    for coords in [(345,85,387,85),(705,85,747,85),(910,135,910,212),(755,270,713,270),(395,270,353,270),(190,320,190,397),(345,455,387,455)]:
        s += arrow(*coords)
    s += box(755, 405, 310, 100, '9  Follow up', 'Action owners / dates / progress', dark=True)
    s += arrow(705, 455, 747, 455)
    s += label(550, 578, 'Saving a plan does not generate, start or send invitations.', 25, weight=650)
    s += label(550, 621, 'Each occurrence has its own people, status and attendance.', 23)
    (ASSETS/'workflow.svg').write_text(s+'</g></svg>', encoding='utf-8')

    s = svg_start(1100, 580, 'From a reusable plan to individual meetings')
    s += box(340, 25, 420, 95, 'SERIES', 'Weekly safety briefing', dark=True)
    s += box(100, 170, 405, 95, 'SCHEDULE', '6 Nov, 09:30, Asia/Kolkata')
    s += box(595, 170, 405, 95, 'RECURRENCE RULE', 'Every Friday, three dates')
    s += arrow(450,120,305,162)+arrow(650,120,795,162)
    s += arrow(305,265,470,327)+arrow(795,265,630,327)
    s += box(350, 335, 400, 72, 'GENERATE OCCURRENCES', dark=True)
    for x, title, subtitle in [(25,'6 NOVEMBER','SAFE-000001'),(395,'13 NOVEMBER','SAFE-000002'),(765,'20 NOVEMBER','SAFE-000003')]:
        s += box(x, 460, 310, 90, title, subtitle)
    s += arrow(450,407,180,452)+arrow(550,407,550,452)+arrow(650,407,920,452)
    (ASSETS/'concepts.svg').write_text(s+'</g></svg>', encoding='utf-8')

    s = svg_start(1100, 510, 'Allowed meeting status changes')
    s += box(40,65,280,100,'SCHEDULED','Ready to start',dark=True)
    s += box(410,65,280,100,'ACTIVE','Room is open',dark=True)
    s += box(780,65,280,100,'COMPLETED','Final state',dark=True)
    s += arrow(320,115,402,115)+arrow(690,115,772,115)
    s += label(365,88,'Start',21)+label(735,88,'End',21)
    s += box(40,300,280,100,'DRAFT','If present in existing data')
    s += box(410,300,280,100,'CANCELLED','Final state')
    s += arrow(240,165,490,292)+arrow(320,350,402,350)
    s += label(390,227,'Cancel',22)
    s += label(805,315,['Reschedule is allowed','only before starting:','Scheduled or Draft.'],23,anchor='start')
    s += label(550,460,'Active meetings must be ended. Completed and Cancelled cannot restart.',24,weight=650)
    (ASSETS/'lifecycle.svg').write_text(s+'</g></svg>', encoding='utf-8')

    s = svg_start(1100, 700, 'How the application, API, database and media connect')
    s += label(550,40,'PLANNING, AUTHORIZATION AND SAVED RECORDS',23,weight=650)
    s += box(25,70,310,105,'ANGULAR IN BROWSER','Forms, buttons, meeting room')
    s += box(395,70,310,105,'ASP.NET API','Identity, rules and SignalR',dark=True)
    s += box(765,70,310,105,'POSTGRESQL','Persistent records')
    s += arrow(335,108,387,108)+arrow(395,144,343,144)+arrow(705,108,757,108)+arrow(765,144,713,144)
    s += label(550,229,'SignalR coordinates the room and exchanges WebRTC setup messages.',23)
    s += label(550,315,'AUDIO AND VIDEO USE A SEPARATE PATH',23,weight=650)
    s += box(25,365,300,100,'BROWSER A','Camera / microphone')
    s += box(775,365,300,100,'BROWSER B','Camera / microphone')
    s += arrow(325,402,767,402)+arrow(775,441,333,441)
    s += label(550,381,'Direct WebRTC if reachable',22)
    s += box(365,550,370,95,'TURN RELAY','When a direct route fails')
    s += arrow(175,465,385,542,True)+arrow(735,588,925,473,True)
    s += label(160,590,'Optional route',21)
    (ASSETS/'architecture.svg').write_text(s+'</g></svg>', encoding='utf-8')


def blocks(section):
    lines = section.splitlines()
    result, i = [], 0
    while i < len(lines):
        line = lines[i]
        if not line.strip():
            i += 1
            continue
        if line.startswith('```'):
            code = []
            i += 1
            while i < len(lines) and not lines[i].startswith('```'):
                code.append(lines[i]); i += 1
            result.append(('code', '\n'.join(code)))
        elif line.startswith('|'):
            rows = []
            while i < len(lines) and lines[i].startswith('|'):
                cells = [v.strip() for v in lines[i].strip('|').split('|')]
                if not all(re.fullmatch(r':?-+:?', v) for v in cells):
                    rows.append(cells)
                i += 1
            result.append(('table', rows))
            continue
        elif match := re.fullmatch(r'!\[(.*?)\]\((.*?)\)', line):
            result.append(('image', match.groups()))
        elif match := re.match(r'^(#{1,3}) (.*)', line):
            result.append(('h'+str(len(match[1])), match[2]))
        elif line == '[[CONTENTS]]':
            result.append(('contents', None))
        elif re.match(r'^(- |\d+\. )', line):
            result.append(('list', line))
        elif line.startswith('> '):
            result.append(('quote', line[2:]))
        else:
            result.append(('p', line))
        i += 1
    return result


def inline_html(value):
    value = escape(value)
    value = re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', value)
    value = re.sub(r'`([^`]+)`', r'<code>\1</code>', value)
    value = re.sub(r'\[([^\]]+)\]\(([^)]+)\)', r'<a href="\2">\1</a>', value)
    return value


def html_block(kind, data):
    if kind == 'table':
        return '<table><thead>' + '<tr>'+''.join('<th scope="col">'+inline_html(v)+'</th>' for v in data[0])+'</tr></thead><tbody>'+''.join('<tr>'+''.join('<td>'+inline_html(v)+'</td>' for v in row)+'</tr>' for row in data[1:])+'</tbody></table>'
    if kind == 'image':
        caption, name = data
        path = SOURCE.parent/name
        mime = 'image/svg+xml' if path.suffix == '.svg' else 'image/png'
        uri = f'data:{mime};base64,'+base64.b64encode(path.read_bytes()).decode('ascii')
        cls = 'diagram' if path.suffix == '.svg' else 'screenshot'
        return f'<figure class="{cls}"><button class="enlarge" type="button" aria-label="Enlarge illustration: {escape(caption,quote=True)}"><img src="{uri}" alt="{escape(caption,quote=True)}" data-file="{escape(name)}"/></button><figcaption>{escape(caption)}</figcaption></figure>'
    if kind == 'contents':
        return f'<div class="contents" style="--contents-rows:{(len(TITLES)-1)//2}">'+''.join(f'<a href="#page-{i+1}"><span>{escape(title)}</span><b>{i+1}</b></a>' for i,title in enumerate(TITLES) if i>1)+'</div>'
    if kind == 'code':
        return '<pre><code>'+escape(data)+'</code></pre>'
    if kind == 'list':
        marker, content = re.split(r' ', data, maxsplit=1)
        return f'<div class="list-item"><span class="marker">{escape(marker.replace("-", "•"))}</span><span>{inline_html(content)}</span></div>'
    if kind == 'quote':
        return '<aside class="callout">'+inline_html(data)+'</aside>'
    return f'<{kind}>{inline_html(data)}</{kind}>'


CSS = '''
:root{color-scheme:light;--ink:#173342;--teal:#116c69;--muted:#516674;--line:#d1e0e5}
*{box-sizing:border-box}body{margin:0;background:#e7eef2;color:var(--ink);font-family:"Segoe UI",Arial,sans-serif;font-size:10.5pt;line-height:1.42}
a{color:#096b76;text-decoration:none}a:hover{text-decoration:underline}button,input{font:inherit}
.sidebar{position:fixed;inset:0 auto 0 0;width:280px;padding:24px 18px;overflow:auto;background:#102e3d;color:#e3eff4;z-index:2}
.brand{font-size:24px;font-weight:750;color:white;margin:0 0 5px}.edition{font-size:12px;color:#adc9d5;margin-bottom:18px}
.sidebar input{width:100%;border:1px solid #63828e;border-radius:7px;padding:10px;background:#fff;color:#173342;margin:10px 0}
.sidebar nav a{display:block;color:#e3eff4;padding:8px 7px;border-radius:6px;font-size:13px}.sidebar nav a:hover{background:#285264;text-decoration:none}
.sidebar nav a[hidden]{display:none}.sidebar .print{background:#c0f0df;color:#124a46;border:0;border-radius:6px;padding:10px 13px;width:100%;font-weight:600}
main{margin-left:280px;padding:30px 16px}.page{position:relative;width:210mm;height:297mm;margin:0 auto 28px;padding:16mm 17mm 18mm;background:white;box-shadow:0 6px 30px #17334218;scroll-margin-top:18px;break-after:page}
.page:last-child{break-after:auto}.page-content{position:relative}.eyebrow{text-transform:uppercase;letter-spacing:1.7px;font-weight:700;font-size:8pt;color:var(--teal);border-bottom:1px solid var(--line);padding-bottom:7px;margin-bottom:18px}
h1{font-size:42pt;line-height:1.06;letter-spacing:-1.8px;color:#103b4a;margin:18px 0 18px}h2{font-size:23pt;font-weight:700;line-height:1.15;letter-spacing:-.5px;margin:0 0 16px;color:#104d56}h3{font-size:12pt;color:var(--teal);margin:15px 0 7px}
p{margin:0 0 10px}strong{font-weight:650}.list-item{display:flex;gap:8px;margin:0 0 7px}.marker{min-width:17px;font-weight:650;color:var(--teal)}
table{width:100%;border-collapse:collapse;font-size:9.5pt;line-height:1.36;margin:12px 0 15px;table-layout:auto}th{text-align:left;background:#dfeeed;color:#124c50;font-weight:650}th,td{padding:7px 9px;border:1px solid var(--line);vertical-align:top}td:first-child{font-weight:550}tr:nth-child(even) td{background:#f7fafb}td code{overflow-wrap:anywhere}
figure{margin:12px 0 15px}figure button{display:block;padding:0;border:0;background:transparent;width:100%;cursor:zoom-in}figure img{display:block;width:100%;max-height:350px;object-fit:contain;object-position:center;border:1px solid #d1e0e5;border-radius:7px;background:#f5f8fb}figure.diagram img{border:0;max-height:375px}figcaption{color:var(--muted);font-size:8.4pt;line-height:1.3;margin:6px 2px 0}
.page.double-image figure img{max-height:250px}.page[data-page="8"] figure img{max-height:480px}.page[data-page="10"] figure img{max-height:240px}
.page[data-page="15"] figure img{max-height:440px}.page[data-page="18"] figure img{max-height:480px}.page[data-page="22"] figure img{max-height:590px}.page[data-page="26"] figure img{max-height:460px}.page[data-page="27"] figure img{max-height:450px}
.page.cover{background:linear-gradient(158deg,#fff 5%,#f2f8fa 80%,#d9eee9);border-top:6px solid #1d8981}.cover h2{font-size:23pt;max-width:550px}.cover figure{margin:24px 0}.cover figure img{max-height:390px}.cover p{margin-bottom:16px}.cover .eyebrow{margin-top:8px}
code{font-family:Consolas,"Courier New",monospace;font-size:.9em;background:#edf3f5;padding:1px 3px;border-radius:3px}pre{background:#edf3f5;border-left:3px solid #579a9e;padding:10px 12px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:9pt;margin:10px 0 14px}pre code{padding:0;background:transparent}
.callout{border-left:4px solid #13847c;background:#eaf6f2;padding:11px 13px;margin:13px 0;font-size:10pt}
.footer{position:absolute;left:17mm;right:17mm;bottom:9mm;display:flex;justify-content:space-between;border-top:1px solid var(--line);padding-top:8px;color:var(--muted);font-size:8pt;letter-spacing:.3px}
.contents{display:grid;grid-auto-flow:column;grid-template-rows:repeat(var(--contents-rows,17),auto);grid-template-columns:1fr 1fr;gap:0 20px;margin:18px 0}.contents a{display:flex;gap:8px;justify-content:space-between;padding:1.5px 0;border-bottom:1px solid #e4ecef;font-size:9.4pt;line-height:1.3;break-inside:avoid}.contents a b{color:#718791;font-size:9pt;flex-shrink:0}
.compact table{font-size:9pt}.compact th,.compact td{padding:6px 8px}.compact p{margin-bottom:8px}.compact .list-item{margin-bottom:6px}
dialog{border:0;border-radius:10px;max-width:96vw;max-height:96vh;padding:18px;box-shadow:0 20px 60px #0006}dialog::backdrop{background:#122e3bdd}dialog img{display:block;max-width:calc(96vw - 36px);max-height:82vh;object-fit:contain}dialog button{float:right;border:0;background:#103e50;color:white;border-radius:5px;padding:8px 14px;margin-bottom:10px;cursor:pointer}dialog p{clear:both;margin:10px 0 0;max-width:900px}
@media(max-width:1100px){.sidebar{position:static;width:100%;max-height:300px}.sidebar nav{columns:2}.sidebar .print,.sidebar input{max-width:400px;display:block}main{margin:0;padding:15px}.page{max-width:100%;height:auto;min-height:297mm}}
@media(max-width:600px){body{font-size:11pt}main{padding:8px}.page{padding:24px 18px 65px;min-height:0}.footer{left:18px;right:18px;bottom:18px}h2{font-size:22pt}.contents{display:block}table{font-size:9pt}th,td{padding:6px}.sidebar nav{columns:1}.page.double-image figure img,figure img{max-height:none}}
@page{size:A4;margin:0}
@media print{body{background:#fff;font-size:10.5pt;-webkit-print-color-adjust:exact;print-color-adjust:exact}.sidebar,dialog{display:none!important}main{margin:0;padding:0}.page{box-shadow:none;margin:0;width:210mm;max-width:none;height:297mm;min-height:0;padding:16mm 17mm 18mm;overflow:visible}.footer{left:17mm;right:17mm;bottom:9mm}a{color:inherit;text-decoration:none}.contents{display:grid}.page figure img{max-height:350px}.page.double-image figure img{max-height:250px}.page.diagram img{max-height:375px}h2{font-size:23pt}}
'''


def build_html():
    diagrams()
    pages = []
    for i,section in enumerate(SECTIONS):
        parts = blocks(section)
        classes = ['page']
        if i == 0: classes.append('cover')
        if sum(kind=='image' for kind,data in parts)>1: classes.append('double-image')
        if i in (5, 11, 13, 25, 30, 31, 33, 34, 35, 43): classes.append('compact')
        content = ''.join(html_block(kind,data) for kind,data in parts)
        pages.append(f'<section class="{" ".join(classes)}" id="page-{i+1}" data-page="{i+1}" aria-label="{escape(TITLES[i])}"><div class="page-content"><div class="eyebrow">SafetyMeet / Project help manual</div>{content}</div><footer class="footer"><span>Corporate Safety Meeting · Local edition · 25 Nov 2026</span><span>{i+1:02} / {len(SECTIONS):02}</span></footer></section>')
    nav = ''.join(f'<a href="#page-{i+1}">{escape(title)}</a>' for i,title in enumerate(TITLES))
    script = '''
document.querySelector('#chapter-search').addEventListener('input',event=>{const query=event.target.value.toLowerCase();document.querySelectorAll('.sidebar nav a').forEach(link=>{const page=document.querySelector(link.hash);link.hidden=!page.textContent.toLowerCase().includes(query)});});
document.querySelector('.print').addEventListener('click',()=>window.print());
const viewer=document.querySelector('#image-viewer');let opener=null;
document.querySelectorAll('.enlarge').forEach(button=>button.addEventListener('click',()=>{opener=button;const img=button.querySelector('img');viewer.querySelector('img').src=img.src;viewer.querySelector('img').alt=img.alt;viewer.querySelector('p').textContent=img.alt;viewer.showModal();}));
viewer.querySelector('button').addEventListener('click',()=>viewer.close());viewer.addEventListener('close',()=>opener?.focus());viewer.addEventListener('click',event=>{if(event.target===viewer)viewer.close();});
'''
    document = f'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="Illustrated beginner manual for the local Corporate Safety Meeting project."><title>SafetyMeet — Project help manual</title><style>{CSS}</style></head><body><aside class="sidebar" aria-label="Manual navigation"><p class="brand">SafetyMeet</p><div class="edition">Project help manual · 25 Nov 2026</div><button class="print" type="button">Print / Save as PDF</button><label for="chapter-search">Find a chapter or topic</label><input type="search" id="chapter-search" placeholder="e.g. attendance, host, camera"><nav aria-label="Chapters">{nav}</nav></aside><main>{"".join(pages)}</main><dialog id="image-viewer" aria-label="Enlarged illustration"><button type="button">Close</button><img alt=""><p></p></dialog><script>{script}</script></body></html>'
    SOURCE.with_suffix('.html').write_text(document,encoding='utf-8')
    illustrations = SOURCE.read_text(encoding='utf-8').count('![')
    print(f'Generated self-contained HTML: {len(SECTIONS)} pages, {illustrations} illustrations.')


def build_word():
    relationships = [
        ('styles',NS+'officeDocument/2006/relationships/styles','styles.xml',False),
        ('footer',NS+'officeDocument/2006/relationships/footer','footer1.xml',False),
    ]
    media = {}
    image_number = 0
    def run(value,bold=False,code=False):
        properties = ('<w:b/>' if bold else '')+('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="18"/>' if code else '')
        return f'<w:r><w:rPr>{properties}</w:rPr><w:t xml:space="preserve">{escape(value)}</w:t></w:r>'
    def inline(value):
        output=[]
        for token in re.split(r'(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))',value):
            if token.startswith('**') and token.endswith('**'): output.append(run(token[2:-2],bold=True))
            elif token.startswith('`') and token.endswith('`'): output.append(run(token[1:-1],code=True))
            elif match:=re.fullmatch(r'\[([^\]]+)\]\(([^)]+)\)',token):
                rid='link'+str(len(relationships));relationships.append((rid,NS+'officeDocument/2006/relationships/hyperlink',match[2],True))
                output.append(f'<w:hyperlink r:id="{rid}">{run(match[1])}</w:hyperlink>')
            else: output.append(run(token))
        return ''.join(output)
    def para(value,style='Normal',props='',code=False):
        return f'<w:p><w:pPr><w:pStyle w:val="{style}"/>{props}</w:pPr>{run(value,code=True) if code else inline(value)}</w:p>'
    def word_image(caption,name,double):
        nonlocal image_number
        image_number+=1
        path=(SOURCE.parent/name).with_suffix('.png')
        blob=path.read_bytes()
        if blob[:8] != b'\x89PNG\r\n\x1a\n': raise ValueError('Expected PNG: '+str(path))
        w,h=struct.unpack('>II',blob[16:24])
        # Fit a printable A4 text column; do not stretch or crop screenshots.
        max_width=6.92
        max_height=2.55 if double else 3.55
        if name.endswith('.svg'): max_height=3.7
        factor=min(max_width/w,max_height/h)
        cx,cy=int(w*factor*914400),int(h*factor*914400)
        rid=f'image{image_number}'
        target=f'media/image{image_number}.png'
        media['word/'+target]=blob
        relationships.append((rid,NS+'officeDocument/2006/relationships/image',target,False))
        drawing=f'''<w:p><w:pPr><w:jc w:val="center"/><w:keepNext/><w:spacing w:before="100" w:after="60"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="{cx}" cy="{cy}"/><wp:docPr id="{image_number}" name="Illustration {image_number}" descr="{escape(caption,quote=True)}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="{path.name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="{rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'''
        return drawing+para(caption,'Caption')
    def word_table(rows):
        widths=([3000,6980] if len(rows[0])==2 else [2500,2600,4880])
        output=[]
        for n,row in enumerate(rows):
            cells=[]
            for i,value in enumerate(row):
                shade='<w:shd w:fill="DFEEED"/>' if n==0 else ('<w:shd w:fill="F7FAFB"/>' if n%2==0 else '')
                cells.append(f'<w:tc><w:tcPr><w:tcW w:w="{widths[i]}" w:type="dxa"/>{shade}</w:tcPr>'+para(('**'+value+'**') if n==0 else value,'TableText')+'</w:tc>')
            output.append('<w:tr><w:trPr><w:cantSplit/>'+('<w:tblHeader/>' if n==0 else '')+'</w:trPr>'+''.join(cells)+'</w:tr>')
        borders=''.join(f'<w:{edge} w:val="single" w:sz="4" w:color="D1E0E5"/>' for edge in ['top','left','bottom','right','insideH','insideV'])
        return '<w:tbl><w:tblPr><w:tblW w:w="9980" w:type="dxa"/><w:tblBorders>'+borders+'</w:tblBorders><w:tblCellMar><w:top w:w="65" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="65" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>'+''.join(f'<w:gridCol w:w="{w}"/>' for w in widths)+'</w:tblGrid>'+''.join(output)+'</w:tbl>'+para('','Spacer')
    body=[]
    for section_index,section in enumerate(SECTIONS):
        parts=blocks(section)
        double=sum(kind=='image' for kind,data in parts)>1
        for block_index,(kind,data) in enumerate(parts):
            if kind in ('h1','h2','h3'):
                props='<w:pageBreakBefore/>' if section_index>0 and block_index==0 else ''
                bookmark=f'<w:bookmarkStart w:id="{section_index}" w:name="chapter{section_index}"/><w:bookmarkEnd w:id="{section_index}"/>' if block_index==0 else ''
                body.append(para(data,{'h1':'Title','h2':'Heading1','h3':'Heading2'}[kind],props).replace('</w:p>',bookmark+'</w:p>'))
            elif kind=='image': body.append(word_image(*data,double))
            elif kind=='table': body.append(word_table(data))
            elif kind=='contents':
                body.append(para('Select a chapter title to jump to it. Page positions may change when you edit this Word document.','Caption'))
                for i,title in enumerate(TITLES):
                    if i>1: body.append(f'<w:p><w:pPr><w:spacing w:after="45" w:line="240" w:lineRule="auto"/></w:pPr><w:hyperlink w:anchor="chapter{i}">{run(title)}</w:hyperlink></w:p>')
            elif kind=='code':
                for line in data.splitlines(): body.append(para(line or ' ','Code',code=True))
            elif kind=='quote': body.append(para(data,'Callout'))
            elif kind=='list': body.append(para(re.sub(r'^- ','• ',data),'ListText'))
            else: body.append(para(data))
    namespaces=f'xmlns:w="{NS}wordprocessingml/2006/main" xmlns:r="{NS}officeDocument/2006/relationships" xmlns:wp="{NS}drawingml/2006/wordprocessingDrawing" xmlns:a="{NS}drawingml/2006/main" xmlns:pic="{NS}drawingml/2006/picture"'
    document='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document '+namespaces+'><w:body>'+''.join(body)+'<w:sectPr><w:footerReference w:type="default" r:id="footer"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="900" w:right="963" w:bottom="1000" w:left="963" w:header="400" w:footer="450"/></w:sectPr></w:body></w:document>'
    styles=f'''<w:styles xmlns:w="{NS}wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="21"/><w:color w:val="173342"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="260" w:lineRule="auto"/><w:widowControl/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="220"/></w:pPr><w:rPr><w:b/><w:color w:val="103B4A"/><w:sz w:val="74"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="0" w:after="220"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="104D56"/><w:sz w:val="40"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="160" w:after="100"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="116C69"/><w:sz w:val="25"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="Caption"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="140" w:line="230" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="17"/><w:color w:val="516674"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="TableText"><w:name w:val="Table text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="35" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="19"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="60"/><w:shd w:fill="EDF3F5"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="ListText"><w:name w:val="List text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="90"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Spacer"><w:name w:val="Spacer"/><w:pPr><w:spacing w:after="0" w:line="100" w:lineRule="exact"/></w:pPr><w:rPr><w:sz w:val="5"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Callout"><w:name w:val="Callout"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:fill="EAF6F2"/><w:spacing w:before="100" w:after="140"/><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="13847C"/></w:pBdr></w:pPr></w:style></w:styles>'''
    rels='<Relationships xmlns="'+NS+'package/2006/relationships">'+''.join(f'<Relationship Id="{rid}" Type="{typ}" Target="{escape(target,quote=True)}"'+(' TargetMode="External"' if external else '')+'/>' for rid,typ,target,external in relationships)+'</Relationships>'
    types='<Types xmlns="'+NS+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>'+''.join(f'<Override PartName="/word/{name}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.{typ}+xml"/>' for name,typ in [('document','document.main'),('styles','styles'),('footer1','footer')])+'</Types>'
    footer=f'<w:ftr xmlns:w="{NS}wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="right"/></w:pPr>{run("Corporate Safety Meeting | Help manual | ")}<w:fldSimple w:instr="PAGE"/></w:p></w:ftr>'
    files={'[Content_Types].xml':types,'_rels/.rels':f'<Relationships xmlns="{NS}package/2006/relationships"><Relationship Id="document" Type="{NS}officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>','word/document.xml':document,'word/styles.xml':styles,'word/_rels/document.xml.rels':rels,'word/footer1.xml':footer}
    with ZipFile(SOURCE.with_suffix('.docx'),'w',ZIP_DEFLATED) as archive:
        for name,content in files.items():
            ElementTree.fromstring(content)
            archive.writestr(name,content.encode('utf-8'))
        for name,content in media.items(): archive.writestr(name,content)
    with ZipFile(SOURCE.with_suffix('.docx')) as archive: assert archive.testzip() is None
    print(f'Generated editable Word manual: {image_number} embedded illustrations; XML and ZIP validated.')


if __name__ == '__main__':
    if '--word' in sys.argv: build_word()
    else: build_html()
