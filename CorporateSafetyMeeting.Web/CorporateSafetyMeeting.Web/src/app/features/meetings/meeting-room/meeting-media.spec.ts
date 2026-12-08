import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { MEDIA_BROWSER, MeetingMedia } from './meeting-media';
import { RoomClient } from './room-client';

class Track {
  enabled = true; readyState = 'live'; onended: (() => void) | null = null;
  constructor(readonly kind: string) { }
  stop = vi.fn(() => this.readyState = 'ended');
}
class Stream {
  constructor(private tracks: Track[] = []) { }
  getTracks() { return [...this.tracks]; } getAudioTracks() { return this.tracks.filter(t => t.kind === 'audio'); } getVideoTracks() { return this.tracks.filter(t => t.kind === 'video'); }
  addTrack(track: Track) { this.tracks.push(track); } removeTrack(track: Track) { this.tracks = this.tracks.filter(t => t !== track); }
}
class Peer {
  connectionState = 'new'; signalingState = 'stable'; localDescription: any; remoteDescription: any;
  onicecandidate: any; ontrack: any; onnegotiationneeded: any; onconnectionstatechange: any;
  senders: any[] = [];
  addTransceiver() { const sender = { replaceTrack: vi.fn().mockResolvedValue(undefined) }; this.senders.push(sender); return { sender }; }
  close = vi.fn(() => { this.connectionState = 'closed'; }); restartIce = vi.fn(); addIceCandidate = vi.fn().mockResolvedValue(undefined);
  setLocalDescription = vi.fn(async () => { const type = this.signalingState === 'have-remote-offer' ? 'answer' : 'offer'; this.localDescription = { type, sdp: 'local', toJSON: () => ({ type, sdp: 'local' }) }; this.signalingState = type === 'offer' ? 'have-local-offer' : 'stable'; });
  setRemoteDescription = vi.fn(async (description: any) => { this.remoteDescription = description; this.signalingState = description.type === 'offer' ? 'have-remote-offer' : 'stable'; });
}
const own = { peerId: 'b', employeeId: 1, employeeName: 'You', microphoneOn: true, cameraOn: true };
const other = { peerId: 'a', employeeId: 2, employeeName: 'Other', microphoneOn: true, cameraOn: true };
const flush = async () => { for (let i=0;i<20;i++) await Promise.resolve(); };

