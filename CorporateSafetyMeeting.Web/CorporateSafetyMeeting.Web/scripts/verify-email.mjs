import {spawn} from 'node:child_process';import {once} from 'node:events';
const child=spawn(process.execPath,['--test','--test-name-pattern=email:','scripts/api-contracts.test.mjs'],{windowsHide:true,stdio:'inherit',env:{...process.env,CSM_EMAIL_TEST:'1'}});const[code]=await once(child,'exit');process.exitCode=code??1;
