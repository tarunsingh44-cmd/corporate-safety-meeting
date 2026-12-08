export interface MeetingReport {
  facilityId?:number|null;facilityPath?:string|null;
  meetingOccurrenceId: number; meetingCode: string; meetingTitle: string; statusName: string; asOf: string;
  scheduledStart: string; scheduledEnd: string; location: string | null; scope: string; minutesMessage: string;
  minutes: { revision: number | null; final: boolean; summary: string | null; discussion: string | null; decision: string | null;
    conclusion: string | null; preparedBy: string | null; preparedOn: string | null; approvedBy: string | null; approvedOn: string | null } | null;
  agenda: { sequence: number; title: string; status: string }[]; asOfDate: string;
  actions: { id: number; description: string; owner: string | null; dueDate: string | null; priority: string; status: string;
    overdue: boolean; agenda: string | null; closedBy: string | null; closedOn: string | null }[];
}
export type MeetingExport = 'minutes.html' | 'summary.html' | 'actions.csv';
