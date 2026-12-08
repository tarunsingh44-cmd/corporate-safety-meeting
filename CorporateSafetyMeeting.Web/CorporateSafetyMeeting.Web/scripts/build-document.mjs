// Builds a hand-out document from one Markdown file: <name>.html (self-contained), <name>.pdf (A4, bookmarks, page
// numbers) and <name>.docx (editable, with a Word table of contents). No extra packages: Word's zip is written here.
//   node scripts/build-document.mjs docs/SafetyMeet_User_Manual.md
//
// Markdown supported: a header block (--- title/subtitle/edition/audience ---), # chapter (new page), ## section,
// ### subsection, paragraphs, - bullets, 1. numbered steps, | tables |, ![caption](image.png), ```code```,
// > callouts (start with **Tip:**, **Note:** or **Important:**), [[TOC]], and inline **bold**, *italic*, `code`, [links](url).
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { mediaBrowser } from './media-browser.mjs';

const source = resolve(process.argv[2] ?? '');
const folder = dirname(source);
const stem = source.slice(0, -extname(source).length);
const text = readFileSync(source, 'utf8').replace(/\r\n/g, '\n');

// ---------- parse ----------
const meta = {};
let body = text;
const header = text.match(/^---\n([\s\S]*?)\n---\n/);
if (header) {
  for (const line of header[1].split('\n')) { const m = line.match(/^(\w+):\s*(.*)$/); if (m) meta[m[1]] = m[2]; }
  body = text.slice(header[0].length);
}
const blocks = [];
const lines = body.split('\n');
for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  if (!line.trim()) continue;
  if (line.startsWith('```')) { const code = []; while (++i < lines.length && !lines[i].startsWith('```')) code.push(lines[i]); blocks.push({ kind: 'code', text: code.join('\n') }); continue; }
  if (line.startsWith('|')) {
    const rows = [];
    for (; i < lines.length && lines[i].startsWith('|'); i++) {
      const cells = lines[i].trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      if (!cells.every(c => /^:?-+:?$/.test(c))) rows.push(cells);
    }
    i--; blocks.push({ kind: 'table', rows }); continue;
  }
  let m;
  if ((m = line.match(/^!\[(.*?)\]\((.*?)\)$/))) { blocks.push({ kind: 'image', caption: m[1], file: m[2] }); continue; }
  if ((m = line.match(/^(#{1,3}) (.*)$/))) { blocks.push({ kind: 'h' + m[1].length, text: m[2] }); continue; }
  if (line.trim() === '[[TOC]]') { blocks.push({ kind: 'toc' }); continue; }
  if ((m = line.match(/^- (.*)$/))) { blocks.push({ kind: 'bullet', text: m[1] }); continue; }
  if ((m = line.match(/^(\d+)\. (.*)$/))) { blocks.push({ kind: 'step', n: m[1], text: m[2] }); continue; }
  if ((m = line.match(/^> (.*)$/))) { blocks.push({ kind: 'callout', text: m[1] }); continue; }
  blocks.push({ kind: 'p', text: line });
}
const chapters = blocks.filter(b => b.kind === 'h1').map((b, n) => ({ ...b, id: 'chapter-' + (n + 1) }));
let chapterIndex = 0;
for (const b of blocks) if (b.kind === 'h1') b.id = 'chapter-' + (++chapterIndex);

// ---------- HTML / PDF ----------
const esc = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = v => esc(v)
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
const imageData = file => 'data:image/' + (file.endsWith('.svg') ? 'svg+xml' : 'png') + ';base64,' + readFileSync(resolve(folder, file)).toString('base64');
let html = '';
for (let i = 0; i < blocks.length; i++) {
  const b = blocks[i];
  if (b.kind === 'h1') html += `<h1 id="${b.id}">${inline(b.text)}</h1>`;
  else if (b.kind === 'h2' || b.kind === 'h3') html += `<${b.kind}>${inline(b.text)}</${b.kind}>`;
  else if (b.kind === 'p') html += `<p>${inline(b.text)}</p>`;
  else if (b.kind === 'bullet' || b.kind === 'step') {
    const tag = b.kind === 'bullet' ? 'ul' : 'ol'; let items = '';
    while (i < blocks.length && blocks[i].kind === b.kind) items += `<li>${inline(blocks[i++].text)}</li>`;
    i--; html += `<${tag}>${items}</${tag}>`;
  }
  else if (b.kind === 'callout') { const kind = /^\*\*Important/.test(b.text) ? 'important' : /^\*\*Tip/.test(b.text) ? 'tip' : 'note'; html += `<aside class="callout ${kind}">${inline(b.text)}</aside>`; }
  else if (b.kind === 'code') html += `<pre><code>${esc(b.text)}</code></pre>`;
  else if (b.kind === 'image') html += `<figure><img src="${imageData(b.file)}" alt="${esc(b.caption)}"><figcaption>${inline(b.caption)}</figcaption></figure>`;
  else if (b.kind === 'table') html += `<table><thead><tr>${b.rows[0].map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${b.rows.slice(1).map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  else if (b.kind === 'toc') html += `<nav class="toc" aria-label="Contents"><h2>Contents</h2><ul>${chapters.map(c => `<li><a href="#${c.id}">${inline(c.text)}</a></li>`).join('')}</ul></nav>`;
}
const css = `
@page{size:A4;margin:20mm 18mm 20mm 18mm}
*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font-family:"Segoe UI",Inter,Arial,sans-serif;font-size:10.5pt;line-height:1.55;color:#1f3146;background:#eef2f6}
main{max-width:180mm;margin:0 auto;background:#fff;padding:18mm 0}
.cover{min-height:250mm;display:flex;flex-direction:column;justify-content:center;padding:0 4mm;break-after:page;border-left:6px solid #137461}
.cover .brand{display:flex;align-items:center;gap:12px;font-weight:700;font-size:16pt;color:#137461;margin-bottom:28mm}
.cover .mark{width:34px;height:38px;border-radius:9px;background:#137461;display:grid;place-items:center;color:#fff;font-size:18pt}
.cover h1{font-size:34pt;line-height:1.1;margin:0 0 6mm;color:#102c42;break-before:auto;border:0;padding:0}
.cover .subtitle{font-size:14pt;color:#45607a;margin:0 0 20mm;max-width:140mm}
.cover dl{display:grid;grid-template-columns:38mm 1fr;gap:3mm 6mm;font-size:10pt;margin:0}.cover dt{color:#6a7d90}.cover dd{margin:0;font-weight:600}
h1{font-size:22pt;color:#102c42;margin:0 0 6mm;padding-bottom:3mm;border-bottom:2px solid #137461;break-before:page}
h2{font-size:14pt;color:#137461;margin:8mm 0 3mm;break-after:avoid}
h3{font-size:11.5pt;color:#1f3146;margin:6mm 0 2mm;break-after:avoid}
p{margin:0 0 3.2mm}ul,ol{margin:0 0 4mm;padding-left:7mm}li{margin:0 0 1.6mm}
ol li::marker{font-weight:700;color:#137461}
a{color:#0f6b58;text-decoration:none}code{font-family:Consolas,monospace;font-size:.9em;background:#eef3f6;padding:0 3px;border-radius:3px}
pre{background:#f2f6f9;border-left:3px solid #137461;padding:3mm 4mm;font-size:8.8pt;white-space:pre-wrap;break-inside:avoid;margin:0 0 4mm}pre code{background:none;padding:0}
figure{margin:3mm 0 6mm;break-inside:avoid;text-align:center}
figure img{max-width:100%;max-height:150mm;border:1px solid #d8e0e8;border-radius:6px;box-shadow:0 1px 4px #10203014}
figcaption{font-size:8.8pt;color:#5d7186;margin-top:2mm}
table{width:100%;border-collapse:collapse;margin:2mm 0 5mm;font-size:9.4pt;break-inside:auto}
th{background:#e7f3ee;color:#0f4f42;text-align:left;font-weight:650}th,td{border:1px solid #d5dee6;padding:2mm 2.6mm;vertical-align:top}
tr{break-inside:avoid}tbody tr:nth-child(even) td{background:#f8fafb}
.callout{border-left:4px solid #3e7cb1;background:#eef5fb;padding:3mm 4mm;margin:0 0 4mm;border-radius:0 6px 6px 0;break-inside:avoid}
.callout.tip{border-color:#137461;background:#ecf7f2}.callout.important{border-color:#c0603a;background:#fdf1ea}
.toc{break-after:page}.toc ul{list-style:none;font-size:11.5pt;padding:0}.toc li{margin:0;padding:2.2mm 0;border-bottom:1px solid #e3e9ef}.toc a{color:#1f3146;font-weight:600}
@media screen{main{padding:18mm 16mm;margin:8mm auto;box-shadow:0 4px 24px #10203018}h1{margin-top:14mm}}
@media print{body{background:#fff}main{max-width:none;padding:0;margin:0}}
`;
const date = meta.date ?? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
const cover = `<section class="cover"><div class="brand"><span class="mark">✓</span>SafetyMeet</div><h1>${inline(meta.title ?? basename(stem))}</h1>${meta.subtitle ? `<p class="subtitle">${inline(meta.subtitle)}</p>` : ''}<dl>${meta.audience ? `<dt>For</dt><dd>${inline(meta.audience)}</dd>` : ''}<dt>Edition</dt><dd>${inline(meta.edition ?? date)}</dd>${meta.product ? `<dt>Product</dt><dd>${inline(meta.product)}</dd>` : ''}</dl></section>`;
writeFileSync(stem + '.html', `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(meta.title ?? '')}</title><style>${css}</style></head><body><main>${cover}${html}</main></body></html>`);

const browser = await mediaBrowser('https://127.0.0.1:1', 'document-' + basename(stem));
let pageCount = 0;
try {
  await browser.send('Page.navigate', { url: pathToFileURL(stem + '.html').href });
  await browser.waitFor(`document.readyState==='complete' && Array.from(document.images).every(i=>i.complete && i.naturalWidth>0)`);
  await browser.evaluate(`document.fonts.ready.then(()=>true)`);
  const footer = `<div style="width:100%;font-family:Segoe UI,Arial;font-size:7.5pt;color:#6a7d90;padding:0 18mm;display:flex;justify-content:space-between"><span>${esc(meta.title ?? '')}${meta.edition ? ' · ' + esc(meta.edition) : ''}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`;
  const pdf = await browser.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: '<div></div>',
    footerTemplate: footer, generateDocumentOutline: true, generateTaggedPDF: true, transferMode: 'ReturnAsStream' });
  const chunks = [];
  for (let eof = false; !eof;) { const part = await browser.send('IO.read', { handle: pdf.stream, size: 1 << 16 }); chunks.push(Buffer.from(part.data, part.base64Encoded ? 'base64' : 'utf8')); eof = part.eof; }
  await browser.send('IO.close', { handle: pdf.stream });
  const bytes = Buffer.concat(chunks);
  pageCount = (bytes.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;
  writeFileSync(stem + '.pdf', bytes);
} finally { await browser.close(); }

// ---------- Word ----------
const x = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rels = [['rStyles', 'styles', 'styles.xml'], ['rSettings', 'settings', 'settings.xml'], ['rFooter', 'footer', 'footer1.xml'], ['rHeader', 'header', 'header1.xml']];
const media = [];
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
const run = (t, p = '') => `<w:r>${p ? `<w:rPr>${p}</w:rPr>` : ''}<w:t xml:space="preserve">${x(t)}</w:t></w:r>`;
const runs = value => value.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|(?<![*])\*[^*\s][^*]*\*)/).filter(Boolean).map(t => {
  if (t.startsWith('**')) return run(t.slice(2, -2), '<w:b/>');
  if (t.startsWith('`')) return run(t.slice(1, -1), '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="19"/><w:shd w:val="clear" w:fill="EEF3F6"/>');
  const link = t.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
  if (link) { const id = 'rLink' + rels.length; rels.push([id, 'hyperlink', link[2], true]); return `<w:hyperlink r:id="${id}">${run(link[1], '<w:color w:val="0F6B58"/><w:u w:val="single"/>')}</w:hyperlink>`; }
  if (/^\*[^*].*\*$/.test(t)) return run(t.slice(1, -1), '<w:i/>');
  return run(t);
}).join('');
const para = (value, style, extra = '') => `<w:p><w:pPr><w:pStyle w:val="${style}"/>${extra}</w:pPr>${runs(value)}</w:p>`;
const pngSize = file => { const b = readFileSync(resolve(folder, file)); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), bytes: b }; };
let doc = '';
// Cover
doc += `<w:p><w:pPr><w:spacing w:before="2400" w:after="600"/></w:pPr>${run('SafetyMeet', '<w:b/><w:color w:val="137461"/><w:sz w:val="36"/>')}</w:p>`;
doc += para(meta.title ?? '', 'Title') + (meta.subtitle ? para(meta.subtitle, 'Subtitle') : '');
for (const [k, v] of [['For', meta.audience], ['Edition', meta.edition ?? date], ['Product', meta.product]]) if (v) doc += `<w:p>${run(k + ': ', '<w:color w:val="6A7D90"/>')}${run(v, '<w:b/>')}</w:p>`;
doc += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
let image = 0, bookmark = 0;
for (let i = 0; i < blocks.length; i++) {
  const b = blocks[i];
  if (b.kind === 'toc') {
    doc += para('Contents', 'TOCHeading');
    doc += `<w:p><w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-2" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${run('Right-click here and choose Update Field to show page numbers.')}<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`;
    doc += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
  } else if (b.kind === 'h1') {
    const id = ++bookmark;
    doc += `<w:p><w:pPr><w:pStyle w:val="Heading1"/>${id > 1 || !blocks.some(t => t.kind === 'toc') ? '<w:pageBreakBefore/>' : ''}</w:pPr><w:bookmarkStart w:id="${id}" w:name="${b.id.replace('-', '_')}"/>${runs(b.text)}<w:bookmarkEnd w:id="${id}"/></w:p>`;
  } else if (b.kind === 'h2') doc += para(b.text, 'Heading2');
  else if (b.kind === 'h3') doc += para(b.text, 'Heading3');
  else if (b.kind === 'p') doc += para(b.text, 'Normal');
  else if (b.kind === 'bullet') doc += `<w:p><w:pPr><w:pStyle w:val="ListBullet"/></w:pPr>${run('•\t')}${runs(b.text)}</w:p>`;
  else if (b.kind === 'step') doc += `<w:p><w:pPr><w:pStyle w:val="ListNumber"/></w:pPr>${run(b.n + '.\t', '<w:b/><w:color w:val="137461"/>')}${runs(b.text)}</w:p>`;
  else if (b.kind === 'callout') doc += para(b.text, /^\*\*Important/.test(b.text) ? 'CalloutImportant' : 'Callout');
  else if (b.kind === 'code') for (const line of b.text.split('\n')) doc += `<w:p><w:pPr><w:pStyle w:val="Code"/></w:pPr>${run(line || ' ', '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="17"/>')}</w:p>`;
  else if (b.kind === 'image') {
    const { w, h, bytes } = pngSize(b.file); image++;
    const maxW = 6.3, maxH = 6.6, f = Math.min(maxW / w, maxH / h, 1 / 96 * 0.75);
    const scale = Math.min(maxW / w, maxH / h);
    const cx = Math.round(w * scale * 914400), cy = Math.round(h * scale * 914400);
    const id = 'rImg' + image; rels.push([id, 'image', `media/image${image}.png`]); media.push([`word/media/image${image}.png`, bytes]);
    doc += `<w:p><w:pPr><w:jc w:val="center"/><w:keepNext/><w:spacing w:before="120" w:after="60"/></w:pPr><w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${image}" name="Picture ${image}" descr="${x(b.caption)}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${image}" name="${x(basename(b.file))}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:ln w="6350"><a:solidFill><a:srgbClr val="D8E0E8"/></a:solidFill></a:ln></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
    doc += para(b.caption, 'Caption');
    void f;
  } else if (b.kind === 'table') {
    const cols = b.rows[0].length, total = 9638, widths = Array.from({ length: cols }, (_, c) => Math.round(total * (cols === 2 ? [0.32, 0.68][c] : cols === 3 ? [0.24, 0.33, 0.43][c] : 1 / cols)));
    const borders = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(e => `<w:${e} w:val="single" w:sz="4" w:color="D5DEE6"/>`).join('');
    doc += `<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/><w:tblBorders>${borders}</w:tblBorders><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map(v => `<w:gridCol w:w="${v}"/>`).join('')}</w:tblGrid>`;
    b.rows.forEach((row, r) => {
      doc += `<w:tr><w:trPr><w:cantSplit/>${r === 0 ? '<w:tblHeader/>' : ''}</w:trPr>` + row.map((cell, c) =>
        `<w:tc><w:tcPr><w:tcW w:w="${widths[c]}" w:type="dxa"/>${r === 0 ? '<w:shd w:val="clear" w:fill="E7F3EE"/>' : r % 2 === 0 ? '<w:shd w:val="clear" w:fill="F8FAFB"/>' : ''}</w:tcPr>${para(r === 0 ? `**${cell}**` : cell, 'TableText')}</w:tc>`).join('') + '</w:tr>';
    });
    doc += '</w:tbl>' + para('', 'Spacer');
  }
}
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${doc}<w:sectPr><w:headerReference w:type="default" r:id="rHeader"/><w:footerReference w:type="default" r:id="rFooter"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/><w:titlePg/></w:sectPr></w:body></w:document>`;
const style = (id, name, ppr, rpr, extra = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>${extra}<w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Segoe UI" w:hAnsi="Segoe UI" w:cs="Segoe UI"/><w:sz w:val="20"/><w:color w:val="1F3146"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
${style('Title', 'Title', '<w:spacing w:after="240"/>', '<w:b/><w:color w:val="102C42"/><w:sz w:val="64"/>')}
${style('Subtitle', 'Subtitle', '<w:spacing w:after="600"/>', '<w:color w:val="45607A"/><w:sz w:val="28"/>')}
${style('Heading1', 'heading 1', '<w:keepNext/><w:spacing w:before="0" w:after="200"/><w:pBdr><w:bottom w:val="single" w:sz="12" w:space="4" w:color="137461"/></w:pBdr><w:outlineLvl w:val="0"/>', '<w:b/><w:color w:val="102C42"/><w:sz w:val="40"/>', '<w:next w:val="Normal"/><w:qFormat/>')}
${style('Heading2', 'heading 2', '<w:keepNext/><w:spacing w:before="280" w:after="100"/><w:outlineLvl w:val="1"/>', '<w:b/><w:color w:val="137461"/><w:sz w:val="28"/>', '<w:next w:val="Normal"/><w:qFormat/>')}
${style('Heading3', 'heading 3', '<w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="2"/>', '<w:b/><w:sz w:val="23"/>', '<w:next w:val="Normal"/><w:qFormat/>')}
${style('TOCHeading', 'TOC Heading', '<w:spacing w:after="240"/>', '<w:b/><w:color w:val="102C42"/><w:sz w:val="40"/>')}
${style('TOC1', 'toc 1', '<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9628"/></w:tabs><w:spacing w:before="80" w:after="40"/>', '<w:b/>')}
${style('TOC2', 'toc 2', '<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9628"/></w:tabs><w:spacing w:after="20"/><w:ind w:left="300"/>', '')}
${style('ListBullet', 'List Bullet', '<w:tabs><w:tab w:val="left" w:pos="360"/></w:tabs><w:ind w:left="360" w:hanging="360"/><w:spacing w:after="70"/>', '')}
${style('ListNumber', 'List Number', '<w:tabs><w:tab w:val="left" w:pos="400"/></w:tabs><w:ind w:left="400" w:hanging="400"/><w:spacing w:after="80"/>', '')}
${style('Caption', 'caption', '<w:jc w:val="center"/><w:spacing w:after="240"/>', '<w:i/><w:color w:val="5D7186"/><w:sz w:val="17"/>')}
${style('Callout', 'Callout', '<w:shd w:val="clear" w:fill="ECF7F2"/><w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="137461"/></w:pBdr><w:ind w:left="200" w:right="100"/><w:spacing w:before="80" w:after="200"/>', '')}
${style('CalloutImportant', 'Callout important', '<w:shd w:val="clear" w:fill="FDF1EA"/><w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="C0603A"/></w:pBdr><w:ind w:left="200" w:right="100"/><w:spacing w:before="80" w:after="200"/>', '')}
${style('Code', 'Code', '<w:shd w:val="clear" w:fill="F2F6F9"/><w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:left="200"/>', '')}
${style('TableText', 'Table text', '<w:spacing w:after="20" w:line="252" w:lineRule="auto"/>', '<w:sz w:val="18"/>')}
${style('Spacer', 'Spacer', '<w:spacing w:after="80"/>', '<w:sz w:val="8"/>')}
${style('Footer', 'footer', '', '<w:color w:val="6A7D90"/><w:sz w:val="16"/>')}
</w:styles>`;
const headerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:pStyle w:val="Footer"/><w:jc w:val="right"/></w:pPr>${run('SafetyMeet · ' + (meta.title ?? ''))}</w:p></w:hdr>`;
const footerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:pStyle w:val="Footer"/><w:tabs><w:tab w:val="right" w:pos="9638"/></w:tabs></w:pPr>${run((meta.edition ?? date) + '\t' + 'Page ')}<w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>`;
const settingsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:updateFields w:val="true"/><w:defaultTabStop w:val="720"/></w:settings>`;
const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.map(([id, type, target, external]) => `<Relationship Id="${id}" Type="${R}${type}" Target="${x(target)}"${external ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;
const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
const core = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${x(meta.title ?? '')}</dc:title><dc:subject>${x(meta.subtitle ?? '')}</dc:subject><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>`;
const files = [
  ['[Content_Types].xml', contentTypes],
  ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rDoc" Type="${R}officeDocument" Target="word/document.xml"/><Relationship Id="rCore" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
  ['docProps/core.xml', core], ['word/document.xml', documentXml], ['word/styles.xml', stylesXml], ['word/settings.xml', settingsXml],
  ['word/header1.xml', headerXml], ['word/footer1.xml', footerXml], ['word/_rels/document.xml.rels', docRels], ...media,
];
writeFileSync(stem + '.docx', zip(files));
console.log(`${basename(stem)}: ${chapters.length} chapters, ${blocks.filter(b => b.kind === 'image').length} pictures, ${pageCount} PDF pages; HTML, PDF and Word written.`);

// Minimal ZIP writer (deflate) for the .docx package.
function zip(entries) {
  const table = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = buf => { let c = 0xffffffff; for (const byte of buf) c = table[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const parts = [], central = []; let offset = 0;
  for (const [name, content] of entries) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const packed = deflateRawSync(data), nameBytes = Buffer.from(name, 'utf8'), crc = crc32(data);
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBytes.length, 26);
    parts.push(local, nameBytes, packed);
    const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt16LE(0x0800, 8); entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(crc, 16); entry.writeUInt32LE(packed.length, 20); entry.writeUInt32LE(data.length, 24); entry.writeUInt16LE(nameBytes.length, 28); entry.writeUInt32LE(offset, 42);
    central.push(entry, nameBytes); offset += 30 + nameBytes.length + packed.length;
  }
  const size = central.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...central, end]);
}
