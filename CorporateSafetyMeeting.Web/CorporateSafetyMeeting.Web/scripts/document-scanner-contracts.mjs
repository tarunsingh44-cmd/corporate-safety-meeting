import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { chatFixture } from './facility-chat-contracts.mjs';
import { pdf, uploadDocument } from './chat-document-fixture.mjs';
export function registerDocumentScannerTests(context) {
  if (process.env.CSM_DOCUMENT_SCANNER_TEST !== '1') return;
  test('document scanner: only an explicit complete clean verdict releases files; rejected, failed and timed-out scans leave no records', async () => {
    const f = await chatFixture(context, 10200),
      owner = f.users[0];
    const upload = (text) =>
      uploadDocument(context.getApiUrl(), owner, f.teamChannel.id, pdf(text), 'Scan test.pdf');
    const clean = f.ok(await upload('A clean protocol fixture'));
    assert.equal(clean.scanStatus, 'Passed');
    for (const [marker, status] of [
      ['CSM_SCAN_FOUND', 400],
      ['CSM_SCAN_ERROR', 503],
      ['CSM_SCAN_TRUNCATED', 503],
      ['CSM_SCAN_TIMEOUT', 503],
    ]) {
      const result = await upload(marker);
      assert.equal(result.status, status, marker);
      assert.equal(result.body.success, false);
    }
    const root = resolve('.angular/cache/facility-images-' + process.pid);
    assert.deepEqual(readdirSync(join(root, 'checking')), []);
    assert.equal(readdirSync(root).filter((p) => p.endsWith('.document')).length, 1);
    assert.equal(
      Number(
        context.sql('SELECT count(*) FROM "FacilityChatAttachment" WHERE "Kind"=\'Document\''),
      ),
      1,
    );
    assert.equal(Number(context.sql('SELECT count(*) FROM "FacilityChatMessage"')), 0);
  });
}
