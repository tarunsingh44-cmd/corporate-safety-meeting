// Shows a UTC timestamp from the API in the viewer's own time zone, with the zone named,
// instead of a raw "2026-11-06 04:00:00 UTC" string. Values without Z/offset are treated as UTC.
const format = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });

export function localClock(value: string | null | undefined, empty = 'Not recorded'): string {
  if (!value) return empty;
  const date = new Date(/(?:z|[+-]\d\d:?\d\d)$/i.test(value) ? value : value + 'Z');
  return Number.isNaN(date.getTime()) ? value : format.format(date);
}
