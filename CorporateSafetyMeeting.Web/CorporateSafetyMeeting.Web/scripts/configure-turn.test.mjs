import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp,readFile } from 'node:fs/promises';
import { resolve,join } from 'node:path';
import { renderTurnConfiguration,writeTurnConfiguration } from './configure-turn.mjs';

const options={hostname:'turn.example.com',publicIp:'203.0.113.10',privateIp:'10.0.0.10',appOrigin:'https://meet.example.com',secret:'a'.repeat(64)};
test('TURN config maps NAT addresses and agrees with API credentials without public secret files',()=>{
  const result=renderTurnConfiguration(options);
  assert.match(result.configuration,/external-ip=203\.0\.113\.10\/10\.0\.0\.10/);
  assert.match(result.configuration,/use-auth-secret/);assert.ok(result.configuration.includes('static-auth-secret='+options.secret));
  assert.ok(result.environment.includes('WebRtc__TurnSharedSecret='+options.secret));
  assert.match(result.environment,/turns:turn.example.com:5349\?transport=tcp/);
  assert.match(result.configuration,/no-tcp-relay/);assert.match(result.configuration,/denied-peer-ip=127\.0\.0\.0-127\.255\.255\.255/);
});
test('TURN config rejects malformed hosts, addresses, origins and secret injection',()=>{
  for(const bad of [{hostname:'turn.example.com\nno-auth'},{hostname:'https://turn.example.com'}, {publicIp:'0.0.0.0'},{privateIp:'127.0.0.1'}, {publicIp:'not-an-ip'},{appOrigin:'http://meet.example.com'},{appOrigin:'https://name:password@meet.example.com'}, {appOrigin:'https://meet.example.com/path'},{secret:'bad\nno-auth'}])assert.throws(()=>renderTurnConfiguration({...options,...bad}));
});
test('regenerating configuration never overwrites an existing shared secret',async()=>{
  const parent=await mkdtemp(resolve('.angular/cache/turn-config-test-'));const output=join(parent,'private');
  await writeTurnConfiguration(options,output);const original=await readFile(join(output,'api-turn.env'),'utf8');
  await assert.rejects(writeTurnConfiguration(options,output),/already exists/);
  assert.equal(await readFile(join(output,'api-turn.env'),'utf8'),original);
  assert.ok(!original.includes(options.secret),'Writer generates its own unpredictable secret');
});
