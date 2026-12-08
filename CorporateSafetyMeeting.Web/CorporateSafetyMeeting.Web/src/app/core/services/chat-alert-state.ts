import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';
@Injectable({ providedIn: 'root' })
export class ChatAlertState {
  readonly unread = signal(0);
  readonly available = signal(false);
  readonly activeChannel = signal<number | null>(null);
  readonly refresh = new Subject<void>();
}
