import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { IncidentsPage } from './incidents';

@NgModule({ declarations: [IncidentsPage], imports: [CommonModule, FormsModule,
  RouterModule.forChild([{ path: '', component: IncidentsPage }])] })
export class IncidentsModule {}
