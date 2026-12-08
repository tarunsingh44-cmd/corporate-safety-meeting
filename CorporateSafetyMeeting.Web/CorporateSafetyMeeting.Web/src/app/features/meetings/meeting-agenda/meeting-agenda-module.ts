import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MeetingAgendaPage } from './meeting-agenda';
@NgModule({ declarations: [MeetingAgendaPage], imports: [CommonModule, FormsModule,
  RouterModule.forChild([{ path: '', component: MeetingAgendaPage }])] })
export class MeetingAgendaModule {}
