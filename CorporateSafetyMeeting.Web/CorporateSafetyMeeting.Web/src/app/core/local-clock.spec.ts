import { localClock } from './local-clock';

describe('localClock', () => {
  const expected = (iso: string) => new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(iso));
  it('treats API timestamps without a zone as UTC and shows them in local time with the zone named', () => {
    expect(localClock('2028-02-01T02:30:00')).toBe(expected('2028-02-01T02:30:00Z'));
    expect(localClock('2028-02-01T02:30:00Z')).toBe(expected('2028-02-01T02:30:00Z'));
    expect(localClock('2028-02-01T08:00:00+05:30')).toBe(expected('2028-02-01T02:30:00Z'));
  });
  it('keeps empty and unreadable values readable', () => {
    expect(localClock(null)).toBe('Not recorded'); expect(localClock(undefined, '—')).toBe('—'); expect(localClock('not a date')).toBe('not a date');
  });
});
