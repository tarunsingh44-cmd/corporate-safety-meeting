export type RecurrenceEndType = 'Never' | 'Date' | 'Occurrences';

export interface CreateMeetingRecurrence {
  meetingSeriesId: number;
  recurrenceFrequencyId: number;
  repeatInterval: number;
  daysOfWeek: string | null;
  dayOfMonth: number | null;
  monthOfYear: number | null;
  recurrenceEndType: RecurrenceEndType;
  endDate: string | null;
  totalOccurrences: number | null;
}

// Legacy rows may have an unrecognized end type; require correction before saving.
export interface MeetingRecurrence extends Omit<CreateMeetingRecurrence, 'recurrenceEndType'> {
  meetingRecurrenceId: number;
  frequencyName: string | null;
  recurrenceEndType: string | null;
  createdOn: string;
}

export interface RecurrenceFrequency {
  recurrenceFrequencyId: number;
  frequencyName: string;
}

export interface EmployeeLookup {
  facilityIds?:number[];
  employeeId: number;
  employeeName: string;
  employeeCode: string;
}
