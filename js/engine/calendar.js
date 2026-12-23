// All times are IST (UTC+05:30, no daylight saving). Dates are 'YYYY-MM-DD' strings.
const IST_MS = 330 * 60 * 1000;
const CUTOFF_MINUTES = 15 * 60 + 30;

const ist = (when) => new Date(new Date(when).getTime() + IST_MS); // read with getUTC*
export const istDate = (when) => ist(when).toISOString().slice(0, 10);

export function addDays(date, n) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Earliest date whose close may fill an order placed at `when`. */
export function eligibleDate(when) {
  const t = ist(when);
  const today = istDate(when);
  return t.getUTCHours() * 60 + t.getUTCMinutes() < CUTOFF_MINUTES ? today : addDays(today, 1);
}

/**
 * A pending order can be cancelled until 15:30 IST on the first weekday it could fill.
 * Weekday holidays are treated as trading days, which only locks an order early.
 */
export function cancelDeadline(placedAt, everyDay = false) {
  let d = eligibleDate(placedAt);
  while (!everyDay && [0, 6].includes(new Date(d + 'T00:00:00Z').getUTCDay())) d = addDays(d, 1);
  return new Date(d + 'T15:30:00+05:30');
}

export const canCancel = (order, when, everyDay = false) => new Date(when) < cancelDeadline(order.placedAt, everyDay);
