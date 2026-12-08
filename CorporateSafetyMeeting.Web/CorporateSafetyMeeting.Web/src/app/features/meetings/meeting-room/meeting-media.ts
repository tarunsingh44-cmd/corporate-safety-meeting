import { DestroyRef, Injectable, InjectionToken, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MediaPeer, MediaSignal, RoomClient } from './room-client';

// Injectable browser boundary keeps permission races and negotiation testable without real devices.
export const MEDIA_BROWSER = new InjectionToken('Media browser', { providedIn: 'root', factory: () => ({
  supported: () => typeof RTCPeerConnection !== 'undefined' && !!navigator.mediaDevices?.getUserMedia,
  capture: (constraints: MediaStreamConstraints) => navigator.mediaDevices.getUserMedia(constraints),
  devices: () => navigator.mediaDevices.enumerateDevices(),
  canShare: () => !!navigator.mediaDevices?.getDisplayMedia,
  display: () => navigator.mediaDevices.getDisplayMedia({ video: { width: { ideal: 1280, max: 1920 }, height: { ideal: 720, max: 1080 }, frameRate: { ideal: 15, max: 24 } }, audio: false }),
  connection: (configuration: RTCConfiguration) => new RTCPeerConnection(configuration),
  stream: () => new MediaStream()
}) });
export interface MediaTile { peer: MediaPeer; stream: MediaStream; state: RTCPeerConnectionState; }
interface Link {
  id: string; pc: RTCPeerConnection; stream: MediaStream; audio: RTCRtpSender; video: RTCRtpSender;
  makingOffer: boolean; ignoreOffer: boolean; answering: boolean; pending: RTCIceCandidateInit[];
  queue: Promise<void>; retries: number; timer?: ReturnType<typeof setTimeout>;
}

@Injectable()
export class MeetingMedia {
  private readonly room = inject(RoomClient);
  private readonly browser = inject(MEDIA_BROWSER);
  private readonly destroy = inject(DestroyRef);
  private generation = 0;
  private ownId = '';
  private configuration: RTCConfiguration = {};
  private readonly links = new Map<string, Link>();
  private early: { from: string; signal: MediaSignal }[] = [];
  private expiry?: ReturnType<typeof setTimeout>;
  readonly status = signal<'off' | 'starting' | 'on'>('off');
  readonly local = signal<MediaStream | null>(null);
  readonly tiles = signal<MediaTile[]>([]);
  readonly microphoneOn = signal(false);
  readonly cameraOn = signal(false);
  readonly changing = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly devices = signal<MediaDeviceInfo[]>([]);
  readonly microphoneDevice = signal('');
  readonly cameraDevice = signal('');
  readonly screenOn = signal(false);
  private screenTrack?: MediaStreamTrack;
  readonly sharingSupported = this.browser.canShare?.() ?? false;

