import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyWebRtc } from './verify-webrtc.mjs';

export async function verifyWebRtcProxy(context, workflow = verifyWebRtc) {
  const origin=process.env.CSM_PROXY_ORIGIN;
  assert.match(origin??'',/^http:\/\/localhost:\d+$/);
  assert.match(context.apiUrl,/^https:\/\/127\.0\.0\.1:\d+$/);
  const proxy=JSON.parse(await readFile('proxy.conf.json','utf8'));
  for(const rule of Object.values(proxy)) rule.target=context.apiUrl;
  // Change only the destination. Keep the application's real routing rules and transports.
  const directory=resolve('.local-tools/proxy-verification');await mkdir(directory,{recursive:true});
  const proxyPath=resolve(directory,`proxy-${process.pid}.json`);
  await writeFile(proxyPath,JSON.stringify(proxy,null,2));
  const server=spawn(process.execPath,['node_modules/@angular/cli/bin/ng.js','serve','--host','localhost','--port',new URL(origin).port,'--proxy-config',proxyPath,'--hmr=false'],{windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,NG_CLI_ANALYTICS:'false',CI:'true'}});
  let log='';server.stdout.on('data',chunk=>{log=(log+chunk).slice(-12000)});server.stderr.on('data',chunk=>{log=(log+chunk).slice(-12000)});
  try {
    const deadline=Date.now()+90000;let ready=false;
    while(Date.now()<deadline){
      if(server.exitCode!==null)throw new Error('Temporary Angular server exited: '+log);
      try {const response=await fetch(origin+'/CorporateSafetyMeeting.Web/',{signal:AbortSignal.timeout(1000)});if(response.ok){ready=true;break;}} catch {}
      await new Promise(r=>setTimeout(r,250));
    }
    assert.ok(ready,'Temporary Angular server did not become ready: '+log);
    // All transport URL shapes must reach the API's authentication layer, never Vite's 404.
    for(const [method,path] of [['GET','/callHub?id=unauthenticated-probe'],['POST','/callHub?id=unauthenticated-probe'],['DELETE','/callHub?id=unauthenticated-probe'],['POST','/callHub/negotiate?negotiateVersion=1']]){
      const response=await fetch(origin+path,{method,redirect:'manual',signal:AbortSignal.timeout(5000)});
      assert.equal(response.status,401,method+' '+path);assert.match(response.headers.get('content-type'),/application\/json/);
    }
    await workflow({...context,browserOptions:{useProxy:true,origin}});
  } finally {
    await writeFile(resolve(directory,`server-${process.pid}.log`),log);
    if(server.exitCode===null){const exited=once(server,'exit');server.kill();await exited;}
  }
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const portProbe=createServer();portProbe.listen(0,'127.0.0.1');await once(portProbe,'listening');const port=portProbe.address().port;await new Promise((r,j)=>portProbe.close(error=>error?j(error):r()));
  const child=spawn(process.execPath,['--test','--test-name-pattern=browser WebRTC through development proxy','scripts/api-contracts.test.mjs'],{windowsHide:true,stdio:'inherit',env:{...process.env,CSM_PROXY_TEST:'1',CSM_PROXY_ORIGIN:`http://localhost:${port}`}});
  const [code]=await once(child,'exit');process.exitCode=code??1;
}
