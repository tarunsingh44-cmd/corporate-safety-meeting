import {Injectable,inject,signal} from '@angular/core';import {HttpBackend,HttpClient} from '@angular/common/http';import {firstValueFrom} from 'rxjs';
import {ApiResponse} from '../../core/models/api-response.model';import {environment} from '../../../environments/environment';
export interface GuestSessionData{guest:{guestId:number;meetingOccurrenceId:number;name:string;expiresAt:string}|null;meeting:{meetingOccurrenceId:number;meetingCode:string;title:string;status:string;scheduledStartDateTime:string;scheduledEndDateTime:string}|null;csrfToken:string;}
@Injectable()
export class GuestSession{
 private readonly http=new HttpClient(inject(HttpBackend));readonly data=signal<GuestSessionData|null>(null);private readonly base=environment.apiUrl+'/guest-access';
 async load():Promise<void>{const r=await firstValueFrom(this.http.get<ApiResponse<GuestSessionData>>(this.base+'/session'));if(!r.success||!r.data)throw new Error(r.message);this.data.set(r.data);}
 async redeem(token:string):Promise<void>{if(!this.data())await this.load();const r=await firstValueFrom(this.http.post<ApiResponse<GuestSessionData>>(this.base+'/redeem',{token},{headers:{'X-CSRF-TOKEN':this.data()!.csrfToken}}));if(!r.success||!r.data)throw new Error(r.message);this.data.set(r.data);}
 async logout():Promise<void>{await firstValueFrom(this.http.post(this.base+'/logout',{},{headers:{'X-CSRF-TOKEN':this.data()!.csrfToken}}));this.data.set(null);await this.load();}
}
