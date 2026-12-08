import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { EmployeesPage } from './employees';

@NgModule({ declarations: [EmployeesPage], imports: [CommonModule, FormsModule,
  RouterModule.forChild([{ path: '', component: EmployeesPage }])] })
export class EmployeesModule {}
