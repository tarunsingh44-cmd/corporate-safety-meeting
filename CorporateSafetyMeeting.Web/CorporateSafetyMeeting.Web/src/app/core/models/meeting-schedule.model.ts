// DateOnly and TimeOnly values stay as local calendar/clock strings, without UTC conversion.
export interface CreateMeetingSchedule {
  meetingSeriesId: number;
  startDate: string;
  startTime: string;
  endTime: string;
  timeZone: string | null;
  physicalLocation: string | null;
  onlineMeetingEnabled: 'Y' | 'N';
}

export interface MeetingSchedule extends CreateMeetingSchedule {
  meetingScheduleId: number;
  meetingTitle: string | null;
  isActive: 'Y' | 'N';
  createdOn: string;
}
