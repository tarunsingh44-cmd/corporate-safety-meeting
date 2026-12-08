import { SetupTabs } from '../setup-tabs';
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MeetingRecurrencePage } from './meeting-recurrence';
@NgModule({ declarations: [MeetingRecurrencePage], imports: [SetupTabs, CommonModule, FormsModule,
  RouterModule.forChild([{ path: '', component: MeetingRecurrencePage }])] })
export class MeetingRecurrenceModule {}
