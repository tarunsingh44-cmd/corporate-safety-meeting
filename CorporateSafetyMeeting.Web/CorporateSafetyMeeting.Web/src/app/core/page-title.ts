import { Injectable, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, RouterStateSnapshot, TitleStrategy } from '@angular/router';

export const APP_NAME = 'SafetyMeet';

/** The most specific title on the active route (titles live on the routes in app-routing-module.ts). */
export function routeTitle(root: ActivatedRouteSnapshot | null): string | undefined {
  let title: string | undefined;
  for (let route = root; route; route = route.firstChild) title = route.title ?? title;
  return title;
}

/** Browser tab titles such as "Incidents · SafetyMeet", so open tabs and screen readers name the page. */
@Injectable()
export class PageTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  override updateTitle(state: RouterStateSnapshot): void {
    const page = this.buildTitle(state);
    this.title.setTitle(page ? `${page} · ${APP_NAME}` : APP_NAME);
  }
}
