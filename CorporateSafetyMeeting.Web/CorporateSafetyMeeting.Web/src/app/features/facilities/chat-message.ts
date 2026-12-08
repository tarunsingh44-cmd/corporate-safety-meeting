import { Component, Input, Output, EventEmitter, inject } from '@angular/core';
import { FacilityApi } from './facility-api';
import { ChatMessage, Member } from './facility-models';
export interface MessageAction {
  kind: string;
  message: ChatMessage;
  emoji?: string;
}
@Component({
  selector: 'app-chat-message',
  standalone: false,
  templateUrl: './chat-message.html',
  styleUrl: './chat-message.css',
})
export class ChatMessageItem {
  @Input({ required: true }) m!: ChatMessage;
  @Input() permissions: string[] = [];
  @Input() members: Member[] = [];
  @Input() busy = false;
  @Input() pending = false;
  @Output() action = new EventEmitter<MessageAction>();
  private api = inject(FacilityApi);
  readonly emojis = ['👍', '✅', '❤️', '👀'];
  can(p: string) {
    return this.permissions.includes(p);
  }
  image(id: string) {
    return this.api.image(id);
  }
  document(id: string) {
    return this.api.document(id);
  }
  memberName(id: number) {
    return this.members.find((p) => p.employeeId === id)?.employeeName ?? 'Colleague';
  }
  emit(kind: string, emoji?: string) {
    this.action.emit({ kind, message: this.m, emoji });
  }
}
