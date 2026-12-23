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
 * When a pending order should fill and when to look for it, both as dates.
 * `everyDay` is for bitcoin; `nextMorning` for prices published after the evening runs.
 */
export function expectedFill(placedAt, { holidays = [], everyDay = false, nextMorning = false } = {}) {
  let date = eligibleDate(placedAt);
  const closed = (d) => [0, 6].includes(new Date(d + 'T00:00:00Z').getUTCDay()) || holidays.includes(d);
  while (!everyDay && closed(date)) date = addDays(date, 1);
  const check = nextMorning ? addDays(date, 1) : date;
  // The price runs are at 16:30 and 07:30 IST (.github/workflows/pages.yml).
  return { date, check, due: new Date(`${check}T${nextMorning ? '07:30' : '16:30'}:00+05:30`) };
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
