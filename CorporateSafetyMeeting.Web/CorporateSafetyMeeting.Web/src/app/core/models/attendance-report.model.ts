export interface AttendanceReportCount { statusName: string; count: number; }
export interface AttendanceReportPerson {
  employeeId: number; employeeName: string; employeeCode: string; employeeActive: boolean;
  roleName: string | null; assignment: string; isRequired: boolean;
  originalRecordCount: number; originalStatuses: string[]; originalDurationMinutes: number | null;
  roomVisits: number; openVisits: number; duplicateRecords: boolean;
  reviewState: 'Reviewed' | 'Not reviewed' | 'Withdrawn' | 'Evidence changed';
  reviewRevision: number | null; lastReviewedStatus: string | null; lastReviewedDurationMinutes: number | null;
  reviewReason: string | null; reviewedByName: string | null; reviewedOn: string | null;
}
export interface AttendanceReport {
  facilityId?:number|null;facilityPath?:string|null;
  meetingOccurrenceId: number; meetingCode: string; meetingTitle: string; statusName: string;
  canReviewAll: boolean; asOf: string; provisional: boolean;
  totals: { people: number; assigned: number; recordedPeople: number; notRecordedPeople: number;
    originalRecords: number; roomVisits: number; openVisits: number; duplicatePeople: number;
    reviewedPeople: number; unreviewedPeople: number; withdrawnPeople: number; changedEvidencePeople: number };
  originalStatuses: AttendanceReportCount[]; reviewedStatuses: AttendanceReportCount[]; people: AttendanceReportPerson[];
}
export type AttendanceExportKind = 'people' | 'records' | 'visits';
