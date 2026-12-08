import { Component, Input } from '@angular/core';
import { InvitationSnapshot } from '../../core/services/invitations.service';
@Component({selector:'app-invitation-content',standalone:false,template:`
  <div *ngIf="snapshot as s" class="invitation-content">
    <p class="eyebrow">{{ s.meetingCode }} &middot; {{ s.modeName }}</p><h2>{{ s.title }}</h2>
    <dl><div><dt>Meeting time</dt><dd>{{ local(s.localStart) }} &ndash; {{ local(s.localEnd) }}</dd></div><div><dt>Confirmed time zone</dt><dd>{{ s.timeZone }}</dd></div><div><dt>UTC time</dt><dd>{{ local(s.startUtc) }} &ndash; {{ local(s.endUtc) }} UTC</dd></div><div *ngIf="s.location"><dt>Location</dt><dd>{{ s.location }}</dd></div></dl>
    <h3>Joining instructions</h3><p class="instructions">{{ s.instructions || 'Open meeting details in SafetyMeet. When the host starts the meeting, open the meeting room and choose Join room.' }}</p>
  </div>`,styles:[`
  .invitation-content{border:1px solid #dce9eb;border-top:3px solid #148377;border-radius:12px;background:#fff;padding:24px}
  h2{font-size:1.3rem;line-height:1.5;margin:12px 0 20px;overflow-wrap:anywhere}h3{font-size:.9rem;margin:20px 0 8px}dl{display:grid;gap:15px;margin:0}dt{font-size:.75rem;color:#65808c;margin-bottom:6px}dd{margin:0;line-height:1.6;color:#254e5b;overflow-wrap:anywhere}.instructions{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.8;margin:0;font-size:.9rem}`]})
export class InvitationContent {
  @Input() snapshot:InvitationSnapshot|null=null;
  local(value:string):string{return value.replace('T',' ').slice(0,16);}
}
