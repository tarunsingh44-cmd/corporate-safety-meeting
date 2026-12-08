import { Component, inject } from '@angular/core';
import { MeetingMedia } from './meeting-media';
@Component({selector:'app-room-devices',standalone:false,template:`
  <details (toggle)="opened($event)"><summary>Camera &amp; microphone settings</summary>
    <p>Choose your devices. Device names appear after browser permission is granted. Selecting a device does not turn it on.</p>
    <div class="device-grid"><div><label for="room-mic">Microphone</label><select id="room-mic" [ngModel]="media.microphoneDevice()" (ngModelChange)="media.chooseDevice('audio',$event)" [disabled]="media.changing() || media.status()==='starting'"><option value="">System default</option><ng-container *ngFor="let d of media.devices();let i=index"><option *ngIf="d.kind==='audioinput' && d.deviceId" [value]="d.deviceId">{{d.label || 'Microphone '+(i+1)}}</option></ng-container></select></div>
    <div><label for="room-camera">Camera</label><select id="room-camera" [ngModel]="media.cameraDevice()" (ngModelChange)="media.chooseDevice('video',$event)" [disabled]="media.changing() || media.screenOn() || media.status()==='starting'"><option value="">System default</option><ng-container *ngFor="let d of media.devices();let i=index"><option *ngIf="d.kind==='videoinput' && d.deviceId" [value]="d.deviceId">{{d.label || 'Camera '+(i+1)}}</option></ng-container></select></div></div>
    <button class="btn btn-secondary" (click)="media.refreshDevices()">Refresh device list</button>
  </details>`,styles:[`:host{display:block;margin-top:16px}details{background:#f5f8fb;color:#203249;padding:14px;border-radius:10px}summary{cursor:pointer;font-weight:600;min-height:28px}p{font-size:.875rem}.device-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:14px}label{display:block;margin-bottom:6px}select{width:100%}@media(max-width:600px){.device-grid{grid-template-columns:1fr}}`]})
export class RoomDevices {
  readonly media=inject(MeetingMedia);
  opened(event:Event):void {if((event.target as HTMLDetailsElement).open)void this.media.refreshDevices();}
}
