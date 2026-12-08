import { CommonModule } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, RouterModule, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';
import { MeetingReport } from '../../../core/models/meeting-report.model';
import { MeetingReportPage, REPORT_DOWNLOAD, REPORT_PRINT } from './meeting-report';
const report: MeetingReport = {meetingOccurrenceId:42,meetingCode:'SAFE-42',meetingTitle:'Safety report',statusName:'Completed',asOf:'2026-11-25T10:00:00Z',
  scheduledStart:'2026-11-24T09:00:00',scheduledEnd:'2026-11-24T10:00:00',location:null,scope:'Organizer',minutesMessage:'Private draft',
  minutes:{revision:2,final:false,summary:'<img src=x onerror=alert(1)>',discussion:'Discussion',decision:'Decision',conclusion:'Conclusion',preparedBy:'Asha',preparedOn:null,approvedBy:null,approvedOn:null},
  agenda:[{sequence:1,title:'Inspection',status:'Completed'}],asOfDate:'2026-11-25',
  actions:[{id:7,description:'Training',owner:'Mira',dueDate:'2026-11-01',priority:'High',status:'Open',overdue:true,agenda:null,closedBy:null,closedOn:null}]};
describe('Meeting reports',()=>{
  let fixture:ComponentFixture<MeetingReportPage>,page:MeetingReportPage,http:HttpTestingController;
  let params:BehaviorSubject<ReturnType<typeof convertToParamMap>>; const save=vi.fn(), print=vi.fn();
  const load=(r=report)=>{http.expectOne('/api/MeetingReports/42').flush({success:true,data:r});fixture.detectChanges();};
  beforeEach(()=>{save.mockReset();print.mockReset();params=new BehaviorSubject(convertToParamMap({id:'42'}));
    TestBed.configureTestingModule({declarations:[MeetingReportPage],imports:[CommonModule,RouterModule.forRoot([])],providers:[provideHttpClient(),provideHttpClientTesting(),
      {provide:ActivatedRoute,useValue:{paramMap:params}},{provide:REPORT_DOWNLOAD,useValue:save},{provide:REPORT_PRINT,useValue:print}]});
    fixture=TestBed.createComponent(MeetingReportPage);page=fixture.componentInstance;http=TestBed.inject(HttpTestingController);fixture.detectChanges();
  });
  afterEach(()=>{fixture.destroy();http.verify({ignoreCancelled:true});});
  it('renders draft and overdue labels with safe text',()=>{load();expect(fixture.nativeElement.textContent).toContain('DRAFT');expect(fixture.nativeElement.textContent).toContain('Overdue');expect(fixture.nativeElement.querySelector('img')).toBeNull();});
  it('keeps minutes download disabled when no minutes are visible',()=>{load({...report,minutes:null});page.download('minutes.html');http.expectNone('/api/MeetingReports/42/minutes.html');expect(fixture.nativeElement.textContent).not.toContain(report.minutes!.summary);});
  it('downloads fresh files and prevents overlapping requests',()=>{load();page.download('actions.csv');page.download('summary.html');page.refresh();const req=http.expectOne('/api/MeetingReports/42/actions.csv');http.expectNone('/api/MeetingReports/42');const blob=new Blob(['CSV']);req.flush(blob,{headers:{'Content-Type':'text/csv'}});expect(save).toHaveBeenCalledWith(blob,'meeting-42-actions.csv');});
  it('clears the preview if export permission has changed',()=>{load();page.download('summary.html');http.expectOne('/api/MeetingReports/42/summary.html').flush(new Blob(),{status:404,statusText:'Not found'});expect(page.report()).toBeNull();expect(page.error()).toContain('access has changed');});
  it('cancels old requests and removes old data on navigation',()=>{load();page.download('summary.html');const req=http.expectOne('/api/MeetingReports/42/summary.html');params.next(convertToParamMap({id:'43'}));expect(req.cancelled).toBe(true);expect(page.report()).toBeNull();http.expectOne('/api/MeetingReports/43').flush({success:true,data:{...report,meetingOccurrenceId:43}});expect(save).not.toHaveBeenCalled();});
  it('refreshes saved data before printing',()=>{load();page.refresh(true);expect(page.report()).toBeNull();expect(print).not.toHaveBeenCalled();load({...report,minutes:{...report.minutes!,final:true}});expect(print).toHaveBeenCalledTimes(1);});
});
