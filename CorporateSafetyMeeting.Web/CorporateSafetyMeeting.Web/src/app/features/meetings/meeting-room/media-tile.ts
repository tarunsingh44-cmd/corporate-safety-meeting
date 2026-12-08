import { AfterViewInit, Component, ElementRef, Input, OnChanges, OnDestroy, ViewChild, signal } from '@angular/core';

@Component({ selector: 'app-media-tile', standalone: false, template: `
  <div class="tile" [class.local]="local" [class.screen]="screen">
    <video #video autoplay playsinline [muted]="local" [class.hidden-camera]="!camera" [attr.aria-label]="name + (local ? ' preview' : ' video')" (loadedmetadata)="play()"></video>
    <div *ngIf="!camera" class="placeholder" aria-hidden="true">{{ name.charAt(0).toUpperCase() }}</div>
    <div class="label"><strong>{{ local ? 'You' : name }}</strong><span>{{ microphone ? 'Mic on' : 'Muted' }} &middot; {{ screen ? 'Sharing screen' : camera ? 'Camera on' : 'Camera off' }}</span><small *ngIf="!local">{{ state }}</small></div>
    <button *ngIf="blocked()" type="button" class="play btn btn-secondary" (click)="play()">Play audio/video</button>
  </div>`, styles: [`
  :host{display:block;min-width:0}.tile{position:relative;aspect-ratio:16/9;border-radius:12px;overflow:hidden;background:#102b3a;border:1px solid #244454;color:#fff}
  video{width:100%;height:100%;object-fit:cover}.local video{transform:scaleX(-1)}.hidden-camera{opacity:0}
  .screen video{object-fit:contain;transform:none}.screen .label{padding:8px;background:rgba(5,17,27,.82)}
  .placeholder{position:absolute;inset:0;display:grid;place-items:center;font-size:3rem;color:#b6e9db;background:radial-gradient(circle at 50% 35%,#245560,#102b3a 70%)}
  .label{position:absolute;bottom:0;left:0;right:0;padding:25px 16px 14px;background:linear-gradient(transparent,rgba(5,17,27,.92));display:flex;flex-direction:column;gap:4px}
  strong{font-size:.95rem;overflow-wrap:anywhere}span,small{font-size:.75rem;color:#d4e8ee}.play{position:absolute;left:12px;top:12px;max-width:calc(100% - 24px)}
  `] })
export class MediaTileComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() stream: MediaStream | null = null;
  @Input() name = ''; @Input() local = false; @Input() camera = false; @Input() microphone = false; @Input() state = '';
  @Input() screen = false;
  @ViewChild('video') video?: ElementRef<HTMLVideoElement>;
  readonly blocked = signal(false);
  ngAfterViewInit(): void { this.bind(); }
  ngOnChanges(): void { this.bind(); }
  ngOnDestroy(): void { if (this.video) this.video.nativeElement.srcObject = null; }
  play(): void {
    const video = this.video?.nativeElement;
    if (!video?.srcObject) return;
    if (!this.stream?.getTracks().length) { this.blocked.set(false); return; }
    void video.play().then(() => this.blocked.set(false)).catch(error => { if (error.name === 'NotAllowedError') this.blocked.set(true); });
  }
  private bind(): void {
    const video = this.video?.nativeElement;
    if (!video) return;
    video.muted = this.local;
    if (video.srcObject !== this.stream) { video.srcObject = this.stream; this.play(); }
  }
}
