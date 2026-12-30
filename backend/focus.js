// Focus hour: 19:00 in Central Europe and 19:00 on the US east coast, every day.
const SLOTS = [['Europe', 'Europe/Berlin'], ['America', 'America/New_York']];
const START = 19 * 60;

function nextFocus(timezone, now = Date.now()) {
  const slots = SLOTS.map(([name, zone]) => {
    const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now).split(':').map(Number);
    const since = h * 60 + m - START;
    const live = since >= 0 && since < 60;
    const wait = live ? -since : (1440 - since) % 1440;
    const at = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit' }).format(now + wait * 60000);
    return { name, live, wait, at };
  });
  return { slots, live: slots.find((s) => s.live), next: [...slots].sort((a, b) => a.wait - b.wait)[0] };
}

module.exports = { nextFocus };
