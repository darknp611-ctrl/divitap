/** YYYY-MM-DD as the phone's own calendar shows it. */
export const localDay = (ms: number, offsetMinutes = new Date(ms).getTimezoneOffset()): string =>
  new Date(ms - offsetMinutes * 60_000).toISOString().slice(0, 10);
