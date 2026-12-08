import { Component, inject } from '@angular/core';
import { ChatAlerts } from './chat-alerts.service';
@Component({
  selector: 'app-chat-alert-host',
  standalone: true,
  template: `<aside class="chat-alerts" aria-label="Chat alerts" aria-live="polite">
    @for (item of alerts.toasts(); track item.channelId) {
      <div class="chat-alert">
        <button class="open-alert" (click)="alerts.open(item)">
          <strong>New chat activity</strong><span>{{ item.channelName }}</span
          ><small>Open conversation</small></button
        ><button
          class="dismiss-alert"
          (click)="alerts.dismiss(item.channelId)"
          aria-label="Dismiss chat alert"
        >
          ×
        </button>
      </div>
    }
  </aside>`,
  styleUrl: './chat-alert-host.css',
})
export class ChatAlertHost {
  readonly alerts = inject(ChatAlerts);
}
