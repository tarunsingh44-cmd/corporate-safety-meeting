import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mediaBrowser } from './media-browser.mjs';
import { verifyWebRtcProxy } from './verify-webrtc-proxy.mjs';
import { facilityFixture } from './facility-fixture.mjs';

export async function verifyFacilityIntegration(context) {
  return verifyWebRtcProxy(context, async (c) => {
    const f = await facilityFixture(c, 9700),
      ok = f.ok;
    await f.assign(9701, f.team.id);
    await f.assign(9702, f.other.id);
    const legacy = await c.createSeries({ title: 'Legacy team briefing', department: 'Packaging' });
    const oldMeeting = ok(
      await c.request('MeetingOccurrence', {
        meetingSeriesId: legacy.meetingSeriesId,
        meetingCode: 'FI-BROWSER-OLD',
        occurrenceDate: '2026-11-25',
        scheduledStartDateTime: '2026-11-25T09:00:00',
        scheduledEndDateTime: '2026-11-25T10:00:00',
        meetingStatusId: 82,
      }),
    );
    const b = await mediaBrowser(c.apiUrl, 'facility-integration', c.browserOptions);
    const visit = (route) => b.send('Page.navigate', { url: b.appUrl + route });
    const select = async (id, value) => {
      const expression = 'document.getElementById(' + JSON.stringify(id) + ')';
      await b.waitFor(
        '!!(' +
          expression +
          ') && Array.from((' +
          expression +
          ").options).some(o=>o.value.split(':').pop().trim()===" +
          JSON.stringify(String(value)) +
          ')',
      );
      await b.evaluate(
        '(()=>{const e=' +
          expression +
          ";e.value=Array.from(e.options).find(o=>o.value.split(':').pop().trim()===" +
          JSON.stringify(String(value)) +
          ").value;e.dispatchEvent(new Event('change',{bubbles:true}));})()",
      );
    };
    const capture = async (name, selector) => {
      const clip = await b.evaluate(
        '(()=>{const r=document.querySelector(' +
          JSON.stringify(selector) +
          ').getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1};})()',
      );
      const result = await b.send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: true,
        clip,
      });
      const { writeFile } = await import('node:fs/promises');
      await writeFile('.angular/cache/' + name, Buffer.from(result.data, 'base64'));
    };
    try {
      await visit('employees');
      await b.input('username', c.credentials.username);
      await b.input('password', c.credentials.password);
      await b.click('Sign in');
      await b.waitFor("!!document.querySelector('.directory-table')");
      await b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
      await b.click('Add employee');
      await b.input('employee-name', 'Taylor Morgan');
      await b.input('employee-code', 'FI-BROWSER');
      await b.input('employee-email', 'taylor@example.invalid');
      await select('employee-facility', f.team.id);
      await capture('facility-employee-editor.png', '.employee-editor .form-grid');
      await b.click('Save employee');
      await b.waitFor(
        "!document.querySelector('.employee-editor') && document.body.innerText.includes('Taylor Morgan')",
      );
      let person = ok(await c.request('employees')).find((e) => e.employeeCode === 'FI-BROWSER');
      assert.equal(person.primaryFacilityId, f.team.id);
      await b.evaluate(
        "Array.from(document.querySelectorAll('.directory-table tbody tr')).find(r=>r.textContent.includes('FI-BROWSER')).querySelector('button').click()",
      );
      await select('employee-facility', f.other.id);
      await b.waitFor('!!document.querySelector(\'input[name="keepPreviousFacility"]\')');
      assert.equal(
        await b.evaluate('document.querySelector(\'input[name="keepPreviousFacility"]\').checked'),
        false,
      );
      await b.click('Save employee');
      await b.waitFor("!document.querySelector('.employee-editor')");
      person = ok(await c.request('employees/' + person.employeeId));
      assert.deepEqual(person.facilityIds, [f.other.id]);
      await visit('meetings');
      await b.waitFor("!!document.querySelector('.table-container')");
      await b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
      await b.click('+ Create Meeting');
      await b.input('series-code', 'FIBROWSER');
      await b.input('series-title', 'Packaging safety briefing');
      await select('series-type', 21);
      await select('series-mode', 11);
      await select('series-facility', f.team.id);
      await capture('facility-meeting-series.png', '.form-container');
      await b.click('Save Meeting');
      await b.waitFor(
        "!document.querySelector('#series-facility') && document.body.innerText.includes('Packaging safety briefing')",
      );
      const series = ok(await c.request('MeetingSeries')).find(
        (s) => s.title === 'Packaging safety briefing',
      );
      assert.equal(series.facilityId, f.team.id);
      const meeting = ok(
        await c.request('MeetingOccurrence', {
          meetingSeriesId: series.meetingSeriesId,
          meetingCode: 'FI-BROWSER-NEW',
          occurrenceDate: '2026-11-25',
          scheduledStartDateTime: '2026-11-25T11:00:00',
          scheduledEndDateTime: '2026-11-25T12:00:00',
          meetingStatusId: 82,
        }),
      );
      await visit('participants?occurrenceId=' + meeting.meetingOccurrenceId);
      await b.click('+ Add participant');
      await select('participant-facility', f.team.id);
      await b.waitFor("document.querySelector('#participant-employee')?.options.length===2");
      await select('participant-employee', 9701);
      await select('participant-role', 92);
      await select('participant-invitation', 101);
      await capture('facility-participant-filter.png', '.form-container');
      await b.click('Save participant');
      await b.waitFor(
        "!document.querySelector('#participant-role') && document.body.innerText.includes('Mira Facility')",
      );
      assert.equal(
        ok(await c.request('MeetingParticipant/occurrence/' + meeting.meetingOccurrenceId)).length,
        1,
      );
      await visit('facilities');
      await b.click('Meetings');
      await b.click('Preview meeting mapping');
      await b.waitFor("document.body.innerText.includes('Legacy team briefing')");
      const row =
        "Array.from(document.querySelectorAll('tbody tr')).find(r=>r.textContent.includes('Legacy team briefing'))";
      await b.evaluate('(' + row + ').querySelector(\'input[type="checkbox"]\').click()');
      await b.evaluate('(' + row + ').querySelectorAll(\'input[type="checkbox"]\')[1].click()');
      await b.screenshot('facility-meeting-mapping.png');
      await b.click('Apply reviewed meeting mapping');
      await b.waitFor(
        "document.querySelector('.alert-success')?.textContent.includes('1 existing meetings mapped')",
      );
      assert.equal(
        ok(await c.request('MeetingOccurrence/' + oldMeeting.meetingOccurrenceId)).facilityId,
        f.team.id,
      );
      await visit('insights');
      await b.waitFor(
        '!!document.querySelector(\'#insights-facility option[value="' + f.site.id + '"]\')',
      );
      await select('insights-facility', f.site.id);
      await b.click('Apply filters');
      await b.waitFor("document.querySelector('.stats strong')?.textContent==='2'");
      await b.screenshot('facility-insights.png');
      await visit('meeting-details/' + oldMeeting.meetingOccurrenceId);
      await b.waitFor("document.body.innerText.includes('Legacy team briefing')");
      await b.evaluate("document.querySelector('.meeting-metadata').open=true");
      await b.waitFor(
        "document.body.innerText.includes('Training company / North Plant / Packaging')",
      );
      await visit('employees');
      await b.send('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 1,
        mobile: true,
      });
      await b.waitFor("!!document.querySelector('.directory-table')");
      assert.ok(
        await b.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'),
        'Employee page fits mobile viewport',
      );
      await b.screenshot('facility-employees-mobile.png');
      assert.deepEqual(b.errors, []);
      console.log(
        'Verified employee transfer, series facility, participant filter, reviewed mapping and insights in Chrome; captured 6 manual screenshots.',
      );
    } catch (error) {
      await b.screenshot('facility-integration-failure.png');
      throw error;
    } finally {
      await b.close();
    }
  });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise((r) => probe.close(r));
  const child = spawn(
    process.execPath,
    [
      '--test',
      '--test-name-pattern=browser facility integration workflow',
      'scripts/api-contracts.test.mjs',
    ],
    {
      windowsHide: true,
      stdio: 'inherit',
      env: {
        ...process.env,
        CSM_FACILITY_INTEGRATION_BROWSER: '1',
        CSM_PROXY_TEST: '1',
        CSM_PROXY_ORIGIN: 'http://localhost:' + port,
      },
    },
  );
  const [code] = await once(child, 'exit');
  process.exitCode = code ?? 1;
}
