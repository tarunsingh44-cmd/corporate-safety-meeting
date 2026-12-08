import assert from 'node:assert/strict';
import { isolatedFetch } from './auth-client.mjs';
import { parseAttendanceCsv } from './attendance-report-contracts.mjs';
import { test } from 'node:test';
import { facilityFixture } from './facility-fixture.mjs';
import { meetingReportFixture } from './meeting-report-fixture.mjs';
export function registerFacilityIntegrationTests(context) {
  const { request, sql, createSeries, createSchedule } = context;
  const ok = (r) => {
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body.data;
  };
  let f, person, series, meeting, otherSite;
  const options = async () => ok(await request('facility-integration/options'));
  const employee = async () => ok(await request('employees/' + person.employeeId));
  const currentSeries = async () => ok(await request('MeetingSeries/' + series.meetingSeriesId));
  const occurrence = (s, code, day = '2027-12-02') =>
    request('MeetingOccurrence', {
      meetingSeriesId: s.meetingSeriesId,
      meetingCode: code,
      occurrenceDate: day,
      scheduledStartDateTime: day + 'T09:00:00',
      scheduledEndDateTime: day + 'T10:00:00',
      meetingStatusId: 82,
    });
  test('facility integration: employee assignment changes are atomic, versioned and retain history', async () => {
    f = await facilityFixture(context, 9500);
    const opts = await options();
    person = ok(
      await request('employees', {
        employeeCode: 'FI-PERSON',
        employeeName: 'Facility person',
        email: 'fi@example.invalid',
        department: 'Legacy label',
        plant: 'Legacy plant',
        primaryFacilityId: f.team.id,
        facilityVersion: opts.structureVersion,
      }),
    );
    assert.equal(person.primaryFacilityId, f.team.id);
    assert.match(person.primaryFacilityPath, /Packaging/);
    assert.deepEqual(person.facilityIds, [f.team.id]);
    assert.equal(person.department, 'Legacy label');
    assert.equal(person.plant, 'Legacy plant');
    assert.equal(
      (
        await request(
          'employees/' + person.employeeId,
          {
            ...person,
            employeeName: 'Should roll back',
            primaryFacilityId: f.other.id,
            facilityVersion: opts.structureVersion,
          },
          'PUT',
        )
      ).status,
      409,
    );
    assert.equal((await employee()).employeeName, 'Facility person');
    let fresh = await employee();
    person = ok(
      await request(
        'employees/' + person.employeeId,
        { ...fresh, primaryFacilityId: f.other.id },
        'PUT',
      ),
    );
    assert.deepEqual(person.facilityIds, [f.other.id]);
    assert.equal(
      sql(
        'SELECT count(*) FROM "EmployeeFacilityAssignment" WHERE "EmployeeId"=' +
          person.employeeId +
          ' AND NOT "Active" AND "EndedOn" IS NOT NULL',
      ),
      '1',
    );
    const oldClient = {
      employeeName: 'Old client edit',
      employeeCode: person.employeeCode,
      email: person.email,
      version: person.version,
    };
    person = ok(await request('employees/' + person.employeeId, oldClient, 'PUT'));
    assert.equal(person.primaryFacilityId, f.other.id);
    person = ok(
      await request(
        'employees/' + person.employeeId,
        { ...person, primaryFacilityId: f.team.id, keepPreviousFacility: true },
        'PUT',
      ),
    );
    assert.equal(person.primaryFacilityId, f.team.id);
    assert.deepEqual([...person.facilityIds].sort(), [f.team.id, f.other.id].sort());
    person = ok(
      await request(
        'employees/' + person.employeeId,
        { ...person, primaryFacilityId: f.other.id },
        'PUT',
      ),
    );
    assert.deepEqual(person.facilityIds, [f.other.id]);
    const count = sql('SELECT count(*) FROM "Employees"');
    assert.equal(
      (
        await request('employees', {
          employeeName: 'Invalid facility',
          employeeCode: 'FI-BAD',
          email: 'bad@example.invalid',
          primaryFacilityId: 9999999,
          facilityVersion: (await options()).structureVersion,
        })
      ).status,
      400,
    );
    assert.equal(sql('SELECT count(*) FROM "Employees"'), count);
    assert.equal(
      (await f.users[0].request('employees/' + person.employeeId, person, 'PUT')).status,
      403,
    );
    assert.equal((await f.users[0].request('facility-integration/options')).status, 403);
  });
  test('facility integration: meeting creation snapshots hierarchy and series edits affect only future meetings', async () => {
    const opts = await options();
    series = await createSeries({
      department: 'Packaging',
      facilityId: f.team.id,
      facilityVersion: opts.structureVersion,
      isRecurring: 'N',
    });
    assert.equal(series.facilityId, f.team.id);
    assert.match(series.version, /^\d+$/);
    meeting = ok(await occurrence(series, 'FI-FIRST'));
    assert.equal(meeting.facilityId, f.team.id);
    assert.ok(meeting.facilityAncestorIds.includes(f.site.id));
    assert.match(meeting.facilityPath, /North Plant.*Packaging/);
    const oldVersion = series.version;
    ok(
      await request(
        'MeetingSeries/' + series.meetingSeriesId,
        { ...series, facilityId: f.other.id },
        'PUT',
      ),
    );
    assert.equal((await currentSeries()).facilityId, f.other.id);
    assert.equal(
      (
        await request(
          'MeetingSeries/' + series.meetingSeriesId,
          { ...series, title: 'Stale edit', version: oldVersion },
          'PUT',
        )
      ).status,
      409,
    );
    const oldMeeting = ok(await request('MeetingOccurrence/' + meeting.meetingOccurrenceId));
    assert.equal(oldMeeting.facilityId, f.team.id);
    const second = ok(await occurrence(series, 'FI-SECOND', '2027-12-03'));
    assert.equal(second.facilityId, f.other.id);
    const fresh = await currentSeries();
    ok(
      await request(
        'MeetingSeries/' + series.meetingSeriesId,
        {
          meetingCodePrefix: fresh.meetingCodePrefix,
          title: 'Legacy update',
          meetingModeId: 11,
          meetingTypeId: 21,
          isRecurring: 'N',
          isActive: 'Y',
        },
        'PUT',
      ),
    );
    assert.equal((await currentSeries()).facilityId, f.other.id);
    otherSite = await f.node('FI-SOUTH', 'South Plant', f.types[1].id, f.root.id);
    const team = (await f.page()).facilities.find((x) => x.id === f.team.id);
    ok(
      await request(
        'facilities/' + team.id,
        {
          ...team,
          parentId: otherSite.id,
          name: 'Renamed team',
          structureVersion: (await options()).structureVersion,
        },
        'PUT',
      ),
    );
    const retained = ok(await request('MeetingOccurrence/' + meeting.meetingOccurrenceId));
    assert.deepEqual(retained.facilityAncestorIds, meeting.facilityAncestorIds);
    assert.equal(retained.facilityPath, meeting.facilityPath);
    assert.equal(
      ok(await request('MeetingInsights?from=2027-12-02&to=2027-12-02&facilityId=' + f.site.id))
        .totalMeetings,
      1,
    );
    assert.equal(
      ok(await request('MeetingInsights?from=2027-12-02&to=2027-12-02&facilityId=' + otherSite.id))
        .totalMeetings,
      0,
    );
    assert.equal(
      ok(
        await request(
          'MeetingInsights?from=2027-12-02&to=2027-12-02&facilityId=' +
            f.site.id +
            '&includeDescendants=false',
        ),
      ).totalMeetings,
      0,
    );
  });
  test('facility integration: generated meetings inherit facilities and archived branches block new creation', async () => {
    const parent = await createSeries({
      facilityId: f.other.id,
      facilityVersion: (await options()).structureVersion,
      isRecurring: 'Y',
    });
    await createSchedule({ meetingSeriesId: parent.meetingSeriesId, startDate: '2027-12-10' });
    ok(
      await request('MeetingRecurrence', {
        meetingSeriesId: parent.meetingSeriesId,
        recurrenceFrequencyId: 71,
        repeatInterval: 1,
        recurrenceEndType: 'Occurrences',
        totalOccurrences: 2,
      }),
    );
    assert.equal(
      ok(await request('MeetingOccurrence/generate/' + parent.meetingSeriesId, undefined, 'POST')),
      2,
    );
    const rows = ok(await request('MeetingOccurrence')).filter(
      (m) => m.meetingSeriesId === parent.meetingSeriesId,
    );
    assert.equal(rows.length, 2);
    assert.ok(
      rows.every((m) => m.facilityId === f.other.id && m.facilityPath.endsWith('Maintenance')),
    );
    let branch = (await f.page()).facilities.find((x) => x.id === f.other.id);
    ok(
      await request('facilities/' + branch.id + '/status', {
        version: branch.version,
        active: false,
        structureVersion: (await options()).structureVersion,
      }),
    );
    const fresh = await currentSeries();
    ok(
      await request(
        'MeetingSeries/' + series.meetingSeriesId,
        { ...fresh, title: 'Allowed metadata edit' },
        'PUT',
      ),
    );
    assert.equal((await occurrence(series, 'FI-ARCHIVED', '2027-12-11')).status, 400);
    branch = (await f.page()).facilities.find((x) => x.id === f.other.id);
    ok(
      await request('facilities/' + branch.id + '/status', {
        version: branch.version,
        active: true,
        structureVersion: (await options()).structureVersion,
      }),
    );
  });
  test('facility integration: legacy meeting mapping needs explicit review and rejects stale previews atomically', async () => {
    const duplicate = await f.node('FI-MATCH', 'Maintenance', f.types[2].id, otherSite.id);
    const a = await createSeries({ department: 'Maintenance' }),
      b = await createSeries({ department: 'Other' });
    const ma = ok(await occurrence(a, 'FI-LEGACY-A', '2027-12-15')),
      mb = ok(await occurrence(b, 'FI-LEGACY-B', '2027-12-16'));
    const preview = async () => ok(await request('facility-integration/meeting-mapping'));
    let p = await preview(),
      ra = p.rows.find((r) => r.meetingSeriesId === a.meetingSeriesId),
      rb = p.rows.find((r) => r.meetingSeriesId === b.meetingSeriesId);
    assert.equal(ra.matches.length, 2);
    assert.equal(ra.facilityId, null);
    const row = (r, id, include = true) => ({
      meetingSeriesId: r.meetingSeriesId,
      facilityId: id,
      token: r.token,
      includeExistingMeetings: include,
    });
    sql(
      'UPDATE "MeetingOccurrence" SET "PhysicalLocation"=\'Updated room\' WHERE "MeetingOccurrenceId"=' +
        mb.meetingOccurrenceId,
    );
    assert.equal(
      (
        await request('facility-integration/meeting-mapping', {
          structureVersion: p.structureVersion,
          rows: [row(ra, f.other.id), row(rb, duplicate.id)],
        })
      ).status,
      409,
    );
    assert.equal(ok(await request('MeetingSeries/' + a.meetingSeriesId)).facilityId, null);
    p = await preview();
    ra = p.rows.find((r) => r.meetingSeriesId === a.meetingSeriesId);
    rb = p.rows.find((r) => r.meetingSeriesId === b.meetingSeriesId);
    assert.deepEqual(
      ok(
        await request('facility-integration/meeting-mapping', {
          structureVersion: p.structureVersion,
          rows: [row(ra, f.other.id, false), row(rb, duplicate.id)],
        }),
      ),
      { series: 2, meetings: 1 },
    );
    assert.equal(ok(await request('MeetingOccurrence/' + ma.meetingOccurrenceId)).facilityId, null);
    assert.equal(
      ok(await request('MeetingOccurrence/' + mb.meetingOccurrenceId)).physicalLocation,
      'Updated room',
    );
    p = await preview();
    ra = p.rows.find((r) => r.meetingSeriesId === a.meetingSeriesId);
    assert.equal(
      (
        await request('facility-integration/meeting-mapping', {
          structureVersion: p.structureVersion,
          rows: [row(ra, duplicate.id)],
        })
      ).status,
      409,
    );
    ok(
      await request('facility-integration/meeting-mapping', {
        structureVersion: p.structureVersion,
        rows: [row(ra, f.other.id)],
      }),
    );
    assert.equal(
      ok(await request('MeetingOccurrence/' + ma.meetingOccurrenceId)).facilityId,
      f.other.id,
    );
    assert.equal((await f.users[0].request('facility-integration/meeting-mapping')).status, 403);
    assert.equal(
      (
        await f.users[0].request('facility-integration/meeting-mapping', {
          structureVersion: p.structureVersion,
          rows: [row(ra, f.other.id)],
        })
      ).status,
      403,
    );
    assert.equal(
      (await context.authClient().request('facility-integration/meeting-mapping')).status,
      401,
    );
  });
  test('facility integration: participant filtering uses current primary and additional assignments without granting meeting access', async () => {
    await f.assign(9501, f.team.id);
    await f.assign(9502, f.other.id);
    await f.assign(9501, f.other.id, false);
    const ids = (path) =>
      request(path)
        .then(ok)
        .then((rows) => rows.map((e) => e.employeeId));
    assert.ok((await ids('MeetingLookup/employees?facilityId=' + f.site.id)).includes(9501));
    assert.ok((await ids('MeetingLookup/employees?facilityId=' + otherSite.id)).includes(9501));
    assert.ok(
      !(
        await ids('MeetingLookup/employees?facilityId=' + f.site.id + '&includeDescendants=false')
      ).includes(9501),
    );
    assert.ok(!(await ids('MeetingLookup/employees?facilityId=' + otherSite.id)).includes(9502));
    assert.equal((await request('MeetingLookup/employees?facilityId=999999')).status, 400);
    assert.equal(
      (await f.users[0].request('MeetingOccurrence/' + meeting.meetingOccurrenceId)).status,
      404,
    );
    assert.equal(
      sql(
        'SELECT count(*) FROM "MeetingParticipant" WHERE "MeetingOccurrenceId"=' +
          meeting.meetingOccurrenceId,
      ),
      '0',
    );
  });
  test('facility integration: report exports retain recorded paths and insight filters preserve ownership and all queues', async () => {
    const r = await meetingReportFixture(context, 9600);
    let p = ok(await request('facility-integration/meeting-mapping'));
    const seriesId = Number(
      sql('SELECT "MeetingSeriesId" FROM "MeetingOccurrence" WHERE "MeetingOccurrenceId"=' + r.id),
    );
    const row = p.rows.find((x) => x.meetingSeriesId === seriesId);
    ok(
      await request('facility-integration/meeting-mapping', {
        structureVersion: p.structureVersion,
        rows: [
          {
            meetingSeriesId: seriesId,
            facilityId: f.team.id,
            token: row.token,
            includeExistingMeetings: true,
          },
        ],
      }),
    );
    ok(await r.member.request('MeetingOccurrence/EndMeeting', { meetingOccurrenceId: r.id }));
    sql(
      'INSERT INTO "MeetingAttendance" ("MeetingOccurrenceId","EmployeeId","AttendanceStatusId","DurationMinutes") VALUES(' +
        r.id +
        ',9602,111,5)',
    );
    const base = 'MeetingInsights?from=2027-12-01&to=2027-12-01';
    const match = ok(await r.owner.request(base + '&facilityId=' + otherSite.id));
    assert.equal(match.totalMeetings, 1);
    assert.equal(match.overdueCount, 1);
    assert.equal(match.pendingCount, 1);
    assert.equal(match.attendance[0].recorded, 1);
    const miss = ok(await r.owner.request(base + '&facilityId=' + f.site.id));
    assert.equal(miss.totalMeetings, 0);
    assert.equal(miss.overdueCount, 0);
    assert.equal(miss.pendingCount, 0);
    assert.equal(miss.attendance[0].recorded, 0);
    const outsider = ok(await r.outsider.request(base + '&facilityId=' + otherSite.id));
    assert.equal(outsider.totalMeetings, 0);
    assert.deepEqual(outsider.facilities, []);
    assert.equal(ok(await r.owner.request(base + '&unassigned=true')).totalMeetings, 0);
    assert.equal(
      (await r.owner.request(base + '&facilityId=' + f.team.id + '&unassigned=true')).status,
      400,
    );
    const report = ok(await r.owner.request('MeetingReports/' + r.id));
    assert.equal(report.facilityId, f.team.id);
    assert.match(report.facilityPath, /South Plant.*Renamed team/);
    const attendance = ok(await r.owner.request('AttendanceReports/' + r.id));
    assert.equal(attendance.facilityPath, report.facilityPath);
    const html = await isolatedFetch(
      context.apiUrl() + '/api/MeetingReports/' + r.id + '/summary.html',
      { headers: r.owner.headers() },
    );
    assert.equal(html.status, 200);
    assert.ok((await html.text()).includes(report.facilityPath));
    for (const endpoint of [
      'MeetingReports/' + r.id + '/actions.csv',
      'AttendanceReports/' + r.id + '/people.csv',
    ]) {
      const csv = await isolatedFetch(context.apiUrl() + '/api/' + endpoint, {
        headers: r.owner.headers(),
      });
      assert.equal(csv.status, 200);
      const rows = parseAttendanceCsv(await csv.text()).rows;
      assert.ok(rows.length);
      assert.equal(rows[0]['Recorded facility'], report.facilityPath);
      assert.equal(rows[0]['Facility ID'], String(f.team.id));
    }
    assert.equal((await r.outsider.request('MeetingReports/' + r.id)).status, 404);
  });
}
