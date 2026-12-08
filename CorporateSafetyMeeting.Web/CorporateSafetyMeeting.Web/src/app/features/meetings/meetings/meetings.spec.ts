import { SetupTabs } from '../setup-tabs';
import { RouterModule } from '@angular/router';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Meetings } from './meetings';

describe('Meetings', () => {
  let component: Meetings;
  let fixture: ComponentFixture<Meetings>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [Meetings], imports: [SetupTabs, RouterModule.forRoot([])],
    }).compileComponents();

    fixture = TestBed.createComponent(Meetings);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
