import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, existsSync, renameSync, mkdirSync, rmdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { chatFixture } from './facility-chat-contracts.mjs';
import { pdf, uploadDocument } from './chat-document-fixture.mjs';
import { isolatedFetch } from './auth-client.mjs';

export async function retentionFixture(context, base = 10600) {
  const f = await chatFixture(context, base),
    [writer, reader] = f.users;
  const old = (ids) =>
    context.sql(
      `UPDATE "FacilityChatMessage" SET "CreatedOn"=now()-interval '40 days' WHERE "Id" IN (${ids.join(',')})`,
    );
  const document = f.ok(
    await uploadDocument(
      context.getApiUrl?.() ?? context.apiUrl,
      writer,
      f.teamChannel.id,
      pdf('Synthetic retention training document'),
      'Inspection record.pdf',
    ),
  );
  let message = f.ok(
    await f.send(writer, f.teamChannel.id, 'OLD_CONTENT_FOR_RETENTION', {
      mentionIds: [base + 2],
      attachmentIds: [document.id],
    }),
  );
  f.ok(
    await writer.request(
      'facility-chat/messages/' + message.id,
      { version: message.version, body: 'REVISED_CONTENT_FOR_RETENTION' },
      'PUT',
    ),
  );
  f.ok(
    await reader.request('facility-chat/messages/' + message.id + '/reaction', {
      emoji: '👍',
      active: true,
    }),
  );
  const pinned = f.ok(await f.send(writer, f.teamChannel.id, 'Pinned inspection reference'));
  f.ok(
    await writer.request('facility-chat/messages/' + pinned.id + '/pin', {
      version: pinned.version,
      active: true,
    }),
  );
  const reported = f.ok(
    await f.send(writer, f.teamChannel.id, 'Reported content retained for review'),
  );
  f.ok(
    await reader.request('facility-chat/messages/' + reported.id + '/report', {
      reason: 'Keep this record for review',
    }),
  );
  const removed = f.ok(await f.send(writer, f.teamChannel.id, 'AUTHOR_REMOVED_OLD_CONTENT'));
  f.ok(
    await writer.request('facility-chat/messages/' + removed.id + '/remove', {
      version: removed.version,
      reason: 'Author withdrew this message',
    }),
  );
  old([message.id, pinned.id, reported.id, removed.id]);
  const reply = f.ok(
    await f.send(reader, f.teamChannel.id, 'Current follow-up', { replyToId: message.id }),
  );
  const dm = f.ok(
    await writer.request('facility-chat/channels/' + f.teamChannel.id + '/direct', {
      employeeId: base + 2,
    }),
  );
  const directMessage = f.ok(await f.send(writer, dm.id, 'PRIVATE_DIRECT_CONTENT'));
  const group = f.ok(
    await writer.request('facility-chat/groups', {
      sourceChannelId: f.teamChannel.id,
      name: 'Private retention training group',
      employeeIds: [base + 2],
      shareHistoryConfirmed: true,
    }),
  );
  const groupMessage = f.ok(await f.send(writer, group.id, 'PRIVATE_GROUP_CONTENT'));
  old([directMessage.id, groupMessage.id]);
  return {
    ...f,
    writer,
    reader,
    old,
    document,
    message,
    pinned,
    reported,
    removed,
    reply,
    dm,
    directMessage,
    group,
    groupMessage,
  };
}
export function registerChatRetentionTests(context) {
  let f, rule;
  const source = () => f.teamChannel.id;
  const config = async (extra = {}, id = source()) => {
    const view = f
      .ok(await context.request('facility-chat/retention'))
      .channels.find((c) => c.id === id);
    return context.request(
      'facility-chat/retention/' + id + '/policy',
      {
        version: view?.policy.version ?? 0,
        enabled: true,
        days: 30,
        includePrivate: false,
        reason: 'Reviewed test retention settings',
        ...extra,
      },
      'PUT',
    );
  };
  const preview = async (id = source()) =>
    f.ok(await context.request('facility-chat/retention/' + id + '/preview', {}));
  const apply = (p, extra = {}, id = source(), client = context) =>
    client.request('facility-chat/retention/' + id + '/apply', {
      token: p.token,
      confirmed: true,
      confirmation: 'REMOVE CONTENT',
      reason: 'Reviewed training cleanup',
      ...extra,
    });
  test('chat retention: defaults preserve content, only administrators configure, and previews reveal counts only', async () => {
    f = await retentionFixture(context);
    context.sql(
      readFileSync(
        resolve(
          '../../CorporateSafetyMeeting.API/CorporateSafetyMeeting.API/Database/015-chat-retention.sql',
        ),
        'utf8',
      ),
    );
    const overview = f.ok(await context.request('facility-chat/retention'));
    assert.equal(overview.channels.find((c) => c.id === source()).policy.enabled, false);
    assert.equal(
      (await context.request('facility-chat/retention/' + source() + '/preview', {})).status,
      409,
    );
    for (const user of f.users) {
      assert.equal((await user.request('facility-chat/retention')).status, 403);
      assert.equal(
        (
          await user.request(
            'facility-chat/retention/' + source() + '/policy',
            { version: 0, enabled: true, days: 30, reason: 'No access' },
            'PUT',
          )
        ).status,
        403,
      );
    }
    assert.equal((await config({ days: 0 })).status, 400);
    assert.equal((await config({ days: 3651 })).status, 400);
    assert.equal((await config({}, f.group.id)).status, 404);
    rule = f.ok(await config());
    assert.equal((await config({ version: 0 })).status, 409);
    const counts = () =>
      context.sql(
        `SELECT (SELECT count(*) FROM "FacilityChatRetentionRun")::text||':'||(SELECT count(*) FROM "FacilityAudit")::text`,
      );
    const before = counts(),
      p = await preview();
    assert.equal(counts(), before);
    assert.equal(p.batch.messages, 2);
    assert.equal(p.batch.documents, 1);
    assert.equal(p.batch.revisions, 2);
    assert.equal(p.protected, 2);
    assert.equal(p.pinned, 1);
    assert.equal(p.reported, 1);
    assert.equal(p.batch.privateMessages, 0);
    for (const secret of [
      'OLD_CONTENT_FOR_RETENTION',
      'PRIVATE_DIRECT_CONTENT',
      'PRIVATE_GROUP_CONTENT',
      'Inspection record.pdf',
      'Mira Facility',
      'Private retention training group',
    ])
      assert.ok(!JSON.stringify(p).includes(secret));
    assert.equal((await apply(p, { confirmed: false })).status, 400);
    assert.equal((await apply(p, { confirmation: 'delete' })).status, 400);
    assert.equal((await apply(p, { token: p.token + 'tampered' })).status, 400);
    assert.equal(
      (
        await context.request(
          'facility-chat/retention/' + source() + '/apply',
          { token: p.token, confirmed: true, confirmation: 'REMOVE CONTENT', reason: 'No CSRF' },
          'POST',
          { csrf: false },
        )
      ).status,
      403,
    );
  });
  test('chat retention: preview actor, policy version, protected content and related-row changes are rechecked', async () => {
    let p = await preview();
    f.ok(
      await f.reader.request('facility-chat/messages/' + f.message.id + '/reaction', {
        emoji: '👀',
        active: true,
      }),
    );
    assert.equal((await apply(p)).status, 409);
    p = await preview();
    rule = f.ok(await config({ days: 31 }));
    assert.equal((await apply(p)).status, 409);
    p = await preview();
    f.ok(
      await f.writer.request('facility-chat/messages/' + f.message.id + '/pin', {
        version: 2,
        active: true,
      }),
    );
    assert.equal((await apply(p)).status, 409);
    f.ok(
      await f.writer.request('facility-chat/messages/' + f.message.id + '/pin', {
        version: 3,
        active: false,
      }),
    );
    p = await preview();
    assert.equal((await apply(p, {}, source(), f.users[2])).status, 403);
    assert.equal((await apply(p, {}, f.news.id)).status, 403);
    assert.equal(
      context.sql(`SELECT "Body" FROM "FacilityChatMessage" WHERE "Id"=${f.message.id}`).trim(),
      'REVISED_CONTENT_FOR_RETENTION',
    );
  });
  test('chat retention: audit failure rolls back content and file queue; committed cleanup preserves replies and audit metadata', async () => {
    const p = await preview(),
      filePath = resolve(
        '.angular/cache/facility-images-' + process.pid,
        f.document.id.replaceAll('-', '') + '.document',
      );
    assert.ok(existsSync(filePath));
    context.sql(
      `ALTER TABLE "FacilityAudit" ADD CONSTRAINT "test_retention_audit_failure" CHECK("Action"<>'ChatRetentionApplied') NOT VALID`,
    );
    try {
      assert.equal((await apply(p)).status, 400);
      assert.equal(
        context
          .sql(
            `SELECT count(*) FROM "FacilityChatRetentionRun" WHERE "SourceChannelId"=${source()}`,
          )
          .trim(),
        '0',
      );
      assert.equal(
        context
          .sql(`SELECT count(*) FROM "FacilityChatFileDeletion" WHERE "Id"='${f.document.id}'`)
          .trim(),
        '0',
      );
      assert.ok(existsSync(filePath));
      assert.equal(
        (await f.messages(f.reader, source())).messages.find((m) => m.id === f.message.id).body,
        'REVISED_CONTENT_FOR_RETENTION',
      );
    } finally {
      context.sql('ALTER TABLE "FacilityAudit" DROP CONSTRAINT "test_retention_audit_failure"');
    }
    const run = f.ok(await apply(p));
    assert.equal(run.messages, 2);
    assert.equal(f.ok(await apply(p)).id, run.id);
    assert.ok(!existsSync(filePath));
    const messages = await f.messages(f.reader, source()),
      row = messages.messages.find((m) => m.id === f.message.id),
      reply = messages.messages.find((m) => m.id === f.reply.id);
    assert.equal(row.body, '');
    assert.ok(row.purgedOn);
    assert.equal(row.deleted, true);
    assert.deepEqual(row.attachments, []);
    assert.deepEqual(row.reactions, []);
    assert.equal(reply.body, 'Current follow-up');
    assert.equal(reply.parent.body, 'Removed by retention policy');
    assert.equal(
      context
        .sql(
          `SELECT count(*) FROM "FacilityChatRevision" WHERE "MessageId" IN (${f.message.id},${f.removed.id})`,
        )
        .trim(),
      '0',
    );
    assert.equal(
      context
        .sql(`SELECT count(*) FROM "FacilityChatNotice" WHERE "MessageId"=${f.message.id}`)
        .trim(),
      '0',
    );
    assert.equal(
      (
        await isolatedFetch(context.getApiUrl() + '/api/facility-chat/documents/' + f.document.id, {
          headers: f.reader.headers(),
        })
      ).status,
      404,
    );
    assert.equal((await f.messages(f.reader, f.dm.id)).messages[0].body, 'PRIVATE_DIRECT_CONTENT');
    assert.equal(
      (await f.messages(f.reader, f.group.id)).messages[0].body,
      'PRIVATE_GROUP_CONTENT',
    );
    assert.ok(messages.messages.find((m) => m.id === f.pinned.id).body);
    assert.ok(messages.messages.find((m) => m.id === f.reported.id).body);
    const history = f.ok(await context.request('facility-chat/retention/' + source() + '/history'));
    assert.equal(history.length, 1);
    assert.equal(history[0].pendingFiles, 0);
  });
  test('chat retention: private scope is explicit and reported or acknowledgement-required messages remain protected', async () => {
    f.ok(await config({ includePrivate: true }));
    const p = await preview();
    assert.equal(p.batch.privateMessages, 2);
    assert.equal(p.batch.messages, 2);
    f.ok(await apply(p));
    assert.equal((await f.messages(f.reader, f.dm.id)).messages[0].body, '');
    assert.ok((await f.messages(f.reader, f.group.id)).messages[0].purgedOn);
    const report = f.ok(
      await f.writer.request('facility-chat/channels/' + source() + '/moderation'),
    ).reports[0];
    f.ok(
      await f.writer.request('facility-chat/reports/' + report.id + '/resolve', {
        version: report.version,
        reason: 'Review completed; preserve evidence',
        removeMessage: false,
      }),
    );
    assert.equal((await preview()).reported, 1);
    const audience = f.ok(
      await f.writer.request('facility-chat/channels/' + f.news.id + '/audience'),
    );
    const announcement = f.ok(
      await f.send(f.writer, f.news.id, 'Required safety acknowledgement', {
        requiresAcknowledgement: true,
        audienceToken: audience.token,
      }),
    );
    f.old([announcement.id]);
    f.ok(await config({}, f.news.id));
    const n = await preview(f.news.id);
    assert.equal(n.batch.messages, 0);
    assert.equal(n.acknowledgements, 1);
    assert.equal(n.token, null);
  });
  test('chat retention: unavailable file deletion is queued and retry removes only committed unreferenced files', async () => {
    const document = f.ok(
      await uploadDocument(context.getApiUrl(), f.writer, source(), pdf(), 'Retry storage.pdf'),
    );
    const m = f.ok(
      await f.send(f.writer, source(), 'Remove after reviewed retention', {
        attachmentIds: [document.id],
      }),
    );
    f.old([m.id]);
    const savedRow = context
      .sql(`SELECT row_to_json(a) FROM "FacilityChatAttachment" a WHERE "Id"='${document.id}'`)
      .trim();
    const folder = resolve('.angular/cache/facility-images-' + process.pid),
      path = join(folder, document.id.replaceAll('-', '') + '.document'),
      held = path + '.test-held';
    assert.ok(path.startsWith(folder));
    renameSync(path, held);
    mkdirSync(path);
    try {
      const run = f.ok(await apply(await preview()));
      const history = f.ok(
        await context.request('facility-chat/retention/' + source() + '/history'),
      );
      assert.equal(history.find((r) => r.id === run.id).pendingFiles, 1);
      assert.equal(
        context
          .sql(`SELECT "Error" FROM "FacilityChatFileDeletion" WHERE "Id"='${document.id}'`)
          .trim(),
        'StorageUnavailable',
      );
      assert.equal(
        (
          await isolatedFetch(context.getApiUrl() + '/api/facility-chat/documents/' + document.id, {
            headers: f.writer.headers(),
          })
        ).status,
        404,
      );
    } finally {
      rmdirSync(path);
      renameSync(held, path);
    }
    context.sql(
      `INSERT INTO "FacilityChatAttachment" SELECT * FROM json_populate_record(NULL::"FacilityChatAttachment",'${savedRow.replaceAll("'", "''")}')`,
    );
    f.ok(await context.request('facility-chat/retention/files/retry', {}));
    assert.ok(existsSync(path));
    assert.equal(
      context
        .sql(`SELECT "Error" FROM "FacilityChatFileDeletion" WHERE "Id"='${document.id}'`)
        .trim(),
      'AttachmentStillReferenced',
    );
    context.sql(`DELETE FROM "FacilityChatAttachment" WHERE "Id"='${document.id}'`);
    f.ok(await context.request('facility-chat/retention/files/retry', {}));
    assert.ok(!existsSync(path));
    assert.equal(
      context
        .sql(
          `SELECT count(*) FROM "FacilityChatFileDeletion" WHERE "Id"='${document.id}' AND "CompletedOn" IS NOT NULL`,
        )
        .trim(),
      '1',
    );
  });
  test('chat retention: batches are bounded to 500 and repeating an approved run cannot delete the next batch', async () => {
    const channel = await f.channel('Batch retention training', f.team.id, f.member.id);
    context.sql(
      `INSERT INTO "FacilityChatMessage" ("ChannelId","SenderId","ClientId","Body","CreatedOn") SELECT ${channel.id},10601,md5('retention-batch-'||i::text)::uuid,'Synthetic old message '||i::text,now()-interval '45 days'+i*interval '1 second' FROM generate_series(1,501) AS i`,
    );
    f.ok(await config({}, channel.id));
    const p = await preview(channel.id);
    assert.equal(p.eligible, 501);
    assert.equal(p.batch.messages, 500);
    assert.equal(p.hasMore, true);
    const r = f.ok(await apply(p, {}, channel.id));
    assert.equal(f.ok(await apply(p, {}, channel.id)).id, r.id);
    const next = await preview(channel.id);
    assert.equal(next.eligible, 1);
    assert.equal(next.hasMore, false);
    f.ok(await apply(next, {}, channel.id));
    assert.equal((await preview(channel.id)).eligible, 0);
  });
}
