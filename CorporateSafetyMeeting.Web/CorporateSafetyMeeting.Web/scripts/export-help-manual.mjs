import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mediaBrowser } from './media-browser.mjs';

async function build(...args) {
  const child = spawn(process.env.PYTHON_BIN ?? 'python', ['scripts/build-help-manual.py', ...args], {
    windowsHide: true, stdio: 'inherit',
  });
  const [code] = await once(child, 'exit');
  if (code !== 0) throw new Error('Help manual build failed');
}

await build('--html');
const expectedPages = (await readFile('docs/Project_Help_Manual.md', 'utf8')).trim().split(/\n---\s*\n/).length;
// This browser renders local files only, without visiting the app or its API.
const browser = await mediaBrowser('https://127.0.0.1:1', 'manual-export');
try {
  await browser.send('Emulation.setDeviceMetricsOverride', {
    width: 1280, height: 1400, deviceScaleFactor: 1, mobile: false,
  });
  await browser.send('Page.navigate', { url: pathToFileURL(resolve('docs/Project_Help_Manual.html')).href });
  await browser.waitFor(`document.readyState==='complete' && document.querySelectorAll('section.page').length===${expectedPages} && Array.from(document.querySelectorAll('figure img')).every(img=>img.complete && img.naturalWidth>0)`);
  await browser.evaluate(`(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));})()`);

  // Verify the offline controls as well as the document's image/link integrity.
  const checks = await browser.evaluate(`(() => {
    const search=document.querySelector('#chapter-search');search.value='attendance';search.dispatchEvent(new Event('input'));
    const searchWorks=Array.from(document.querySelectorAll('.sidebar nav a')).some(a=>a.hidden) && Array.from(document.querySelectorAll('.sidebar nav a')).some(a=>!a.hidden && a.textContent.includes('23'));
    search.value='';search.dispatchEvent(new Event('input'));
    document.querySelector('.enlarge').click();const zoomWorks=document.querySelector('dialog').open && document.querySelector('dialog img').src.startsWith('data:');document.querySelector('dialog button').click();
    return {searchWorks,zoomWorks,brokenLinks:Array.from(document.querySelectorAll('a[href^="#"]')).filter(a=>!document.querySelector(a.hash)).length,externalImages:Array.from(document.querySelectorAll('figure img')).filter(img=>!img.src.startsWith('data:')).length};
  })()`);
  if (!checks.searchWorks || !checks.zoomWorks || checks.brokenLinks || checks.externalImages) {
    throw new Error(`HTML validation failed: ${JSON.stringify(checks)}`);
  }

  await browser.send('Emulation.setEmulatedMedia', { media: 'print' });
  const layout = await browser.evaluate(`Array.from(document.querySelectorAll('.page')).map(page=>{
    const content=page.querySelector('.page-content').getBoundingClientRect();
    const footer=page.querySelector('.footer').getBoundingClientRect();
    return {page:Number(page.dataset.page),title:page.getAttribute('aria-label'),height:Math.round(content.height),available:Math.round(footer.top-content.top-16),overflow:Math.ceil(content.bottom-(footer.top-16)),wide:page.scrollWidth>page.clientWidth+1};
  })`);
  await mkdir('.angular/cache', { recursive: true });
  await writeFile('.angular/cache/manual-layout.json', JSON.stringify(layout, null, 2));
  const overflow = layout.filter(page => page.overflow > 0 || page.wide);
  if (overflow.length) throw new Error(`Pages need layout adjustment: ${JSON.stringify(overflow)}`);

  // Print before screenshot previews to avoid retaining full-document raster buffers.
  const pdf = await browser.send('Page.printToPDF', {
    printBackground: true, preferCSSPageSize: true, generateDocumentOutline: true,
    generateTaggedPDF: true, transferMode: 'ReturnAsStream',
  });
  // Read bounded chunks instead of one large base64 WebSocket response.
  const chunks = [];
  try {
    let eof = false;
    while (!eof) {
      const part = await browser.send('IO.read', { handle: pdf.stream, size: 65536 });
      chunks.push(Buffer.from(part.data, part.base64Encoded ? 'base64' : 'utf8'));
      eof = part.eof;
    }
  } finally { await browser.send('IO.close', { handle: pdf.stream }); }
  const bytes = Buffer.concat(chunks);
  const pageCount = (bytes.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;
  if (pageCount !== layout.length) throw new Error(`Expected ${layout.length} PDF pages, found ${pageCount}; previous PDF preserved.`);
  await writeFile('docs/Project_Help_Manual.pdf', bytes);
  console.log(`PDF verified: ${pageCount} pages, no content/footer overlap; search, zoom and contents links passed.`);

  for (const name of ['workflow', 'concepts', 'lifecycle', 'architecture', 'facility-chat-flow']) {
    const clip = await browser.evaluate(`(() => {const img=document.querySelector('img[data-file="manual-assets/${name}.svg"]');const r=img.getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:2};})()`);
    const capture = await browser.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip });
    await writeFile(`docs/manual-assets/${name}.png`, Buffer.from(capture.data, 'base64'));
  }
  // Previews are disposable build outputs; the final manual embeds original images.
  for (const number of [1, 2, 9, 10, 12, 22, 25, 29, 31, 36, expectedPages - 1, expectedPages]) {
    const clip = await browser.evaluate(`(() => {const r=document.querySelector('#page-${number}').getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1};})()`);
    const capture = await browser.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip });
    await writeFile(`.angular/cache/manual-preview-${number}.png`, Buffer.from(capture.data, 'base64'));
  }

} finally {
  await browser.close();
}
await build('--word');
