import { spawn } from 'node:child_process';
const child = spawn(process.execPath, ['--test', '--test-concurrency=1', '--test-name-pattern=first-run administrator setup',
  'scripts/api-contracts.test.mjs'], { windowsHide: true, stdio: 'inherit', env: { ...process.env, CSM_TEST_BOOTSTRAP: '1' } });
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 1; });
