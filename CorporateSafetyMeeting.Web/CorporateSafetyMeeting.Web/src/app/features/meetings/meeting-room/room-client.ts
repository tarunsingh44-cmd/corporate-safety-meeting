import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import { HubConnection, HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import { Subject } from 'rxjs';

export interface MediaPeer { peerId: string; employeeId: number; employeeName: string; microphoneOn: boolean; cameraOn: boolean; screenOn?: boolean; guestId?: number | null; }
export interface RoomChatMessage { id: string; employeeId: number; name: string; text: string; sentOn: string; guestId?: number | null; }
export interface MediaSignal { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit; }
export interface MediaWelcome { peerId: string; peers: MediaPeer[]; configuration: RTCConfiguration & { expiresAt?: string | null }; }

export interface RoomState {
  meetingOccurrenceId: number; meetingTitle: string; statusName: string; canEnd: boolean;
  members: { employeeId: number; employeeName: string; isYou: boolean; guestId?: number | null }[];
  firstJoinedOn: string | null; lastLeftOn: string | null; attendedMinutes: number;
  visits: { joinedOn: string; leftOn: string | null; closeReason: string | null }[];
  mediaPeers?: MediaPeer[]; mediaCapacity?: number; mediaAllowed?: boolean;
}
export const ROOM_CONNECTION = new InjectionToken<() => HubConnection>('Room connection', { providedIn: 'root',
  factory: () => () => new HubConnectionBuilder().withUrl('/callHub').withAutomaticReconnect([0, 2000, 5000, 10000]).configureLogging(LogLevel.Error).build() });

@Injectable()
export class RoomClient {
  private readonly createConnection = inject(ROOM_CONNECTION);
  private connection?: HubConnection;
  private heartbeat?: ReturnType<typeof setInterval>;
  private beating = false;
  private generation = 0;
  readonly state = signal<RoomState | null>(null);
  readonly status = signal<'idle' | 'connecting' | 'joined' | 'reconnecting' | 'closed'>('idle');
  readonly ended = signal(false);
  readonly chat = signal<RoomChatMessage[]>([]);
  readonly chatError = signal('');
  readonly sendingChat = signal(false);
  readonly message = signal('');
  readonly error = signal('');
  readonly mediaSignals = new Subject<{ from: string; signal: MediaSignal }>();
  readonly mediaReset = new Subject<void>();

  private mediaInvoke<T>(method: string, ...args: unknown[]): Promise<T> {
    if (!this.connection || this.status() !== 'joined') return Promise.reject(new Error('Join the room before connecting audio/video.'));
    return this.connection.invoke<T>(method, ...args);
  }
  joinMedia(microphone: boolean, camera: boolean): Promise<MediaWelcome> { return this.mediaInvoke('JoinMedia', microphone, camera); }
  leaveMedia(): Promise<void> { return this.mediaInvoke('LeaveMedia'); }
  setMediaState(microphone: boolean, camera: boolean): Promise<void> { return this.mediaInvoke('SetMediaState', microphone, camera); }
  sendMediaSignal(peer: string, signal: MediaSignal): Promise<void> { return this.mediaInvoke('SendMediaSignal', peer, signal); }

  setPresentationState(microphone: boolean, screen: boolean): Promise<void> { return this.mediaInvoke('SetPresentationState', microphone, screen); }
  private addChat(messages: RoomChatMessage[]): void {
    this.chat.update(current => [...new Map([...current, ...messages].map(m => [m.id, m])).values()]
      .sort((a,b) => a.sentOn.localeCompare(b.sentOn) || a.id.localeCompare(b.id)).slice(-100));
  }
  async sendChat(text: string): Promise<boolean> {
    if (this.sendingChat() || this.status() !== 'joined') return false;
    if (!text.trim() || text.length > 2000) { this.chatError.set('Enter a message of 1 to 2,000 characters.'); return false; }
    const generation = this.generation; this.sendingChat.set(true); this.chatError.set('');
    try { const message = await this.mediaInvoke<RoomChatMessage>('SendChat', text.trim());
      if (generation !== this.generation) return false; this.addChat([message]); return true;
    } catch (e) { if (generation === this.generation) this.chatError.set(e instanceof Error ? e.message.replace(/^.*HubException:\s*/, '') : 'Unable to send. Please retry.'); return false;
    } finally { if (generation === this.generation) this.sendingChat.set(false); }
  }
  async join(id: number): Promise<void> {
    if (['connecting', 'joined', 'reconnecting'].includes(this.status())) return;
    const generation = ++this.generation;
    this.chat.set([]); this.chatError.set(''); this.sendingChat.set(false);
    this.status.set('connecting'); this.error.set(''); this.message.set(''); this.state.set(null);
    this.stopHeartbeat(); const old = this.connection; this.connection = undefined;
    if (old) await this.stopConnection(old);
    if (generation !== this.generation) return;
    const connection = this.createConnection(); this.connection = connection;
    const current = () => generation === this.generation && this.connection === connection;
    const apply = (state: RoomState) => {
      if (!current() || state.meetingOccurrenceId !== id) return;
      if (state.statusName !== 'Active') { void this.close('MeetingEnded'); return; }
      this.state.set(state);
    };
    const enter = async () => {
      const state = await connection.invoke<RoomState>('JoinMeeting', id);
      if (!current()) return;
      apply(state); if (!current()) return; this.status.set('joined'); this.startHeartbeat(connection, current, apply);
      void connection.invoke<RoomChatMessage[]>('ChatHistory').then(messages => { if (current() && Array.isArray(messages)) this.addChat(messages); }).catch(() => { if (current()) this.chatError.set('Earlier chat could not load. New messages are still available.'); });
    };
    connection.on('ChatMessage', (message: RoomChatMessage) => { if (current()) this.addChat([message]); });
    connection.on('RoomUpdated', apply);
    connection.on('MediaSignal', (from: string, signal: MediaSignal) => { if (current()) this.mediaSignals.next({ from, signal }); });
    connection.on('RoomClosed', (reason: string) => { if (current()) void this.close(reason); });
    connection.onreconnecting(() => { if (current()) { this.mediaReset.next(); this.stopHeartbeat(); this.status.set('reconnecting'); this.state.set(null); } });
    connection.onreconnected(() => { if (current()) void this.joinDeadline(enter()).catch(error => this.failed(error, current)); });
    connection.onclose(() => { if (current()) { this.mediaReset.next(); this.stopHeartbeat(); this.status.set('closed'); this.state.set(null); this.error.set('Connection closed. Rejoin when the meeting is available.'); } });
    try {
      await this.joinDeadline((async () => {
        await connection.start();
        if (!current()) { await this.stopConnection(connection); return; }
        await enter();
      })());
    }
    catch (error) { await this.failed(error, current); }
  }

  async cancelJoin(): Promise<void> {
    if (!['connecting', 'reconnecting'].includes(this.status())) return;
    this.status.set('idle'); this.state.set(null); this.error.set('');
    this.message.set('Connection cancelled. Choose Join room to try again.');
    await this.disconnect();
  }

  private joinDeadline<T>(operation: Promise<T>): Promise<T> {
    return this.deadline(operation, 20000, 'The room connection timed out. Check that the API is running, then choose Join room to retry.');
  }
  private async deadline<T>(operation: Promise<T>, milliseconds: number, message: string): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([operation, new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(message)), milliseconds);
      })]);
    } finally { clearTimeout(timer); }
  }
  private async stopConnection(connection: HubConnection): Promise<void> {
    try { await this.deadline(connection.stop(), 5000, 'Connection shutdown timed out.'); }
    catch { /* The server lease also expires abandoned connections. */ }
  }

  async leave(): Promise<void> {
    this.mediaReset.next();
    if (this.connection && this.status() === 'joined') {
      try { await this.connection.invoke('LeaveMeeting'); }
      catch { this.message.set('Connection interrupted. Attendance will close when the server detects your departure.'); }
    }
    await this.disconnect(); this.status.set('idle'); this.state.set(null);
    if (!this.message()) this.message.set('You left the room. Your attendance has been saved.');
  }
  async disconnect(): Promise<void> {
    this.mediaReset.next(); this.chat.set([]); this.chatError.set(''); this.sendingChat.set(false);
    ++this.generation; this.stopHeartbeat(); const connection = this.connection; this.connection = undefined;
    if (connection) await this.stopConnection(connection);
  }
  private stopHeartbeat(): void { if (this.heartbeat) clearInterval(this.heartbeat); this.heartbeat = undefined; this.beating = false; }
  private startHeartbeat(connection: HubConnection, current: () => boolean, apply: (state: RoomState) => void): void {
    this.stopHeartbeat();
    this.heartbeat = setInterval(() => {
      if (this.beating || !current() || this.status() !== 'joined') return;
      this.beating = true;
      void connection.invoke<RoomState>('Heartbeat').then(apply).catch(error => this.status() !== 'reconnecting' ? this.failed(error, current) : undefined).finally(() => this.beating = false);
    }, 15000);
  }
  private async failed(error: unknown, current: () => boolean): Promise<void> {
    if (!current()) return;
    const detail = error instanceof Error ? error.message.replace(/^.*HubException:\s*/, '') : '';
    this.error.set(detail || 'Unable to join this room. Check your connection and meeting access, then retry.');
    this.status.set('closed'); this.state.set(null);
    await this.disconnect();
  }
  private async close(reason: string): Promise<void> {
    if (reason === 'MeetingEnded') this.ended.set(true);
    this.message.set(reason === 'MeetingEnded' ? 'The meeting has ended. Attendance is complete.' : reason === 'AccessRemoved' ? 'Your room access has been removed. Contact the organizer.' : 'Your room session expired. Rejoin to continue.');
    this.status.set('closed'); this.state.set(null);
    await this.disconnect();
  }
}
