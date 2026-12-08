import { Component, inject, Input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChatAlerts, AlertChannel } from './chat-alerts.service';
import { errorText } from '../facilities/facility-api';
@Component({
  selector: 'app-chat-alert-settings',
  standalone: true,
  imports: [FormsModule],
  template: `<details class="alert-settings">
    <summary>Notification preferences</summary>
    <p>
      Choose alerts for this channel. Unread counts inside Chat and acknowledgement tasks remain
      available when muted.
    </p>
    @if (channel(); as c) {
      <label for="chat-alert-mode">This channel</label>
      <select
        id="chat-alert-mode"
        [ngModel]="c.mode"
        (ngModelChange)="save(c, $event)"
        [disabled]="busy()"
      >
        <option value="All">All messages</option>
        <option value="Mentions">Mentions, replies & announcements</option>
        <option value="Muted">Muted</option>
      </select>
      <small
        >Private conversations include every message unless muted. Channel choices follow your
        account.</small
      >
    } @else {
      <p>Choose a channel to set its preferences.</p>
    }
    <div class="device-buttons">
      <button
        class="btn btn-secondary"
        (click)="alerts.toggleSound()"
        [attr.aria-pressed]="alerts.sound()"
      >
        Sound: {{ alerts.sound() ? 'On' : 'Off' }}
      </button>
      <button
        class="btn btn-secondary"
        (click)="alerts.toggleDesktop()"
        [attr.aria-pressed]="alerts.desktop()"
      >
        Browser alerts: {{ alerts.desktop() ? 'On' : 'Off' }}
      </button>
    </div>
    <small
      >Sound and browser alerts are optional for this account in this browser. Browser alerts work
      while SafetyMeet is open. Updates check every 10 seconds; background tabs may take
      longer.</small
    >
    @if (alerts.deviceStatus()) {
      <p role="status">{{ alerts.deviceStatus() }}</p>
    }
    @if (message()) {
      <p role="status">{{ message() }}</p>
    }
  </details>`,
  styles: [
    `
      .alert-settings {
        padding: 12px 18px;
        border-bottom: 1px solid #dce4eb;
        font-size: 0.85rem;
      }
      .alert-settings summary {
        cursor: pointer;
        color: #137d6b;
        font-weight: 600;
      }
      .alert-settings p {
        margin: 10px 0;
      }
      .alert-settings label,
      .alert-settings small {
        display: block;
        margin: 8px 0;
      }
      .alert-settings select {
        width: min(100%, 360px);
      }
      .device-buttons {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin: 12px 0;
      }
    `,
  ],
})
export class ChatAlertSettings {
  readonly alerts = inject(ChatAlerts);
  @Input() channelId: number | null = null;
  readonly busy = signal(false);
  readonly message = signal('');
  channel() {
    return this.alerts.channels().find((c) => c.id === this.channelId);
  }
  async save(channel: AlertChannel, mode: string) {
    if (this.busy()) return;
    this.busy.set(true);
    this.message.set('');
    try {
      await this.alerts.preference(channel, mode);
      this.message.set('Notification preferences saved.');
    } catch (e) {
      this.message.set(errorText(e));
      await this.alerts.refresh();
    } finally {
      this.busy.set(false);
    }
  }
}
