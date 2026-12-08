import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { AttendanceReportPage } from './attendance-report';

@NgModule({ declarations: [AttendanceReportPage], imports: [CommonModule, FormsModule,
  RouterModule.forChild([{ path: '', component: AttendanceReportPage }])] })
export class AttendanceReportModule {}
