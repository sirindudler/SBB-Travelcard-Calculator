import { getLocalDate, getTomorrowInSwitzerland } from './dates';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('Dates', () => {
  test.each([
    ['Europe/Zurich', '2026-12-22T23:30:00Z', '2026-12-23'], // 00:30
    ['Europe/Zurich', '2026-12-22T22:30:00Z', '2026-12-22'], // 23:30
    ['America/New_York', '2026-12-23T04:30:00Z', '2026-12-22'], // 23:30 the day before
    ['Asia/Tokyo', '2027-01-04T15:30:00Z', '2027-01-05'] // 00:30
  ])('should use the date of the user in %s at %s', (timeZone, now, date) => {
    vi.stubEnv('TZ', timeZone);
    expect(getLocalDate(new Date(now))).toBe(date);
  });

  describe.each(['Europe/Zurich', 'America/New_York', 'Asia/Tokyo'])('for a user in %s', timeZone => {
    test.each([
      ['2026-12-22T22:59:00Z', '2026-12-23'], // 23:59 on 22 December in Switzerland
      ['2026-12-22T23:01:00Z', '2026-12-24'], // 00:01 on 23 December
      ['2026-07-14T21:59:00Z', '2026-07-15'], // 23:59 in summer time
      ['2026-07-14T22:01:00Z', '2026-07-16'], // 00:01 in summer time
      ['2026-12-31T12:00:00Z', '2027-01-01'], // the last day of a month and a year
      ['2028-02-28T12:00:00Z', '2028-02-29'], // a leap year
      ['2026-10-24T22:30:00Z', '2026-10-26'], // 00:30 on the day with 25 hours
      ['2026-03-28T22:30:00Z', '2026-03-29'] // 23:30 before the day with 23 hours
    ])('should find the next day in Switzerland at %s', (now, date) => {
      vi.stubEnv('TZ', timeZone);
      expect(getTomorrowInSwitzerland(new Date(now))).toBe(date);
    });
  });
});