describe('WebRTC media lifecycle and negotiation', () => {
  let media: MeetingMedia, room: any, browser: any, peers: Peer[], stream: Stream;
  beforeEach(() => {
    vi.useFakeTimers(); peers = []; stream = new Stream([new Track('audio'), new Track('video')]);
    room = { status: signal('joined'), state: signal({ mediaPeers: [own, other] }), mediaSignals: new Subject(), mediaReset: new Subject(),
      joinMedia: vi.fn().mockResolvedValue({ peerId: own.peerId, peers: [own, other], configuration: { iceServers: [] } }),
      setPresentationState: vi.fn().mockResolvedValue(undefined), leaveMedia: vi.fn().mockResolvedValue(undefined), setMediaState: vi.fn().mockResolvedValue(undefined), sendMediaSignal: vi.fn().mockResolvedValue(undefined) };
    browser = { canShare:()=>true, display:vi.fn(), devices:vi.fn().mockResolvedValue([]), supported: () => true, capture: vi.fn().mockResolvedValue(stream), stream: () => new Stream(), connection: vi.fn(() => { const pc = new Peer(); peers.push(pc); return pc; }) };
    TestBed.configureTestingModule({ providers: [MeetingMedia, { provide: RoomClient, useValue: room }, { provide: MEDIA_BROWSER, useValue: browser }] }); media = TestBed.inject(MeetingMedia);
  });
  afterEach(async () => { await media.stop(); TestBed.resetTestingModule(); vi.useRealTimers(); });
  it('captures only after an explicit start and listen-only opens no devices', async () => {
    expect(browser.capture).not.toHaveBeenCalled(); await media.start('listen'); await flush();
    expect(browser.capture).not.toHaveBeenCalled(); expect(room.joinMedia).toHaveBeenCalledWith(false,false); expect(media.status()).toBe('on'); expect(peers).toHaveLength(1);
  });
  it('does not request devices when the meeting is attendance-only', async () => {
    room.state.set({mediaAllowed:false,mediaPeers:[]});await media.start('video');
    expect(browser.capture).not.toHaveBeenCalled();expect(room.joinMedia).not.toHaveBeenCalled();expect(media.status()).toBe('off');
  });
  it('releases every device and peer immediately when the room reconnects or closes', async () => {
    await media.start('video'); room.mediaReset.next();
    expect(stream.getTracks().every(t=>t.readyState==='ended')).toBe(true); expect(peers[0].close).toHaveBeenCalled(); expect(media.status()).toBe('off'); expect(media.local()).toBeNull();
    room.status.set('joined'); await flush(); expect(browser.capture).toHaveBeenCalledTimes(1);
  });
  it('cancels a pending permission prompt without allowing late capture to join', async () => {
    let resolve!: (stream: Stream) => void; browser.capture.mockReturnValue(new Promise(r=>resolve=r));
    const start=media.start('video'); await media.stop(); resolve(stream); await start;
    expect(stream.getTracks().every(t=>t.readyState==='ended')).toBe(true); expect(room.joinMedia).not.toHaveBeenCalled(); expect(media.status()).toBe('off');
  });
  it('cleans captured tracks after a rejected server media join', async () => {
    room.joinMedia.mockRejectedValue(new Error('HubException: Audio/video is full.')); await media.start('video');
    expect(media.error()).toBe('Audio/video is full.');expect(stream.getTracks().every(t=>t.readyState==='ended')).toBe(true);expect(media.local()).toBeNull();
  });
  it('explains denied permission and permits a subsequent listen-only attempt', async () => {
    browser.capture.mockRejectedValue(new DOMException('denied','NotAllowedError'));await media.start('video');expect(media.error()).toContain('permission was denied');
    expect(room.joinMedia).not.toHaveBeenCalled();await media.start('listen');expect(media.status()).toBe('on');
  });
  it('mutes audio and stops camera capture, then replaces the sender track when camera resumes', async () => {
    await media.start('video');await flush();await media.toggle('audio');expect(stream.getAudioTracks()[0].enabled).toBe(false);expect(room.setMediaState).toHaveBeenLastCalledWith(false,true);
    const old=stream.getVideoTracks()[0];await media.toggle('video');expect(old.readyState).toBe('ended');expect(peers[0].senders[1].replaceTrack).toHaveBeenLastCalledWith(null);
    const next=new Track('video');browser.capture.mockResolvedValue(new Stream([next]));await media.toggle('video');expect(peers[0].senders[1].replaceTrack).toHaveBeenLastCalledWith(next);expect(media.cameraOn()).toBe(true);
  });
  it('stops a late camera acquisition after leaving', async () => {
    await media.start('listen');let resolve!: (stream: Stream)=>void;browser.capture.mockReturnValue(new Promise(r=>resolve=r));
    const toggle=media.toggle('video');await media.stop();const late=new Track('video');resolve(new Stream([late]));await toggle;expect(late.readyState).toBe('ended');expect(media.status()).toBe('off');
  });
  it('buffers ICE until an offer supplies the remote description and sends an answer', async () => {
    await media.start('video');room.mediaSignals.next({from:'a',signal:{candidate:{candidate:'candidate:x',sdpMid:'0',sdpMLineIndex:0}}});await flush();expect(peers[0].addIceCandidate).not.toHaveBeenCalled();
    room.mediaSignals.next({from:'a',signal:{description:{type:'offer',sdp:'remote'}}});await flush();expect(peers[0].addIceCandidate).toHaveBeenCalledTimes(1);expect(room.sendMediaSignal).toHaveBeenCalledWith('a',{description:{type:'answer',sdp:'local'}});
  });
  it('accepts a colliding offer on the polite peer and ignores it on the impolite peer', async () => {
    await media.start('video');await peers[0].onnegotiationneeded();await flush();expect(peers[0].signalingState).toBe('have-local-offer');
    room.mediaSignals.next({from:'a',signal:{description:{type:'offer',sdp:'remote'}}});await flush();expect(peers[0].setRemoteDescription).toHaveBeenCalled();
    await media.stop();room.state.set({mediaPeers:[{...own,peerId:'0'},other]});room.joinMedia.mockResolvedValue({peerId:'0',peers:[{...own,peerId:'0'},other],configuration:{}});
    await media.start('listen');peers[1].onnegotiationneeded();await flush();room.mediaSignals.next({from:'a',signal:{description:{type:'offer',sdp:'remote'}}});await flush();expect(peers[1].setRemoteDescription).not.toHaveBeenCalled();
  });
  it('ignores signals from unknown or departed peers', async () => {
    await media.start('listen');room.mediaSignals.next({from:'outsider',signal:{description:{type:'offer',sdp:'remote'}}});await flush();expect(peers).toHaveLength(1);expect(peers[0].setRemoteDescription).not.toHaveBeenCalled();
    room.state.set({mediaPeers:[own]});TestBed.tick();expect(peers[0].close).toHaveBeenCalled();room.mediaSignals.next({from:'a',signal:{description:{type:'offer',sdp:'remote'}}});await flush();expect(peers).toHaveLength(1);
  });
  it('processes an offer received before the media welcome response', async () => {
    let welcome!: (value: unknown)=>void;room.joinMedia.mockReturnValue(new Promise(r=>welcome=r));
    const start=media.start('listen');await flush();room.mediaSignals.next({from:'a',signal:{description:{type:'offer',sdp:'remote'}}});
    expect(peers).toHaveLength(0);welcome({peerId:'b',peers:[own,other],configuration:{}});await start;await flush();
    expect(peers[0].setRemoteDescription).toHaveBeenCalledWith({type:'offer',sdp:'remote'});expect(media.error()).toBe('');
  });
  it('does not revive media when a pending server join completes after room closure', async () => {
    let welcome!: (value: unknown)=>void;room.joinMedia.mockReturnValue(new Promise(r=>welcome=r));
    const start=media.start('video');await flush();room.mediaReset.next();welcome({peerId:'b',peers:[own,other],configuration:{}});await start;
    expect(media.status()).toBe('off');expect(peers).toHaveLength(0);expect(stream.getTracks().every(t=>t.readyState==='ended')).toBe(true);
  });
  it('limits automatic ICE retries and cancels timers on cleanup', async () => {
    await media.start('listen');await vi.advanceTimersByTimeAsync(37000);expect(peers[0].restartIce).toHaveBeenCalledTimes(2);expect(media.error()).toContain('TURN relay');
    await media.stop();await vi.advanceTimersByTimeAsync(60000);expect(peers[0].restartIce).toHaveBeenCalledTimes(2);
  });
  it('shares a screen instead of camera and leaves the camera off when stopped',async()=>{
    await media.start('video');await flush();const old=stream.getVideoTracks()[0],screen=new Track('video');browser.display.mockResolvedValue(new Stream([screen]));
    await media.shareScreen();expect(old.readyState).toBe('ended');expect(media.screenOn()).toBe(true);expect(media.cameraOn()).toBe(false);
    expect(peers[0].senders[1].replaceTrack).toHaveBeenLastCalledWith(screen);expect(room.setPresentationState).toHaveBeenLastCalledWith(true,true);
    await media.toggle('video');expect(browser.capture).toHaveBeenCalledTimes(1);
    await media.stopScreen();expect(screen.readyState).toBe('ended');expect(media.screenOn()).toBe(false);expect(media.cameraOn()).toBe(false);
    expect(room.setPresentationState).toHaveBeenLastCalledWith(true,false);
  });
  it('preserves the call when screen selection is cancelled',async()=>{
    await media.start('video');browser.display.mockRejectedValue(new DOMException('cancelled','NotAllowedError'));await media.shareScreen();
    expect(media.status()).toBe('on');expect(media.cameraOn()).toBe(true);expect(media.screenOn()).toBe(false);expect(media.error()).toContain('cancelled');
  });
  it('stops a screen acquired after the user leaves',async()=>{
    await media.start('listen');let resolve!:(s:Stream)=>void;browser.display.mockReturnValue(new Promise(r=>resolve=r));const pending=media.shareScreen();
    await media.stop();const screen=new Track('video');resolve(new Stream([screen]));await pending;expect(screen.readyState).toBe('ended');expect(media.screenOn()).toBe(false);
  });
  it('handles the browser stop-sharing control and room cleanup',async()=>{
    await media.start('listen');const screen=new Track('video');browser.display.mockResolvedValue(new Stream([screen]));await media.shareScreen();
    screen.readyState='ended';screen.onended!();await flush();expect(media.screenOn()).toBe(false);expect(room.setPresentationState).toHaveBeenLastCalledWith(false,false);
    const next=new Track('video');browser.display.mockResolvedValue(new Stream([next]));await media.shareScreen();room.mediaReset.next();expect(next.readyState).toBe('ended');expect(media.screenOn()).toBe(false);
  });
  it('selects devices without capture and preserves microphone mute during replacement',async()=>{
    await media.chooseDevice('audio','mic-2');expect(browser.capture).not.toHaveBeenCalled();await media.start('video');
    expect(browser.capture.mock.calls[0][0].audio.deviceId).toEqual({exact:'mic-2'});await media.toggle('audio');const old=stream.getAudioTracks()[0],next=new Track('audio');
    browser.capture.mockResolvedValue(new Stream([next]));await media.chooseDevice('audio','mic-3');
    expect(next.enabled).toBe(false);expect(old.readyState).toBe('ended');expect(peers[0].senders[0].replaceTrack).toHaveBeenLastCalledWith(next);
  });
  it('keeps the current device after a failed selection and stops captures completing after leave',async()=>{
    await media.start('video');browser.capture.mockRejectedValueOnce(new DOMException('gone','NotFoundError'));await media.chooseDevice('video','missing');
    expect(media.cameraDevice()).toBe('');expect(media.status()).toBe('on');expect(media.cameraOn()).toBe(true);
    let resolve!:(s:Stream)=>void;browser.capture.mockReturnValue(new Promise(r=>resolve=r));const pending=media.chooseDevice('video','new');
    await media.stop();const late=new Track('video');resolve(new Stream([late]));await pending;expect(late.readyState).toBe('ended');
  });

});
