const validZone = (tz) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return Boolean(tz); } catch { return false; } };
const dayIn = (tz, t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(t);
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const validDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !Number.isNaN(Date.parse(s)) && addDays(s, 0) === s;

// A streak counts the days you showed up. One missed day in any seven is a rest day and doesn't break it.
function streakOf(done, today) {
  let streak = 0;
  let lastRest = -7;
  // Today isn't missed until it's over.
  for (let day = done.has(today) ? today : addDays(today, -1), i = 0; ; day = addDays(day, -1), i++) {
    if (done.has(day)) streak++;
    else if (i - lastRest >= 7 && done.has(addDays(day, -1))) lastRest = i;
    else return streak;
  }
}

// `ticked` holds days with a ticked task; `entries` maps a day to what its latest daily entry said.
function history(ticked, entries, tz) {
  const today = dayIn(tz);
  const kept = new Set([...ticked, ...[...entries].filter(([, outcome]) => outcome !== 'missed').map(([day]) => day)]);
  const days = Array.from({ length: 28 }, (_, i) => addDays(today, i - 27))
    .map((day) => ({ day, state: entries.get(day) || (ticked.has(day) ? 'done' : 'none') }));
  return { days, today, streak: streakOf(kept, today), loggedToday: entries.has(today) };
}

module.exports = { validZone, dayIn, addDays, daysBetween, validDay, streakOf, history };
