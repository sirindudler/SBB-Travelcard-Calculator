const pad = (value: number): string => String(value).padStart(2, '0');

/** Today for the user, as YYYY-MM-DD */
export const getLocalDate = (now: Date = new Date()): string =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

/**
 * The next day in Switzerland, as YYYY-MM-DD, wherever the user is.
 * Counts in calendar days, because the days when the clocks change do not have 24 hours.
 */
export const getTomorrowInSwitzerland = (now: Date = new Date()): string => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Zurich',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric'
  }).formatToParts(now);
  const read = (type: 'year' | 'month' | 'day'): number => Number(parts.find(part => part.type === type)!.value);
  return new Date(Date.UTC(read('year'), read('month') - 1, read('day') + 1)).toISOString().split('T')[0];
};
