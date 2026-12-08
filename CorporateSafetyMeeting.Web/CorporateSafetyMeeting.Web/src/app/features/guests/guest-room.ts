import {Component,DestroyRef,HostListener,OnInit,inject,signal} from '@angular/core';
import {HubConnectionBuilder,LogLevel} from '@microsoft/signalr';
import {RoomClient,ROOM_CONNECTION} from '../meetings/meeting-room/room-client';import {MeetingMedia} from '../meetings/meeting-room/meeting-media';import {GuestSession} from './guest-session';
@Component({selector:'app-guest-room',standalone:false,templateUrl:'./guest-room.html',styleUrl:'./guest-room.css',providers:[GuestSession,RoomClient,MeetingMedia,{provide:ROOM_CONNECTION,useValue:()=>new HubConnectionBuilder().withUrl('/guestHub').withAutomaticReconnect([0,2000,5000,10000]).configureLogging(LogLevel.Error).build()}]})
export class GuestRoom implements OnInit{
 readonly session=inject(GuestSession);readonly room=inject(RoomClient);readonly media=inject(MeetingMedia);private readonly destroy=inject(DestroyRef);
 readonly loading=signal(false);readonly error=signal('');readonly hasLink=signal(false);private token='';
 ngOnInit():void{this.captureLink();
  this.destroy.onDestroy(()=>{this.token='';void this.room.disconnect();});void this.refresh();}
 private captureLink():boolean{const token=location.hash.slice(1);if(!token)return false;this.token=token;this.hasLink.set(true);history.replaceState(history.state,'',location.pathname+location.search);return true;}
 @HostListener('window:hashchange') replacementLink():void{if(this.captureLink()){this.loading.set(true);void (async()=>{await this.resetRoom();await this.refresh();})();}}
 private async resetRoom():Promise<void>{if(this.room.status()==='joined')await this.room.leave();else await this.room.disconnect();this.room.message.set('');}
 async refresh():Promise<void>{this.loading.set(true);this.error.set('');try{await this.session.load();}catch(e){this.failure(e);}finally{this.loading.set(false);}}
 async redeem():Promise<void>{if(this.loading()||!this.token)return;this.loading.set(true);this.error.set('');
  try{await this.resetRoom();await this.session.redeem(this.token);this.token='';this.hasLink.set(false);this.room.ended.set(false);}catch(e){this.failure(e);}finally{this.loading.set(false);}}
 async join():Promise<void>{const d=this.session.data();if(!this.loading()&&d?.guest&&d.meeting?.status==='Active')await this.room.join(d.guest.meetingOccurrenceId);}
 async leave():Promise<void>{await this.room.leave();await this.refresh();}
 async logout():Promise<void>{if(this.loading())return;this.loading.set(true);this.error.set('');try{await this.room.leave();await this.session.logout();}catch(e){this.failure(e);}finally{this.loading.set(false);}}
 private failure(e:unknown):void{const error=e as {error?:{message?:string};message?:string};this.error.set(error.error?.message||error.message||'Guest access could not be opened. Ask the organizer for a new link.');}
 readonly trackPeer=(_:number,t:{peer:{peerId:string}})=>t.peer.peerId;
}
