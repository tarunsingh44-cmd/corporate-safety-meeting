import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, finalize, interval } from 'rxjs';
import { MeetingOccurrenceService } from '../../../core/services/meeting-occurrence.service';
import { MeetingOccurrence } from '../../../core/models/meeting-occurrence.model';
import { RoomClient } from './room-client';
import { MeetingMedia } from './meeting-media';

@Component({ selector: 'app-meeting-room', standalone: false, templateUrl: './meeting-room.html', styleUrl: './meeting-room.css', providers: [RoomClient, MeetingMedia] })
export class MeetingRoom implements OnInit {
  readonly room = inject(RoomClient);
  readonly media = inject(MeetingMedia);
  readonly trackPeer = (_: number, tile: { peer: { peerId: string } }) => tile.peer.peerId;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly meetings = inject(MeetingOccurrenceService);
  private readonly destroy = inject(DestroyRef);
  private request?: Subscription;
  readonly meeting = signal<MeetingOccurrence | null>(null);
  readonly loading = signal(false); readonly error = signal(''); readonly ending = signal(false); readonly confirmEnd = signal(false);
  readonly joined = computed(() => this.room.status() === 'joined');
  readonly lobbyTitle = computed(() => this.room.status() === 'reconnecting' ? 'Restoring your connection' :
    this.room.ended() || ['Completed', 'Closed'].includes(this.meeting()?.statusName ?? '') ? 'This meeting has ended' :
    this.meeting()?.statusName === 'Cancelled' ? 'This meeting was cancelled' :
    this.meeting()?.statusName === 'Active' ? 'Ready to join?' : 'Waiting for the host');
  readonly busy = computed(() => this.loading() || this.ending() || ['connecting', 'reconnecting'].includes(this.room.status()));
  // While waiting for the host, the lobby checks quietly so Join turns on as soon as the meeting starts.
  readonly waiting = computed(() => !this.joined() && ['Scheduled', 'Draft'].includes(this.meeting()?.statusName ?? ''));
  static readonly lobbyCheckMs = 10_000;
  private id = 0;
  // Arriving from "Start and join" (?join=1): join once, as soon as the meeting is loaded and active.
  private autoJoin = false;
  ngOnInit(): void {
    interval(MeetingRoom.lobbyCheckMs).pipe(takeUntilDestroyed(this.destroy)).subscribe(() => {
      if (this.waiting() && !this.busy() && !document.hidden) this.refresh(true);
    });
    this.destroy.onDestroy(() => { this.request?.unsubscribe(); void this.room.disconnect(); });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroy)).subscribe(params => {
      this.request?.unsubscribe(); void this.room.disconnect(); this.room.state.set(null); this.room.status.set('idle'); this.room.ended.set(false);
      this.meeting.set(null); this.confirmEnd.set(false); this.id = Number(params.get('id'));
      if (!Number.isSafeInteger(this.id) || this.id <= 0) { this.error.set('Invalid meeting.'); return; }
      this.autoJoin = this.route.snapshot?.queryParamMap?.get('join') === '1';
      this.refresh();
    });
  }
  // A quiet refresh keeps the page as it is (no loading message) and ignores a failed check; the next one retries.
  refresh(quiet = false): void {
    if (!quiet) { this.loading.set(true); this.error.set(''); }
    this.request?.unsubscribe();
    this.request = this.meetings.getById(this.id).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: response => {
        if (response.success) this.meeting.set(response.data); else if (!quiet) { this.error.set(response.message); this.meeting.set(null); }
        if (this.autoJoin && response.success) { this.autoJoin = false; void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true }); setTimeout(() => void this.join()); }
      },
      error: e => { if (quiet) return; this.meeting.set(null); this.error.set(e.error?.message || 'Unable to load this meeting. Refresh to retry.'); }
    });
  }
  async join(): Promise<void> { if (!this.busy() && !this.room.ended() && this.meeting()?.statusName === 'Active') await this.room.join(this.id); }
  async leave(): Promise<void> { this.confirmEnd.set(false); await this.room.leave(); this.refresh(); }
  end(): void {
    if (!this.confirmEnd() || !this.room.state()?.canEnd || this.ending()) return;
    this.ending.set(true); this.error.set('');
    this.meetings.endMeeting(this.id).pipe(takeUntilDestroyed(this.destroy), finalize(() => this.ending.set(false))).subscribe({
      next: response => {
        this.confirmEnd.set(false);
        if (!response.success) { this.error.set(response.message || 'The meeting could not be ended. Refresh and try again.'); return; }
        this.refresh();
      },
      error: e => { this.error.set(e.error?.message || 'Unable to end the meeting.'); this.confirmEnd.set(false); }
    });
  }
}
