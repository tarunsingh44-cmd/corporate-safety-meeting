import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { InvitationContent } from './invitation-content';
import { MeetingInvitationsPage } from './meeting-invitations';
import { Inbox } from './inbox';
@NgModule({declarations:[InvitationContent],imports:[CommonModule],exports:[InvitationContent]})
export class InvitationContentModule {}
@NgModule({declarations:[MeetingInvitationsPage],imports:[CommonModule,FormsModule,InvitationContentModule,RouterModule.forChild([{path:'',component:MeetingInvitationsPage}])]})
export class MeetingInvitationsModule {}
@NgModule({declarations:[Inbox],imports:[CommonModule,FormsModule,InvitationContentModule,RouterModule.forChild([{path:'',component:Inbox}])]})
export class InboxModule {}
