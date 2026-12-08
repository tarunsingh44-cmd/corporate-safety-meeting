import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {openSync,closeSync,readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,dirname,join} from 'node:path';
import {isIPv4} from 'node:net';
const workspace=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const directory=join(workspace,'.local-tools/lan-host');
const config=JSON.parse(readFileSync(join(directory,'config.json'),'utf8').replace(/^\uFEFF/,''));
if(!isIPv4(config.Address)||!Number.isInteger(config.Port)||config.Port<1024||config.Port>65535)throw Error('Invalid LAN configuration.');
const out=openSync(join(directory,'web.log'),'w'),err=openSync(join(directory,'web-error.log'),'w');
try{
 const child=spawn(process.execPath,[join(workspace,'node_modules/@angular/cli/bin/ng.js'),'serve','--host',config.Address,'--port',String(config.Port),'--ssl','--ssl-cert',join(directory,'server-cert.pem'),'--ssl-key',join(directory,'server-key.pem'),'--hmr=false','--live-reload=false'],
  {cwd:workspace,detached:true,windowsHide:true,stdio:['ignore',out,err],env:{...process.env,NG_CLI_ANALYTICS:'false',CI:'true'}});
 await once(child,'spawn');child.unref();
 writeFileSync(join(directory,'web-process.json'),JSON.stringify({Pid:child.pid,Address:config.Address,Port:config.Port,Url:config.Url},null,2));
 console.log('Started LAN web PID '+child.pid+'.');
}finally{closeSync(out);closeSync(err);}
