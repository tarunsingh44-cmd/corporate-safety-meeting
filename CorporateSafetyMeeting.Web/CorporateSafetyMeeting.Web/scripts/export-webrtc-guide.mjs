import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mediaBrowser } from './media-browser.mjs';

const python=spawn(process.env.PYTHON_BIN??'python',['scripts/build-webrtc-guide.py'],{windowsHide:true,stdio:'inherit'});
const [code]=await once(python,'exit');if(code!==0)throw new Error('Guide generation failed');
// Local file rendering only. This browser never contacts the real application API.
const browser=await mediaBrowser('https://127.0.0.1:1','guide');
try{
  await browser.send('Page.navigate',{url:pathToFileURL(resolve('docs/WebRTC_Explained_Simply.html')).href});
  await browser.waitFor(`document.readyState==='complete' && document.querySelector('h1')?.textContent.includes('How the video meeting works') && Array.from(document.querySelectorAll('h2')).some(h=>h.textContent.includes('12. A small learning exercise'))`);
  await browser.evaluate(`(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));})()`);
  const pdf=await browser.send('Page.printToPDF',{printBackground:true,preferCSSPageSize:true});
  const bytes=Buffer.from(pdf.data,'base64');
  const pages=(bytes.toString('latin1').match(/\/Type \/Page\b/g)??[]).length;
  if(pages<4)throw new Error('PDF export appears incomplete; the previous PDF was preserved.');
  await writeFile('docs/WebRTC_Explained_Simply.pdf',bytes);
  console.log(`Updated Word, HTML and PDF learning guides (${pages} PDF pages).`);
}finally{await browser.close();}
