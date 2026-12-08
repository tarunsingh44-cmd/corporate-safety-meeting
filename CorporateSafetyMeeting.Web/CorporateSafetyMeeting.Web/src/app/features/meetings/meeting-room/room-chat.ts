import { Component, effect, inject } from '@angular/core';
import { RoomClient } from './room-client';
@Component({selector:'app-room-chat',standalone:false,template:`
  <section class="panel"><h2>Meeting chat</h2><p class="hint">Visible to everyone in this room. The latest 100 messages are kept while people remain connected. Chat clears when the room empties or the server restarts; record decisions in minutes.</p>
    <div class="messages" role="log" aria-label="Meeting chat" aria-live="polite" tabindex="0"><p *ngIf="!room.chat().length" class="hint">No messages yet.</p><article *ngFor="let m of room.chat();trackBy:track"><div><strong>{{m.name}}{{m.guestId?' (Guest)':''}}</strong><time>{{m.sentOn | date:'HH:mm:ss':'UTC'}} UTC</time></div><p>{{m.text}}</p></article></div>
    <p *ngIf="room.chatError()" class="alert alert-error" role="alert">{{room.chatError()}}</p>
    <form (ngSubmit)="send()"><label for="chat-message">Message to the room</label><textarea id="chat-message" name="message" rows="2" maxlength="2000" [(ngModel)]="text" [disabled]="room.sendingChat() || room.status()!=='joined'" placeholder="Share a question or useful information"></textarea><div class="send-row"><small>{{text.length}} / 2,000</small><button class="btn btn-primary" type="submit" [disabled]="!text.trim() || room.sendingChat() || room.status()!=='joined'">{{room.sendingChat() ? 'Sending...' : 'Send message'}}</button></div></form>
  </section>`,styles:[`:host{display:block}.panel{padding:24px}.hint,small,time{font-size:.875rem;color:#576879}.messages{max-height:300px;overflow:auto;border:1px solid #dce4ed;border-radius:10px;padding:14px;margin:16px 0;overflow-wrap:anywhere}article+article{border-top:1px solid #e4eaf0;padding-top:12px}article>div,.send-row{display:flex;justify-content:space-between;gap:12px}article p{white-space:pre-wrap;margin-top:6px}label{display:block;font-weight:600;margin-bottom:8px}textarea{width:100%}.send-row{align-items:center;margin-top:10px}@media(max-width:600px){.panel{padding:18px}}`]})
export class RoomChat {
  readonly room=inject(RoomClient);text='';
  readonly track=(_:number,m:{id:string})=>m.id;
  constructor(){effect(()=>{if(this.room.status()!=='joined')this.text='';});}
  async send():Promise<void>{if(await this.room.sendChat(this.text))this.text='';}
}
