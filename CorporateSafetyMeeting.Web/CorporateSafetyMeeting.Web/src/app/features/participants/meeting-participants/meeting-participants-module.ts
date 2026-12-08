import { SetupTabs } from '../../meetings/setup-tabs';
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { PeoplePicker } from '../../planning/people-picker';
import { MeetingParticipants } from './meeting-participants';
@NgModule({ declarations: [MeetingParticipants], imports: [SetupTabs, CommonModule, FormsModule, PeoplePicker,
  RouterModule.forChild([{ path: '', component: MeetingParticipants }])] })
export class MeetingParticipantsModule {}
