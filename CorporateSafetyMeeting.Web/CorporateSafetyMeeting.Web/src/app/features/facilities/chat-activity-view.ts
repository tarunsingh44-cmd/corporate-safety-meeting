import { Component, Input } from '@angular/core';
import { ChatActivityClient } from './chat-activity';
@Component({
  selector: 'app-chat-activity',
  standalone: false,
  styleUrl: './chat-activity-view.css',
  template: `
    @if (kind === 'presence') {
      <p
        class="chat-presence"
        [class.activity-live]="!!activity.snapshot()"
        title="People with this chat open in a visible tab. Updates can take a few seconds."
      >
        {{ activity.viewingLabel() }}
      </p>
    } @else {
      <p class="chat-typing" role="status" aria-live="polite" aria-atomic="true">
        {{ activity.typingLabel() }}
      </p>
    }
  `,
})
export class ChatActivityView {
  @Input({ required: true }) activity!: ChatActivityClient;
  @Input() kind: 'presence' | 'typing' = 'presence';
}
