import { ChatAlertSettings } from '../chat-alerts/chat-alert-settings';
import { ChatGroups } from './chat-groups';
import { ChatActivityView } from './chat-activity-view';
import { ChatMessageItem } from './chat-message';
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { FacilityChat } from './chat';
@NgModule({
  declarations: [FacilityChat, ChatMessageItem, ChatActivityView],
  imports: [
    CommonModule,
    ChatAlertSettings,
    ChatGroups,
    FormsModule,
    RouterModule.forChild([{ path: '', component: FacilityChat }]),
  ],
})
export class ChatModule {}
