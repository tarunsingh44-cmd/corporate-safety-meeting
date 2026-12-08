import { randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export function renderTurnConfiguration({hostname,publicIp,privateIp,appOrigin,secret}) {
  if(typeof hostname!=='string'||hostname.length>253||!hostname.includes('.')||!hostname.split('.').every(p=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(p))) throw new Error('Supply a DNS hostname for the TURN server.');
  if(isIP(publicIp??'')!==4||isIP(privateIp??'')!==4)throw new Error('Supply the public IPv4 address and the server interface IPv4 address.');
  if([publicIp,privateIp].some(ip=>ip.startsWith('127.')||ip==='0.0.0.0'||Number(ip.split('.')[0])>=224))throw new Error('Use an actual unicast server interface address.');
  let origin;try{origin=new URL(appOrigin);}catch{throw new Error('Supply the HTTPS app origin.');}
  if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw new Error('The app origin must be HTTPS with no path, credentials, query or fragment.');
  if(!/^[a-f0-9]{64}$/.test(secret??''))throw new Error('TURN setup requires a generated 32-byte hexadecimal secret.');
  const denied=['0.0.0.0-0.255.255.255','10.0.0.0-10.255.255.255','100.64.0.0-100.127.255.255','127.0.0.0-127.255.255.255','169.254.0.0-169.254.255.255','172.16.0.0-172.31.255.255','192.168.0.0-192.168.255.255','224.0.0.0-255.255.255.255','::','::1','fc00::-fdff:ffff:ffff:ffff:ffff:ffff:ffff:ffff','fe80::-febf:ffff:ffff:ffff:ffff:ffff:ffff:ffff','ff00::-ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff'];
  const configuration=[
    '# Generated private configuration. Do not commit or publish this file.',
    'listening-port=3478','tls-listening-port=5349',`listening-ip=${privateIp}`,`relay-ip=${privateIp}`,
    `external-ip=${publicIp===privateIp?publicIp:publicIp+'/'+privateIp}`,'min-port=49160','max-port=49200',
    `realm=${hostname}`,'fingerprint','use-auth-secret',`static-auth-secret=${secret}`,
    'cert=/etc/coturn/tls/fullchain.pem','pkey=/etc/coturn/tls/privkey.pem',
    'no-dtls','no-tcp-relay','no-cli','no-multicast-peers','user-quota=16','total-quota=128',
    ...denied.map(range=>'denied-peer-ip='+range),'log-file=stdout','simple-log'
  ].join('\n')+'\n';
  const environment=[
    '# Load into the API process only; never into Angular.',
    `WebRtc__StunUrls__0=stun:${hostname}:3478`,
    `WebRtc__TurnUrls__0=turn:${hostname}:3478?transport=udp`,
    `WebRtc__TurnUrls__1=turn:${hostname}:3478?transport=tcp`,
    `WebRtc__TurnUrls__2=turns:${hostname}:5349?transport=tcp`,
    `WebRtc__TurnSharedSecret=${secret}`,'WebRtc__IceTransportPolicy=all','WebRtc__MaxPeers=4',
    `Room__AllowedOrigins__0=${origin.origin}`
  ].join('\n')+'\n';
  return {configuration,environment};
}

export async function writeTurnConfiguration(options,output=join(root,'deployment/coturn/.local')) {
  const destination=resolve(output);
  const files=renderTurnConfiguration({...options,secret:randomBytes(32).toString('hex')});
  await mkdir(dirname(destination),{recursive:true});
  // Exclusive directory creation preserves an existing setup and its shared secret.
  try{await mkdir(destination,{mode:0o700});}catch(error){if(error.code==='EEXIST')throw new Error('Output directory already exists. Choose a new directory; existing TURN secrets were preserved.');throw error;}
  await writeFile(join(destination,'turnserver.conf'),files.configuration,{mode:0o600,flag:'wx'});
  await writeFile(join(destination,'api-turn.env'),files.environment,{mode:0o600,flag:'wx'});
  await writeFile(join(destination,'compose.yaml'),await readFile(join(root,'deployment/coturn/compose.yaml')),{flag:'wx'});
  await mkdir(join(destination,'tls'),{mode:0o700});
  return destination;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const {values}=parseArgs({options:{host:{type:'string'},'public-ip':{type:'string'},'private-ip':{type:'string'},'app-origin':{type:'string'},output:{type:'string'}}});
    const destination=await writeTurnConfiguration({hostname:values.host,publicIp:values['public-ip'],privateIp:values['private-ip']??values['public-ip'],appOrigin:values['app-origin']},values.output);
    console.log('Prepared private TURN configuration in '+destination+'. No secret was printed.');
    console.log('Add the matching TLS certificate, set server file permissions, then follow deployment/coturn/README.md. No deployment was performed.');
  }catch(error){console.error(error.message);process.exitCode=1;}
}
