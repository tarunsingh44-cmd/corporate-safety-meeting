import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Angular deletes unrecognized cache subdirectories during builds. Keep tools separately.
const cache = join(root, '.local-tools/turn');
// Pinned official archive; no system installation or PATH changes.
const archiveName = 'go1.27.3.windows-amd64.zip';
const archiveSha256 = 'f26081f438319757f8a1b46d7d0b2c5ec7583d4038e485e0aa725cfde7885fff';
const toolchainReady = join(cache,'go1.27.3.ready');
export const turnExecutable = join(cache, process.platform === 'win32' ? 'csm-turn-test.exe' : 'csm-turn-test');
const goExecutable = process.env.CSM_GO_BIN ?? (process.platform === 'win32' ? join(cache, 'go/bin/go.exe') : 'go');
export function goEnvironment() { return { ...process.env, GOTOOLCHAIN: 'local', GOPATH: join(cache,'modules'), GOCACHE: join(cache,'build'), GOSUMDB: 'sum.golang.org', GOPROXY: 'https://proxy.golang.org' }; }
export async function command(executable, args, options = {}) {
  const child = spawn(executable, args, { windowsHide: true, stdio: 'inherit', ...options });
  const [code] = await once(child, 'exit');
  if (code !== 0) throw new Error(`${executable.split(/[\\/]/).at(-1)} exited ${code}`);
}
export async function buildTurnFixture() {
  await mkdir(cache, { recursive: true });
  try { if (process.platform === 'win32') await access(goExecutable); }
  catch { throw new Error('Run npm.cmd run setup:turn first, or set CSM_GO_BIN to your Go executable.'); }
  const options = { cwd: join(root,'tools/turn-test'), env: goEnvironment() };
  await command(goExecutable, ['test','./...'], options);
  await command(goExecutable, ['build','-trimpath','-o',turnExecutable,'.'], options);
}

async function setup() {
  await mkdir(cache, { recursive: true });
  if (process.platform === 'win32' && !process.env.CSM_GO_BIN) {
    let exists = false; try { await access(goExecutable); await access(toolchainReady); exists = true; } catch { }
    if (!exists) {
      const archive = join(cache, archiveName); let bytes;
      try { bytes = await readFile(archive); } catch { }
      if (!bytes || createHash('sha256').update(bytes).digest('hex') !== archiveSha256) {
        console.log('Downloading the pinned Go toolchain from go.dev into the project cache...');
        const response = await fetch('https://go.dev/dl/' + archiveName, { signal: AbortSignal.timeout(180000) });
        if (!response.ok) throw new Error('Go download failed: ' + response.status);
        bytes = Buffer.from(await response.arrayBuffer());
      }
      if (createHash('sha256').update(bytes).digest('hex') !== archiveSha256) throw new Error('Go archive checksum mismatch. Nothing was executed.');
      await writeFile(archive, bytes);
      await command('tar.exe',['-xf',archive,'-C',cache]);
      await command(goExecutable,['version']);
      await writeFile(toolchainReady,archiveSha256+'\n');
    }
  }
  await command(goExecutable, ['mod','download'], { cwd: join(root,'tools/turn-test'), env: goEnvironment() });
  await buildTurnFixture();
  console.log('Local TURN fixture is ready. Nothing was installed system-wide.');
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await setup(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
