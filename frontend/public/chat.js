// Fetch new messages every few seconds while the room is on screen. Without this the page still works on reload.
const log = document.getElementById('log');
let last = '';
setInterval(async () => {
  // Don't swap the list while someone is using a button inside it.
  if (document.hidden || log.contains(document.activeElement)) return;
  const res = await fetch(log.dataset.src, { redirect: 'manual' }).catch(() => null);
  if (!res || !res.ok) return;
  const next = await res.text();
  if (next !== last) log.innerHTML = last = next;
}, 5000);
