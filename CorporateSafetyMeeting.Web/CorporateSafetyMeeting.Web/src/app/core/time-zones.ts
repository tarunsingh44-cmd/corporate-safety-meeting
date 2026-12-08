// Time-zone choices for meeting forms. The API accepts IANA names (see CreateMeetingScheduleRequest).
export const DEFAULT_TIME_ZONE = 'Asia/Kolkata';

const COMMON = [
  'Asia/Kolkata', 'UTC', 'Asia/Dubai', 'Asia/Riyadh', 'Asia/Karachi', 'Asia/Colombo', 'Asia/Kathmandu', 'Asia/Dhaka',
  'Asia/Bangkok', 'Asia/Jakarta', 'Asia/Singapore', 'Asia/Shanghai', 'Asia/Hong_Kong', 'Asia/Tokyo', 'Asia/Seoul',
  'Australia/Perth', 'Australia/Sydney', 'Pacific/Auckland', 'Europe/London', 'Europe/Dublin', 'Europe/Lisbon',
  'Europe/Paris', 'Europe/Berlin', 'Europe/Amsterdam', 'Europe/Madrid', 'Europe/Rome', 'Europe/Warsaw', 'Europe/Athens',
  'Europe/Istanbul', 'Europe/Moscow', 'Africa/Cairo', 'Africa/Lagos', 'Africa/Nairobi', 'Africa/Johannesburg',
  'America/Sao_Paulo', 'America/Argentina/Buenos_Aires', 'America/New_York', 'America/Toronto', 'America/Chicago',
  'America/Mexico_City', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles',
];
// Older names some browsers still report.
const ALIASES: Record<string, string> = { 'Asia/Calcutta': 'Asia/Kolkata', 'Asia/Katmandu': 'Asia/Kathmandu', 'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Europe/Kiev': 'Europe/Kyiv' };

export function browserTimeZone(): string | null {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return zone ? ALIASES[zone] ?? zone : null;
  } catch { return null; }
}

// The common list, plus the browser's own zone and the value already chosen, without duplicates.
export function timeZoneChoices(current?: string | null): string[] {
  const extra = [current, browserTimeZone()].filter((zone): zone is string => !!zone && !COMMON.includes(zone));
  return [...COMMON, ...extra];
}

// "Asia/Kolkata (GMT+5:30)"; the zone name alone if the browser cannot describe it.
export function timeZoneLabel(zone: string): string {
  try {
    const offset = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'shortOffset' })
      .formatToParts(new Date()).find(part => part.type === 'timeZoneName')?.value;
    return offset ? `${zone.replaceAll('_', ' ')} (${offset})` : zone;
  } catch { return zone; }
}
