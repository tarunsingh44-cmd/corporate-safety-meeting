import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { chatFixture } from './facility-chat-contracts.mjs';
import { pdf, office, uploadDocument } from './chat-document-fixture.mjs';
import { isolatedFetch } from './auth-client.mjs';
export function registerChatDocumentTests(context) {
  let f, owner, reader, file, message;
  const get = async (client, id) =>
    isolatedFetch(context.getApiUrl() + '/api/facility-chat/documents/' + id, {
      headers: client.headers(),
    });
  const upload = (client, data, name) =>
    uploadDocument(context.getApiUrl(), client, f.teamChannel.id, data, name);
  test('chat documents: supported PDF and modern Office files are scanned and stay private until sent', async () => {
    f = await chatFixture(context, 10100);
    [owner, reader] = f.users;
    file = f.ok(await upload(owner, pdf(), 'Safety instructions.pdf'));
    assert.equal(file.kind, 'Document');
    assert.equal(file.scanStatus, 'Passed');
    assert.ok(file.scannedOn);
    const response = await get(owner, file.id);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-disposition'), /^attachment;/);
    assert.equal(response.headers.get('content-type'), 'application/octet-stream');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('content-security-policy'), 'sandbox');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), pdf());
    assert.equal((await get(reader, file.id)).status, 404);
    assert.equal((await get(f.users[2], file.id)).status, 404);
    assert.equal(
      (
        await isolatedFetch(context.getApiUrl() + '/api/facility-chat/images/' + file.id, {
          headers: owner.headers(),
        })
      ).status,
      404,
    );
    for (const ext of ['docx', 'xlsx', 'pptx']) {
      const row = f.ok(await upload(owner, office(ext), 'Checklist.' + ext));
      assert.equal(row.kind, 'Document');
      assert.equal(row.scanStatus, 'Passed');
    }
  });
  test('chat documents: sending enforces ownership, channel boundaries, permission and combined attachment limit', async () => {
    assert.equal(
      (await f.send(reader, f.teamChannel.id, 'Stolen', { attachmentIds: [file.id] })).status,
      400,
    );
    assert.equal(
      (await f.send(owner, f.otherChannel.id, 'Wrong channel', { attachmentIds: [file.id] }))
        .status,
      400,
    );
    assert.equal(
      (await f.send(owner, f.teamChannel.id, 'Duplicate', { attachmentIds: [file.id, file.id] }))
        .status,
      400,
    );
    message = f.ok(
      await f.send(owner, f.teamChannel.id, 'Safety instructions attached', {
        attachmentIds: [file.id],
      }),
    );
    assert.equal(message.attachments[0].kind, 'Document');
    assert.equal(message.attachments[0].scanStatus, 'Passed');
    assert.equal((await get(reader, file.id)).status, 200);
    assert.equal(
      (
        await uploadDocument(
          context.getApiUrl(),
          owner,
          f.teamChannel.id,
          pdf(),
          'No csrf.pdf',
          false,
        )
      ).status,
      403,
    );
    const restriction = f.ok(
      await owner.request('facility-chat/restrictions', {
        employeeId: 10102,
        channelId: f.teamChannel.id,
        kind: 'ReadOnly',
        reason: 'Readonly document test',
      }),
    );
    assert.equal((await upload(reader, pdf(), 'Blocked.pdf')).status, 403);
    assert.equal((await get(reader, file.id)).status, 200);
    f.ok(
      await owner.request('facility-chat/restrictions/' + restriction.id + '/remove', {
        version: restriction.version,
        reason: 'Restore upload',
      }),
    );
  });
  test('chat documents: signatures, Office package content, oversized and malformed files are rejected', async () => {
    for (const [data, name] of [
      [Buffer.from('Not PDF'), 'Pretend.pdf'],
      [pdf(), 'Old.doc'],
      [office('docx'), 'Wrong.xlsx'],
      [Buffer.alloc(10 * 1024 * 1024 + 1), 'Large.pdf'],
      [office('docx', [['word/vbaProject.bin', 'macro']]), 'Macro.docx'],
      [office('docx', [['../escape.xml', 'x']]), 'Traversal.docx'],
      [office('docx', [['WORD/DOCUMENT.XML', 'duplicate']]), 'Duplicate.docx'],
      [office('docx', [['word/big.xml', Buffer.alloc(11 * 1024 * 1024)]]), 'Expanded.docx'],
      [office('docx', [['word/embeddings/oleObject1.bin', 'object']]), 'Embedded.docx'],
      [
        office('docx', [
          [
            'word/_rels/document.xml.rels',
            '<!DOCTYPE x [<!ENTITY a SYSTEM "file:///c:/Windows/win.ini">]><Relationships>&a;</Relationships>',
          ],
        ]),
        'Entity.docx',
      ],
    ]) {
      assert.equal((await upload(owner, data, name)).status, 400, name);
    }
    const root = resolve('.angular/cache/facility-images-' + process.pid);
    assert.deepEqual(readdirSync(join(root, 'checking')), []);
  });
  test('chat documents: changed stored bytes, expired drafts, quota and access loss cannot bypass checks', async () => {
    const row = f.ok(await upload(owner, pdf('Tamper test'), 'Tamper.pdf')),
      path = resolve(
        '.angular/cache/facility-images-' + process.pid,
        row.id.replaceAll('-', '') + '.document',
      );
    const original = readFileSync(path),
      changed = Buffer.from(original);
    changed[changed.length - 10] ^= 1;
    writeFileSync(path, changed);
    assert.equal((await get(owner, row.id)).status, 404);
    assert.equal(
      (await f.send(owner, f.teamChannel.id, 'Tampered', { attachmentIds: [row.id] })).status,
      404,
    );
    writeFileSync(path, original);
    context.sql(
      'UPDATE "FacilityChatAttachment" SET "CreatedOn"=NOW()-INTERVAL \'25 hours\' WHERE "Id"=\'' +
        row.id +
        "'",
    );
    assert.equal((await get(owner, row.id)).status, 404);
    assert.equal(
      (await f.send(owner, f.teamChannel.id, 'Expired', { attachmentIds: [row.id] })).status,
      400,
    );
    context.sql(
      'UPDATE "FacilityChatAttachment" SET "Size"=52428800 WHERE "Id"=\'' + file.id + "'",
    );
    assert.equal((await upload(owner, pdf(), 'Quota.pdf')).status, 409);
    context.sql(
      'UPDATE "FacilityChatAttachment" SET "Size"=' + file.size + ' WHERE "Id"=\'' + file.id + "'",
    );
    const restriction = f.ok(
      await owner.request('facility-chat/restrictions', {
        employeeId: 10102,
        channelId: f.teamChannel.id,
        kind: 'Suspended',
        reason: 'Suspend download',
      }),
    );
    assert.equal((await get(reader, file.id)).status, 404);
    f.ok(
      await owner.request('facility-chat/restrictions/' + restriction.id + '/remove', {
        version: restriction.version,
        reason: 'Restore download',
      }),
    );
    f.ok(
      await owner.request('facility-chat/messages/' + message.id + '/remove', {
        version: message.version,
        reason: 'Remove document message',
      }),
    );
    assert.equal((await get(owner, file.id)).status, 404);
    assert.equal((await get(reader, file.id)).status, 404);
  });
}
