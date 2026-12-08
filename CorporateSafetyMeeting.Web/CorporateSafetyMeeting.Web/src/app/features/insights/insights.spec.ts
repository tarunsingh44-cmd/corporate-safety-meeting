import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {RouterModule} from '@angular/router';
import {TestBed} from '@angular/core/testing';
import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController,provideHttpClientTesting} from '@angular/common/http/testing';
import {MeetingInsights,Insights} from './insights';
const data:Insights={from:'2026-11-01',to:'2026-11-30',asOf:'2026-11-25T10:00:00Z',asOfDate:'2026-11-25',scope:'Meetings you organize',department:null,meetingTypeId:null,departments:['Safety'],meetingTypes:[{id:1,name:'Briefing'}],totalMeetings:1,statuses:[{status:'Completed',count:1}],attendance:[{month:'2026-11',completedMeetings:1,assigned:2,recorded:1,notRecorded:1,coveragePercent:50}],overdueCount:0,overdue:[],pendingCount:0,pending:[],queueLimit:200};
describe('Meeting insights',()=>{
  let http:HttpTestingController;
  const setup=()=>{const fixture=TestBed.createComponent(MeetingInsights);fixture.detectChanges();http.expectOne(r=>r.url==='/api/MeetingInsights').flush({success:true,data});fixture.detectChanges();return fixture;};
  beforeEach(()=>{TestBed.configureTestingModule({declarations:[MeetingInsights],imports:[CommonModule,FormsModule,RouterModule.forRoot([])],providers:[provideHttpClient(),provideHttpClientTesting()]});http=TestBed.inject(HttpTestingController);});
  afterEach(()=>http.verify());
  it('explains coverage without treating missing records as absence',()=>{const f=setup();expect(f.nativeElement.textContent).toContain('Missing records do not mean absence');expect(f.nativeElement.textContent).toContain('1 / 2 recorded');expect(f.nativeElement.querySelector('.bar span').style.width).toBe('50%');f.destroy();});
  it('sends all chosen filters and clears the previous results while loading',()=>{const f=setup(),p=f.componentInstance;p.from='2026-11-01';p.to='2026-11-30';p.department='Safety';p.type='1';p.facility='10';p.includeDescendants=false;p.load();expect(p.data()).toBeNull();const r=http.expectOne(r=>r.url==='/api/MeetingInsights');expect(r.request.params.get('department')).toBe('Safety');expect(r.request.params.get('meetingTypeId')).toBe('1');expect(r.request.params.get('facilityId')).toBe('10');expect(r.request.params.get('includeDescendants')).toBe('false');r.flush({success:true,data});f.destroy();});
  it('rejects reversed date ranges without a request',()=>{const f=setup(),p=f.componentInstance;p.from='2026-12-01';p.to='2026-11-01';p.load();expect(p.error()).toContain('date range');expect(p.data()).toBeNull();http.expectNone(r=>r.url==='/api/MeetingInsights');f.destroy();});
  it('removes data and filter options after permission loss',()=>{const f=setup(),p=f.componentInstance;p.load();http.expectOne(r=>r.url==='/api/MeetingInsights').flush({message:'Forbidden'},{status:403,statusText:'Forbidden'});expect(p.data()).toBeNull();expect(p.departments).toEqual([]);f.destroy();});
});
