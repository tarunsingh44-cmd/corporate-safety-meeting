import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import { buildTurnFixture, turnExecutable } from './turn-tools.mjs';

const transport = process.argv[2] ?? 'udp';
if (!['udp','tcp'].includes(transport)) throw new Error('Usage: node scripts/verify-turn.mjs [udp|tcp]');
await buildTurnFixture();
const secret = randomBytes(32).toString('hex');
const relay = spawn(turnExecutable, [], { windowsHide: true, stdio: ['pipe','pipe','pipe'], env: { ...process.env, CSM_TURN_TEST_SECRET: secret } });
const relayLog = createWriteStream(`.angular/cache/turn-${transport}-fixture.log`);
relay.stdout.pipe(relayLog);
let test;
try {
  const port = await new Promise((resolveReady, reject) => {
    let output = ''; const timer = setTimeout(() => reject(new Error('Local TURN startup timed out')),10000);
    relay.once('error', error => { clearTimeout(timer);reject(error); });
    relay.once('exit', code => { clearTimeout(timer);reject(new Error('Local TURN exited '+code)); });
    relay.stderr.on('data', () => { /* Pion authentication errors are expected during negative probes. */ });
    relay.stdout.on('data', chunk => { output += chunk;const line=output.split('\n').find(l=>l.startsWith('{'));if(!line)return;try{const value=JSON.parse(line);if(value.ready&&Number.isInteger(value.port)){clearTimeout(timer);resolveReady(value.port);}}catch{} });
  });
  console.log(`Local TURN fixture is listening on loopback. Testing relay-only media over ${transport.toUpperCase()}...`);
  test = spawn(process.execPath, ['--test','--test-name-pattern=browser WebRTC media exchange','scripts/api-contracts.test.mjs'], {
    windowsHide:true,stdio:'inherit',env:{...process.env,CSM_WEBRTC_TEST:'1',CSM_TURN_RELAY_URL:`turn:127.0.0.1:${port}?transport=${transport}`,CSM_TURN_RELAY_SECRET:secret,CSM_TURN_TRANSPORT:transport}
  });
  const [code] = await once(test,'exit');process.exitCode=code??1;
} finally {
  if(test&&test.exitCode===null)test.kill();
  if(relay.exitCode===null){const exited=once(relay,'exit');relay.stdin.end();const timer=setTimeout(()=>relay.kill(),5000);await exited;clearTimeout(timer);}
  relayLog.end();
}