  private audioConstraints(): MediaTrackConstraints {
    return { echoCancellation: true, noiseSuppression: true, ...(this.microphoneDevice() ? { deviceId: { exact: this.microphoneDevice() } } : {}) };
  }
  private videoConstraints(): MediaTrackConstraints {
    return { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24, max: 30 }, ...(this.cameraDevice() ? { deviceId: { exact: this.cameraDevice() } } : {}) };
  }
  async refreshDevices(): Promise<void> {
    try { this.devices.set((await this.browser.devices()).filter(d => d.kind === 'audioinput' || d.kind === 'videoinput')); }
    catch { this.notice.set('Device names become available after you allow camera or microphone access.'); }
  }
  private syncState(): Promise<void> {
    return this.screenOn() ? this.room.setPresentationState(this.microphoneOn(), true) : this.room.setMediaState(this.microphoneOn(), this.cameraOn());
  }

  constructor() {
    this.room.mediaSignals.pipe(takeUntilDestroyed(this.destroy)).subscribe(message => {
      if (this.status() === 'starting') { if (this.early.length < 200) this.early.push(message); return; }
      this.receive(message.from, message.signal);
    });
    this.room.mediaReset.pipe(takeUntilDestroyed(this.destroy)).subscribe(() => {
      if (this.status() !== 'off') this.notice.set('Audio/video disconnected. Connect again when you are ready.');
      this.cleanup();
    });
    effect(() => {
      const state = this.room.state(); const status = this.status();
      if (status === 'on' && state?.mediaAllowed === false) { this.notice.set('Audio/video was disabled for this meeting. Your attendance continues.'); void this.stop(); return; }
      if (status === 'on' && state) this.reconcile(state.mediaPeers ?? []);
    });
    this.destroy.onDestroy(() => this.cleanup());
  }

  async start(mode: 'video' | 'audio' | 'listen'): Promise<void> {
    if (this.status() !== 'off' || this.room.status() !== 'joined') return;
    if (this.room.state()?.mediaAllowed === false) { this.error.set('Audio/video is disabled for this meeting. Attendance is still available.'); return; }
    this.error.set(''); this.notice.set('');
    if (!this.browser.supported()) { this.error.set('This browser cannot open media. Use an up-to-date browser over HTTPS (or localhost).'); return; }
    const generation = ++this.generation; this.status.set('starting');
    try {
      const stream = mode === 'listen' ? this.browser.stream() : await this.browser.capture({ audio: this.audioConstraints(), video: mode === 'video' ? this.videoConstraints() : false });
      if (generation !== this.generation) { stream.getTracks().forEach(t => t.stop()); return; }
      this.local.set(stream); this.watchTracks(stream); this.readControls();
      const welcome = await this.room.joinMedia(this.microphoneOn(), this.cameraOn());
      // A pending JoinMedia may finish after Stop. Server invocation order makes LeaveMedia safe.
      if (generation !== this.generation) return;
      this.ownId = welcome.peerId; this.configuration = welcome.configuration; this.status.set('on');
      this.reconcile(welcome.peers); void this.refreshDevices();
      const messages = this.early; this.early = []; messages.forEach(m => this.receive(m.from, m.signal));
      if (welcome.configuration.expiresAt) this.expiry = setTimeout(() => {
        this.notice.set('Relay credentials expired. Connect audio/video again to renew them.'); void this.stop();
      }, Math.max(0, Date.parse(welcome.configuration.expiresAt) - Date.now() - 60000));
    } catch (error) {
      if (generation !== this.generation) return;
      this.error.set(this.explain(error)); this.cleanup();
      try { await this.room.leaveMedia(); } catch { }
    }
  }

  async stop(): Promise<void> {
    this.cleanup();
    try { await this.room.leaveMedia(); } catch { /* The room lease also removes disconnected peers. */ }
  }

  async toggle(kind: 'audio' | 'video'): Promise<void> {
    if (this.status() !== 'on' || this.changing() || kind === 'video' && this.screenOn()) return;
    const generation = this.generation; this.changing.set(true); this.error.set('');
    try {
      const stream = this.local()!;
      const tracks = kind === 'audio' ? stream.getAudioTracks() : stream.getVideoTracks();
      const existing = tracks.find(t => t.readyState === 'live');
      if (existing && kind === 'audio') existing.enabled = !existing.enabled;
      else if (existing) {
        existing.onended = null; existing.stop(); stream.removeTrack(existing);
        await Promise.all([...this.links.values()].map(link => link.video.replaceTrack(null)));
      } else {
        const captured = await this.browser.capture(kind === 'audio' ? { audio: this.audioConstraints() } : { video: this.videoConstraints() });
        if (generation !== this.generation) { captured.getTracks().forEach(t => t.stop()); return; }
        this.watchTracks(captured);
        const track = captured.getTracks()[0]; stream.addTrack(track);
        await Promise.all([...this.links.values()].map(link => (kind === 'audio' ? link.audio : link.video).replaceTrack(track)));
      }
      if (generation !== this.generation) return;
      this.readControls(); await this.syncState();
    } catch (error) {
      if (generation === this.generation) {
        this.error.set(this.explain(error)); this.readControls();
        // Close media on sender/metadata failure so the UI never claims an unsent mute state.
        if (!(error instanceof DOMException && ['NotAllowedError', 'NotFoundError', 'NotReadableError'].includes(error.name))) await this.stop();
      }
    } finally { if (generation === this.generation) this.changing.set(false); }
  }


  async chooseDevice(kind: 'audio' | 'video', deviceId: string): Promise<void> {
    if (this.changing() || this.status() === 'starting' || kind === 'video' && this.screenOn()) return;
    const selected = kind === 'audio' ? this.microphoneDevice : this.cameraDevice;
    const previous = selected(); selected.set(deviceId);
    const old = (kind === 'audio' ? this.local()?.getAudioTracks() : this.local()?.getVideoTracks())?.find(t => t.readyState === 'live');
    // Selecting an unused device does not activate it. Muted microphones remain muted.
    if (this.status() !== 'on' || !old) return;
    const generation = this.generation; this.changing.set(true); this.error.set('');
    let captured: MediaStream | undefined;
    try {
      captured = await this.browser.capture(kind === 'audio' ? { audio: this.audioConstraints() } : { video: this.videoConstraints() });
      if (generation !== this.generation) return;
      const track = captured.getTracks().find(t => t.kind === kind);
      if (!track) throw new Error('The selected device did not supply media.');
      track.enabled = old.enabled;
      const stream = this.local()!; old.onended = null; old.stop(); stream.removeTrack(old); stream.addTrack(track);
      await Promise.all([...this.links.values()].map(link => (kind === 'audio' ? link.audio : link.video).replaceTrack(track)));
      if (generation !== this.generation) return;
      this.watchTracks(captured); this.readControls(); await this.syncState();
      captured = undefined; void this.refreshDevices();
    } catch (e) {
      if (generation === this.generation) {
        selected.set(previous); this.error.set(this.explain(e));
        if (captured) await this.stop();
      }
    } finally {
      captured?.getTracks().forEach(t => t.stop());
      if (generation === this.generation) this.changing.set(false);
    }
  }

  async shareScreen(): Promise<void> {
    if (this.status() !== 'on' || this.changing() || this.screenOn() || !this.sharingSupported) return;
    const generation = this.generation; this.changing.set(true); this.error.set(''); this.notice.set('');
    let captured: MediaStream | undefined;
    try {
      // Remains directly in the click handler, preserving the browser's required user activation.
      captured = await this.browser.display();
      if (generation !== this.generation) return;
      const track = captured.getVideoTracks()[0];
      if (!track || track.readyState !== 'live') throw new Error('The selected screen is no longer available.');
      const stream = this.local()!;
      for (const old of stream.getVideoTracks()) { old.onended = null; old.stop(); stream.removeTrack(old); }
      stream.addTrack(track); this.screenTrack = track;
      track.onended = () => { void this.stopScreen(); };
      await Promise.all([...this.links.values()].map(link => link.video.replaceTrack(track)));
      if (generation !== this.generation) return;
      this.readControls(); await this.room.setPresentationState(this.microphoneOn(), true);
      if (track.readyState !== 'live') await this.stopScreen();
      captured = undefined;
    } catch (e) {
      if (generation === this.generation) {
        this.error.set(e instanceof DOMException && e.name === 'NotAllowedError' ? 'Screen sharing was cancelled or not allowed. Your call continues.' : this.explain(e));
        if (captured) await this.stop();
      }
    } finally {
      captured?.getTracks().forEach(t => t.stop());
      if (generation === this.generation) this.changing.set(false);
    }
  }

  async stopScreen(): Promise<void> {
    const track = this.screenTrack; if (!track) return;
    const generation = this.generation; this.changing.set(true); this.screenTrack = undefined;
    track.onended = null; track.stop(); this.local()?.removeTrack(track); this.readControls();
    try {
      await Promise.all([...this.links.values()].map(link => link.video.replaceTrack(null)));
      if (generation !== this.generation) return;
      await this.room.setPresentationState(this.microphoneOn(), false);
      this.notice.set('Screen sharing stopped. Your camera stays off; turn it on when you are ready.');
    } catch { if (generation === this.generation) { this.error.set('Screen sharing disconnected. Reconnect audio/video to continue.'); await this.stop(); } }
    finally { if (generation === this.generation) this.changing.set(false); }
  }

  retry(): void {
    this.error.set('');
    for (const link of this.links.values()) { link.retries = 0; link.pc.restartIce(); this.armRetry(link); }
  }

  private watchTracks(stream: MediaStream): void {
    stream.getTracks().forEach(track => track.onended = () => {
      if (this.status() !== 'on') return;
      this.readControls(); this.notice.set('A camera or microphone stopped. Use its control to reconnect it.');
      void this.syncState().catch(() => this.stop());
    });
  }
  private readControls(): void {
    this.microphoneOn.set(!!this.local()?.getAudioTracks().some(t => t.enabled && t.readyState === 'live'));
    this.screenOn.set(!!this.screenTrack && this.screenTrack.readyState === 'live');
    this.cameraOn.set(!!this.local()?.getVideoTracks().some(t => t !== this.screenTrack && t.enabled && t.readyState === 'live'));
  }
  private reconcile(peers: MediaPeer[]): void {
    if (!this.ownId || this.status() !== 'on') return;
    if (!peers.some(p => p.peerId === this.ownId)) { this.cleanup(); return; }
    for (const [id, link] of this.links) if (!peers.some(p => p.peerId === id)) { this.closeLink(link); this.links.delete(id); }
    for (const peer of peers) if (peer.peerId !== this.ownId && !this.links.has(peer.peerId)) this.createLink(peer.peerId);
    this.render(peers);
  }
  private render(peers = this.room.state()?.mediaPeers ?? []): void {
    this.tiles.set(peers.filter(p => this.links.has(p.peerId)).map(peer => {
      const link = this.links.get(peer.peerId)!; return { peer, stream: link.stream, state: link.pc.connectionState };
    }));
  }
  private createLink(id: string): Link {
    const pc = this.browser.connection(this.configuration); const stream = this.browser.stream();
    const local = this.local()!;
    const audio = pc.addTransceiver('audio', { direction: 'sendrecv', streams: [local] }).sender;
    const video = pc.addTransceiver('video', { direction: 'sendrecv', streams: [local] }).sender;
    const link: Link = { id, pc, stream, audio, video, makingOffer: false, ignoreOffer: false, answering: false, pending: [], queue: Promise.resolve(), retries: 0 };
    this.links.set(id, link);
    const current = () => this.links.get(id) === link && this.status() === 'on';
    pc.onicecandidate = event => { if (event.candidate && current()) void this.room.sendMediaSignal(id, { candidate: event.candidate.toJSON() }).catch(() => this.signalFailure(link)); };
    pc.ontrack = event => { if (current() && !stream.getTracks().includes(event.track)) { stream.addTrack(event.track); this.render(); } };
    pc.onconnectionstatechange = () => {
      if (!current()) return;
      this.render();
      if (pc.connectionState === 'connected') { clearTimeout(link.timer); link.timer = undefined; link.retries = 0; }
      else if (['failed', 'disconnected', 'connecting'].includes(pc.connectionState)) this.armRetry(link);
    };
    // One queue per peer prevents local negotiation racing remote description/ICE processing.
    pc.onnegotiationneeded = () => this.enqueue(link, async () => {
      if (pc.signalingState !== 'stable') return;
      try { link.makingOffer = true; await pc.setLocalDescription(); await this.room.sendMediaSignal(id, { description: pc.localDescription!.toJSON() }); }
      finally { link.makingOffer = false; }
    });
    this.enqueue(link, async () => {
      await audio.replaceTrack(local.getAudioTracks().find(t => t.readyState === 'live') ?? null);
      await video.replaceTrack(local.getVideoTracks().find(t => t.readyState === 'live') ?? null);
    });
    this.armRetry(link);
    return link;
  }
  private receive(id: string, signal: MediaSignal): void {
    if (this.status() !== 'on' || id === this.ownId) return;
    const peers = this.room.state()?.mediaPeers ?? [];
    let link = this.links.get(id);
    if (!link && peers.some(p => p.peerId === id)) link = this.createLink(id);
    if (!link) return;
    const active = link;
    this.enqueue(active, async () => {
      const pc = active.pc;
      if (signal.description) {
        const description = signal.description;
        const ready = !active.makingOffer && (pc.signalingState === 'stable' || active.answering);
        active.ignoreOffer = this.ownId < id && description.type === 'offer' && !ready;
        if (active.ignoreOffer) { active.pending = []; return; }
        active.answering = description.type === 'answer';
        try { await pc.setRemoteDescription(description); } finally { active.answering = false; }
        for (const candidate of active.pending.splice(0)) await pc.addIceCandidate(candidate);
        if (description.type === 'offer') { await pc.setLocalDescription(); await this.room.sendMediaSignal(id, { description: pc.localDescription!.toJSON() }); }
      } else if (signal.candidate && !active.ignoreOffer) {
        if (pc.remoteDescription) {
          // Candidates belonging to a rolled-back offer can arrive late; ignore only obsolete generations.
          const fragment = signal.candidate.usernameFragment;
          if (!fragment || pc.remoteDescription.sdp.includes('a=ice-ufrag:' + fragment)) await pc.addIceCandidate(signal.candidate);
        } else if (active.pending.length < 100) active.pending.push(signal.candidate);
      }
    });
  }
  private enqueue(link: Link, work: () => Promise<void>): void {
    link.queue = link.queue.then(async () => { if (this.links.get(link.id) === link) await work(); }).catch(() => this.signalFailure(link));
  }
  private signalFailure(link: Link): void {
    if (this.links.get(link.id) !== link) return;
    this.error.set('A media connection was interrupted. Retry connections, or disconnect and connect audio/video again.');
  }
  private armRetry(link: Link): void {
    if (link.timer || this.links.get(link.id) !== link) return;
    link.timer = setTimeout(() => {
      link.timer = undefined;
      if (this.links.get(link.id) !== link || link.pc.connectionState === 'connected') return;
      if (link.retries++ < 2) { link.pc.restartIce(); this.armRetry(link); }
      else this.error.set('Media could not connect. Retry connections. If callers are on different networks, ask the administrator to check the TURN relay.');
    }, 12000);
  }
  private closeLink(link: Link): void {
    clearTimeout(link.timer); link.pc.onicecandidate = null; link.pc.onnegotiationneeded = null; link.pc.ontrack = null; link.pc.onconnectionstatechange = null;
    link.pc.close(); link.stream.getTracks().forEach(t => t.stop());
  }
  private cleanup(): void {
    ++this.generation; clearTimeout(this.expiry); this.expiry = undefined;
    this.links.forEach(link => this.closeLink(link)); this.links.clear();
    this.local()?.getTracks().forEach(t => { t.onended = null; t.stop(); });
    this.screenTrack = undefined; this.screenOn.set(false);
    this.local.set(null); this.tiles.set([]); this.early = []; this.ownId = ''; this.status.set('off'); this.changing.set(false); this.microphoneOn.set(false); this.cameraOn.set(false);
  }
  private explain(error: unknown): string {
    if (error instanceof DOMException) {
      if (error.name === 'NotAllowedError') return 'Camera or microphone permission was denied. Allow access in browser settings, or choose Listen only.';
      if (error.name === 'NotFoundError') return 'No matching camera or microphone was found. Try Audio only or Listen only.';
      if (error.name === 'NotReadableError') return 'Your camera or microphone is busy or unavailable. Close other apps using it, then retry.';
    }
    return error instanceof Error ? error.message.replace(/^.*HubException:\s*/, '') : 'Unable to connect audio/video. Try again.';
  }
}
