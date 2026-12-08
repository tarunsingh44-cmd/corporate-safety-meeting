import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Facilities } from './facilities';
import { ChatRetention } from './chat-retention';
@NgModule({
  declarations: [Facilities],
  imports: [
    CommonModule,
    FormsModule,
    ChatRetention,
    RouterModule.forChild([{ path: '', component: Facilities }]),
  ],
})
export class FacilitiesModule {}
