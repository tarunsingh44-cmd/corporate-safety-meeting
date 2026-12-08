import { NgModule, provideBrowserGlobalErrorListeners } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BrowserModule } from '@angular/platform-browser';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { sessionInterceptor } from './core/auth';
import { TitleStrategy } from '@angular/router';
import { PageTitleStrategy } from './core/page-title';
import { Login } from './features/auth/login';
import { Account } from './features/auth/account';

import { AppRoutingModule } from './app-routing-module';
import { App } from './app';
import { Dashboard } from './features/dashboard/dashboard';

@NgModule({
  declarations: [
    App,
    Dashboard,
    Login,
    Account,
  ],

  imports: [BrowserModule, AppRoutingModule, FormsModule],

  providers: [provideBrowserGlobalErrorListeners(), provideHttpClient(withInterceptors([sessionInterceptor])), { provide: TitleStrategy, useClass: PageTitleStrategy }],

  bootstrap: [App],
})
export class AppModule {}
