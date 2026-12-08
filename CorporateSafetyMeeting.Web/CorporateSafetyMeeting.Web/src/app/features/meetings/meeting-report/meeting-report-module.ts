import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MeetingReportPage } from './meeting-report';
@NgModule({ declarations: [MeetingReportPage], imports: [CommonModule, RouterModule.forChild([{ path: '', component: MeetingReportPage }])] })
export class MeetingReportModule {}
