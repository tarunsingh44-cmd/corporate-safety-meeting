// Draws the diagrams of docs/SafetyMeet_Technical_Documentation.md as SVG and renders them to PNG with headless Chrome.
//   node scripts/build-technical-diagrams.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mediaBrowser } from './media-browser.mjs';

const out = resolve('docs/technical-assets'); mkdirSync(out, { recursive: true });
const C = { ink: '#1f3146', muted: '#5d7186', green: '#137461', soft: '#e7f3ee', blue: '#2f5f8f', blueSoft: '#eaf1f9', amber: '#a8622a', amberSoft: '#fbf0e6', line: '#9fb0c0', grey: '#f3f6f9' };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const text = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.size ?? 15}" font-weight="${o.weight ?? 400}" fill="${o.color ?? C.ink}" text-anchor="${o.anchor ?? 'middle'}" font-family="Segoe UI, Arial">${esc(s)}</text>`;
const box = (x, y, w, h, title, lines = [], o = {}) => {
  let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${o.fill ?? '#fff'}" stroke="${o.stroke ?? C.line}" stroke-width="${o.sw ?? 1.5}"${o.dash ? ' stroke-dasharray="6 5"' : ''}/>`;
  s += text(x + w / 2, y + (lines.length ? 28 : h / 2 + 5), title, { weight: 650, color: o.titleColor ?? C.ink, size: o.titleSize ?? 16 });
  lines.forEach((l, i) => { s += text(x + w / 2, y + 52 + i * 20, l, { size: 13, color: C.muted }); });
  return s;
};
const arrow = (x1, y1, x2, y2, o = {}) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${o.color ?? C.green}" stroke-width="${o.w ?? 2}" marker-end="url(#arrow-${o.marker ?? 'g'})"${o.dash ? ' stroke-dasharray="7 5"' : ''}${o.both ? ` marker-start="url(#start-${o.marker ?? 'g'})"` : ''}/>`;
const label = (x, y, s, o = {}) => `<rect x="${x - (o.w ?? s.length * 3.7 + 10)}" y="${y - 13}" width="${(o.w ?? s.length * 3.7 + 10) * 2}" height="20" rx="10" fill="#fff"/>` + text(x, y + 2, s, { size: 12, color: o.color ?? C.muted, weight: 600 });
const defs = `<defs>${[['g', C.green], ['b', C.blue], ['a', C.amber], ['m', C.muted]].map(([k, c]) => `<marker id="arrow-${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="${c}"/></marker><marker id="start-${k}" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="${c}"/></marker>`).join('')}</defs>`;
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#fff"/>${defs}${body}</svg>`;

const diagrams = {
  'architecture': svg(1100, 700,
    box(30, 30, 300, 120, 'Browsers (Chrome / Edge)', ['Employees, organizers, administrators', 'and external guests; desktop or phone'], { fill: C.blueSoft, stroke: C.blue }) +
    box(400, 30, 300, 120, 'Angular 21 web application', ['Single-page app (TypeScript)', 'served over HTTPS on the LAN'], { fill: C.blueSoft, stroke: C.blue }) +
    box(30, 230, 1040, 270, '', [], { fill: C.grey, stroke: C.line }) +
    text(550, 258, 'ASP.NET Core 8 Web API (C#)', { weight: 700, size: 17 }) +
    box(60, 280, 230, 190, 'REST controllers', ['29 controllers, JSON', 'cookie sign-in + CSRF', 'role policies, rate limits', 'meeting access checks'], { fill: '#fff' }) +
    box(310, 280, 230, 190, 'SignalR hubs', ['/callHub – meeting room', '/guestHub – external guests', '/facilityChatHub – chat', 'WebSockets'], { fill: '#fff' }) +
    box(560, 280, 230, 190, 'Services & rules', ['55 service classes', 'transactions, write locks', 'audit history, validation', 'EF Core 8 + Npgsql'], { fill: '#fff' }) +
    box(810, 280, 230, 190, 'Background workers', ['Meeting clock (auto end,', 'overdue notices, top-up)', 'Email outbox, reminders', 'Room & chat maintenance'], { fill: '#fff' }) +
    box(400, 570, 300, 100, 'PostgreSQL 18', ['66 tables, triggers, outbox', 'least-privileged app login'], { fill: C.soft, stroke: C.green }) +
    box(780, 570, 290, 100, 'Outside services (optional)', ['SMTP email · STUN/TURN relay', 'Windows Defender file scan'], { fill: C.amberSoft, stroke: C.amber, dash: true }) +
    box(780, 30, 290, 120, 'Peer-to-peer media', ['Audio, video and screen', 'directly between browsers (WebRTC)'], { fill: C.amberSoft, stroke: C.amber }) +
    arrow(330, 90, 395, 90, { both: true, marker: 'b', color: C.blue }) + label(362, 75, 'loads', { w: 26 }) +
    arrow(550, 150, 550, 225, { both: true, marker: 'b', color: C.blue }) + label(550, 190, 'HTTPS REST + WebSocket', { w: 80 }) +
    arrow(700, 90, 775, 90, { both: true, marker: 'a', color: C.amber }) + label(738, 75, 'WebRTC', { w: 30 }) +
    arrow(550, 500, 550, 565, { both: true }) + label(550, 535, 'SQL (TLS optional)', { w: 64 }) +
    arrow(925, 500, 925, 565, { dash: true, marker: 'a', color: C.amber })),

  'request-flow': svg(1100, 420,
    [['Angular page', 'calls a service'], ['HTTP interceptor', 'cookie + CSRF header'], ['HTTPS proxy', '/api → API on :7003'], ['Authentication', 'session cookie checked'], ['Authorization', 'role policy, rate limit'], ['Access filter', 'is it your meeting?'], ['Controller', 'validates the request'], ['Service', 'transaction + locks'], ['EF Core / Npgsql', 'SQL to PostgreSQL']]
      .map(([t, s], i) => { const col = i % 5, row = Math.floor(i / 5); const x = 30 + col * 214, y = 40 + row * 190; return box(x, y, 180, 100, t, [s], { fill: i < 3 ? C.blueSoft : i < 6 ? C.grey : C.soft, stroke: i < 3 ? C.blue : i < 6 ? C.line : C.green }); }).join('') +
    [0, 1, 2, 3].map(i => arrow(210 + i * 214, 90, 240 + i * 214, 90)).join('') +
    `<path d="M890 140 C890 190 120 170 120 225" fill="none" stroke="${C.green}" stroke-width="2" marker-end="url(#arrow-g)"/>` +
    [0, 1, 2].map(i => arrow(210 + i * 214, 280, 240 + i * 214, 280)).join('') +
    box(672, 230, 380, 100, 'JSON response { success, message, data }', ['errors become 400 / 403 / 404 / 409 with a message'], { fill: '#fff', stroke: C.line, dash: true }) +
    text(550, 395, 'Every step can stop the request: 401 not signed in · 403 not allowed · 404 not yours · 400 invalid · 409 changed by someone else', { size: 13, color: C.muted })),

  'webrtc': svg(1100, 640,
    box(40, 20, 220, 70, 'Browser A (host)', [], { fill: C.blueSoft, stroke: C.blue }) +
    box(440, 20, 220, 70, 'API · CallHub (SignalR)', [], { fill: C.grey }) +
    box(840, 20, 220, 70, 'Browser B (attendee)', [], { fill: C.blueSoft, stroke: C.blue }) +
    [150, 550, 950].map(x => `<line x1="${x}" y1="90" x2="${x}" y2="620" stroke="${C.line}" stroke-width="1.5" stroke-dasharray="5 6"/>`).join('') +
    [
      [150, 550, 125, 'JoinMeeting(meeting) → room state, presence, attendance visit'],
      [950, 550, 165, 'JoinMeeting(meeting)'],
      [150, 550, 210, 'JoinMedia(mic, camera) → peer list + ICE servers (STUN/TURN)'],
      [550, 150, 250, 'ICE configuration, peers already in the call', true],
      [150, 550, 300, 'SendMediaSignal(B, SDP offer)'],
      [550, 950, 335, 'relayed offer (only to B, only if both are in this meeting)'],
      [950, 550, 385, 'SendMediaSignal(A, SDP answer)'],
      [550, 150, 420, 'relayed answer', true],
      [150, 950, 470, 'ICE candidates exchanged the same way (both directions)'],
    ].map(([a, b, y, t, back]) => arrow(a, y, b + (b > a ? -6 : 6), y, { color: back ? C.muted : C.green, marker: back ? 'm' : 'g' }) + text((a + b) / 2, y - 9, t, { size: 13, color: back ? C.muted : C.ink })).join('') +
    `<rect x="150" y="510" width="800" height="70" rx="12" fill="${C.amberSoft}" stroke="${C.amber}"/>` +
    arrow(160, 545, 940, 545, { both: true, marker: 'a', color: C.amber, w: 4 }) +
    text(550, 532, 'Encrypted audio · video · screen sharing flow directly between the browsers (DTLS-SRTP)', { size: 14, weight: 650, color: C.amber }) +
    text(550, 572, 'or through a TURN relay when a direct route is blocked. The server never receives the media.', { size: 13, color: C.amber })),

  'lifecycle': svg(1100, 520,
    box(40, 150, 170, 80, 'Draft', ['being prepared'], { fill: C.grey }) +
    box(290, 150, 170, 80, 'Scheduled', ['invitations, agenda'], { fill: C.blueSoft, stroke: C.blue }) +
    box(560, 150, 170, 80, 'Active', ['in progress, room open'], { fill: C.soft, stroke: C.green }) +
    box(830, 150, 220, 80, 'Completed / Closed', ['follow-up, minutes, actions'], { fill: C.soft, stroke: C.green }) +
    box(290, 320, 170, 80, 'Cancelled', ['reason recorded'], { fill: '#fbecef', stroke: '#a1354b' }) +
    box(290, 20, 170, 80, 'Overdue (shown)', ['start window passed'], { fill: C.amberSoft, stroke: C.amber, dash: true }) +
    arrow(210, 190, 285, 190) + arrow(460, 190, 555, 190) + label(508, 178, 'Start', { w: 22 }) +
    arrow(730, 190, 825, 190) + label(778, 178, 'End / auto-end', { w: 50 }) +
    arrow(375, 230, 375, 315, { color: '#a1354b', marker: 'm' }) + label(375, 275, 'Cancel', { w: 26 }) +
    arrow(375, 150, 375, 105, { dash: true, color: C.amber, marker: 'a' }) +
    `<path d="M460 60 C620 60 620 120 460 165" fill="none" stroke="${C.amber}" stroke-width="2" stroke-dasharray="7 5" marker-end="url(#arrow-a)"/>` + label(600, 80, 'Reschedule', { w: 40 }) +
    text(40, 450, 'Start is allowed from 30 minutes before the start until 2 hours after the end, in the meeting\'s own time zone.', { size: 14, color: C.muted, anchor: 'start' }) +
    text(40, 474, 'A meeting left running 4 hours after its end is ended automatically by the meeting clock.', { size: 14, color: C.muted, anchor: 'start' }) +
    text(40, 498, 'Every change (rescheduled, started, ended, cancelled) is written to the meeting history.', { size: 14, color: C.muted, anchor: 'start' })),

  'data-model': svg(1100, 470,
    box(30, 30, 330, 210, 'Meetings', ['MeetingSeries · MeetingSchedule', 'MeetingRecurrence · MeetingOccurrence', 'MeetingSeriesParticipant (default list)', 'MeetingParticipant · MeetingAuditLog', 'MeetingAgenda · MeetingChecklist', 'MeetingInvitation · recipients', 'MeetingAutomaticReminder'], { fill: C.blueSoft, stroke: C.blue }) +
    box(385, 30, 330, 210, 'Running & follow-up', ['MeetingRoomPresence · AttendanceInterval', 'MeetingAttendance · corrections', 'MeetingMinutes (versioned)', 'MeetingActionItem', 'MeetingNotification · WorkNotice', 'GuestInvitation · GuestSession · visits', 'MeetingEmailDelivery (outbox)'], { fill: C.soft, stroke: C.green }) +
    box(740, 30, 330, 210, 'People & access', ['Employees (directory)', 'AppAccount (roles, password hash)', 'AppSession (server-side sessions)', 'EmployeeFacilityAssignment', 'Facility · FacilityType · FacilityState', 'FacilityAudit'], { fill: C.grey }) +
    box(30, 280, 330, 160, 'Chat', ['FacilityChatChannel · roles · grants', 'FacilityChatMessage · revisions', 'attachments, reactions, reads', 'groups, reports, restrictions', 'retention policies and runs'], { fill: C.amberSoft, stroke: C.amber }) +
    box(385, 280, 330, 160, 'Incidents', ['Incident (status, facility, outcome)', 'IncidentPerson (witness / involved)', 'IncidentHistory (every change)', 'review meeting → MeetingOccurrence'], { fill: '#fbecef', stroke: '#a1354b' }) +
    box(740, 280, 330, 160, 'Reference & system', ['Status / role / mode / type masters', 'Priority · frequency masters', 'MeetingTemplate', 'SchemaMigration (applied updates)'], { fill: '#fff' }) +
    arrow(360, 135, 380, 135, { both: true }) + arrow(715, 135, 735, 135, { both: true }) + arrow(550, 280, 550, 245, { marker: 'm', color: C.muted }) + arrow(195, 280, 195, 245, { marker: 'm', color: C.muted, dash: true })),
};

const page = resolve('.angular/cache/technical-diagrams.html');
writeFileSync(page, `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#fff">${Object.entries(diagrams).map(([k, v]) => `<div id="${k}" style="display:inline-block">${v}</div><br>`).join('')}</body></html>`);
const browser = await mediaBrowser('https://127.0.0.1:1', 'diagrams');
try {
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 2, mobile: false });
  await browser.send('Page.navigate', { url: pathToFileURL(page).href });
  await browser.waitFor(`document.readyState==='complete'`);
  for (const name of Object.keys(diagrams)) {
    const clip = await browser.evaluate(`(()=>{const r=document.querySelector('#${name} svg').getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1};})()`);
    const shot = await browser.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip });
    writeFileSync(resolve(out, name + '.png'), Buffer.from(shot.data, 'base64'));
    console.log('diagram', name);
  }
} finally { await browser.close(); }
