import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
// A protocol fixture, not an antivirus engine. Production has no test/bypass provider.
const connections = new Set();
const server = createServer((socket) => {
  connections.add(socket);
  socket.on('close', () => connections.delete(socket));
  socket.on('error', () => {});
  let pending = Buffer.alloc(0),
    started = false,
    parts = [];
  socket.on('data', (chunk) => {
    pending = Buffer.concat([pending, chunk]);
    if (!started) {
      const n = pending.indexOf(0);
      if (n < 0) return;
      if (pending.subarray(0, n).toString() !== 'zINSTREAM') {
        socket.destroy();
        return;
      }
      pending = pending.subarray(n + 1);
      started = true;
    }
    while (pending.length >= 4) {
      const length = pending.readUInt32BE(0);
      if (pending.length < 4 + length) return;
      const part = pending.subarray(4, 4 + length);
      pending = pending.subarray(4 + length);
      if (length) {
        parts.push(part);
        continue;
      }
      const body = Buffer.concat(parts).toString('latin1');
      if (body.includes('CSM_SCAN_TIMEOUT')) return;
      if (body.includes('CSM_SCAN_FOUND')) socket.end('stream: Synthetic.Test FOUND\0');
      else if (body.includes('CSM_SCAN_ERROR')) socket.end('stream: engine unavailable ERROR\0');
      else if (body.includes('CSM_SCAN_TRUNCATED')) socket.end('stream: OK');
      else socket.end('stream: OK\0');
      return;
    }
  });
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
try {
  const child = spawn(
    process.execPath,
    ['--test', '--test-name-pattern=document scanner:', 'scripts/api-contracts.test.mjs'],
    {
      windowsHide: true,
      stdio: 'inherit',
      env: {
        ...process.env,
        CSM_DOCUMENT_SCANNER_TEST: '1',
        FacilityChat__DocumentScanner: 'ClamAv',
        FacilityChat__ClamAvHost: '127.0.0.1',
        FacilityChat__ClamAvPort: String(server.address().port),
        FacilityChat__ScanTimeoutSeconds: '2',
      },
    },
  );
  const [code] = await once(child, 'exit');
  process.exitCode = code ?? 1;
} finally {
  for (const socket of connections) socket.destroy();
  await new Promise((r) => server.close(r));
}
