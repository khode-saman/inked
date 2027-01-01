// Everything the page and the picture say about a wallet's year, worked out from its daily counts.

export const DAYS = 365;
const START = Date.UTC(2026, 0, 1);
const DAY = 86_400_000;

export const dayDate = (i: number) => new Date(START + i * DAY);
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const topOf = (list: number[]) => {
  const value = Math.max(...list);
  return { index: list.indexOf(value), value };
};

export type Year = ReturnType<typeof readYear>;

export function readYear(days: number[], since: number | null) {
  const txs = days.reduce((a, b) => a + b, 0);
  const months = MONTHS.map(() => 0);
  const weekdays = WEEKDAYS.map(() => 0);
  let run = 0;
  let streak = 0;
  days.forEach((n, i) => {
    const d = dayDate(i);
    months[d.getUTCMonth()] += n;
    weekdays[d.getUTCDay()] += n;
    run = n ? run + 1 : 0;
    streak = Math.max(streak, run);
  });
  const day = topOf(days);
  const month = topOf(months);
  const weekday = topOf(weekdays);
  const activeDays = days.filter(Boolean).length;
  const year = {
    txs,
    months,
    // Monday first
    weekdays: [...weekdays.slice(1), weekdays[0]],
    activeDays,
    streak,
    busiestDay: { index: day.index, txs: day.value },
    busiestMonth: { name: MONTHS[month.index], txs: month.value },
    weekday: { name: WEEKDAYS[weekday.index], share: txs ? weekday.value / txs : 0 },
    weekend: txs ? (weekdays[0] + weekdays[6]) / txs : 0,
    perActiveDay: activeDays ? txs / activeDays : 0,
    isNew: since !== null && since * 1000 >= START,
  };
  return { ...year, style: styleOf(year, days) };
}

/** Order matters: shared links store the position. Only add at the end. */
export const STYLES = ['Single drop', 'One big splash', 'Steady drip', 'Weekend ink', 'Long stroke', 'Fresh ink', 'Loose strokes'];

function styleOf(y: { txs: number; activeDays: number; streak: number; weekend: number; isNew: boolean; busiestDay: { txs: number } }, days: number[]) {
  const activeWeeks = new Set(days.flatMap((n, i) => (n ? [Math.min(51, Math.floor(i / 7))] : []))).size;
  if (y.txs === 1) return { name: 'Single drop', why: 'One transaction, all year.' };
  if (y.txs >= 6 && y.busiestDay.txs / y.txs >= 0.5) return { name: 'One big splash', why: 'Most of the year’s ink landed on a single day.' };
  if (activeWeeks >= 40) return { name: 'Steady drip', why: 'Active in at least 40 weeks of the year.' };
  if (y.txs >= 8 && y.weekend >= 0.5) return { name: 'Weekend ink', why: 'More than half of it on Saturdays and Sundays.' };
  if (y.streak >= 7) return { name: 'Long stroke', why: `Active ${y.streak} days in a row at its best.` };
  if (y.isNew) return { name: 'Fresh ink', why: 'First transaction on Ink came in 2026.' };
  return { name: 'Loose strokes', why: 'On and off, whenever there was something to do.' };
}

/** Typical wallet: half of all wallets sent this many or fewer. */
export function median(hist: [number, number][]) {
  const total = hist.reduce((a, [, n]) => a + n, 0);
  let seen = 0;
  for (const [v, n] of hist) if ((seen += n) * 2 >= total) return v;
  return null;
}

/** 0-4: how much ink a day gets, compared with the wallet's busiest day. */
export const shade = (n: number, max: number) => (n <= 0 ? 0 : Math.min(4, 1 + Math.floor(3.999 * Math.sqrt((n - 1) / Math.max(1, max - 1 || 1)))));

/** Monday-first calendar position. 1 January 2026 is a Thursday. */
export const cell = (i: number) => ({ col: Math.floor((i + 3) / 7), row: (i + 3) % 7 });
export const COLS = 53;
