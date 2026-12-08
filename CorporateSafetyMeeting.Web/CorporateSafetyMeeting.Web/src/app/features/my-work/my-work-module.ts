import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MyActionsPage } from './my-actions';
@NgModule({ declarations: [MyActionsPage], imports: [CommonModule, FormsModule,
  RouterModule.forChild([{ path: '', component: MyActionsPage }])] })
export class MyWorkModule {}
