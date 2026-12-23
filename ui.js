/** Small helpers shared by every part of the page. */
export const $ = id => document.getElementById(id);
const paths = {
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',
  star:'<path d="m12 3.2 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17.1 6.6 20l1.1-6.1-4.5-4.3 6.1-.8z"/>',
  refresh:'<path d="M20 7v5h-5M4 17v-5h5M6.1 6.1A8 8 0 0 1 20 12M4 12a8 8 0 0 0 13.9 5.9"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  shield:'<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5"/>',
  sparkles:'<path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4zM20 2v4M18 4h4"/>',
  external:'<path d="M14 3h7v7M21 3 10 14M10 3H4v17h17v-6"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  list:'<path d="M8 5h13M8 12h13M8 19h13M3 5h.01M3 12h.01M3 19h.01"/>',
  sliders:'<path d="M4 21v-7M4 9V3M12 21v-9M12 7V3M20 21v-3M20 13V3M1 10h6M9 8h6M17 16h6"/>',
  'arrow-down':'<path d="M12 4v16m-6-6 6 6 6-6"/>',
  'arrow-up':'<path d="M12 20V4m-6 6 6-6 6 6"/>',
  pin:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0z"/><circle cx="12" cy="10" r="2"/>',
  box:'<path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10M7.5 5l9 4"/>',
  restore:'<path d="M3 5v6h6M3 11a9 9 0 1 1 1 6"/>',
  home:'<path d="m3 10 9-7 9 7M5 9v12h14V9M9 21v-8h6v8"/>',
  tech:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  tools:'<path d="m14 7 3 3 4-4a6 6 0 0 1-8 8L5 22l-3-3 8-8a6 6 0 0 1 8-8z"/>',
  shirt:'<path d="m8 3-6 4 3 5 3-1v10h8V11l3 1 3-5-6-4a4 4 0 0 1-8 0z"/>',
  leaf:'<path d="M20 3C7 1 1 10 6 17s17 0 14-14zM4 21 16 9"/>',
  kitchen:'<path d="M5 3v6a3 3 0 0 0 6 0V3M8 3v18M20 21V3c-6 0-6 11 0 11"/>',
  car:'<path d="m5 5-3 8v7h3v-3h14v3h3v-7l-3-8zM3 12h18M6 14h2M16 14h2"/>',
  heart:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z"/>',
  calc:'<rect x="4" y="2.5" width="16" height="19" rx="2.5"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16.5h.01M12 16.5h.01M16 16.5h.01"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
  receipt:'<path d="M5 3v18l2.5-1.7L10 21l2-1.7 2 1.7 2.5-1.7L19 21V3l-2.5 1.7L14 3l-2 1.7L10 3 7.5 4.7zM9 9.5h6M9 13.5h6"/>',
  truck:'<path d="M2 5h12v11H2zM14 9h4l4 4v3h-8z"/><circle cx="6.5" cy="17.5" r="2"/><circle cx="17.5" cy="17.5" r="2"/>',
  expand:'<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>',
  'arrow-left':'<path d="M15 5l-7 7 7 7"/>',
  'arrow-right':'<path d="m9 5 7 7-7 7"/>',
  eye:'<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>',
  print:'<path d="M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z"/>'
};
export const icon = (name, filled = false) => `<svg viewBox="0 0 24 24" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.box}</svg>`;
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = icon(el.dataset.icon));
export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
/** $63, $51.02, $157.70: cents only when there are any. */
export const currency = value => {
  if (value === null || value === undefined) return '—';
  const cents = Math.round(value * 100);
  return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:cents % 100 ? 2 : 0,maximumFractionDigits:2}).format(cents / 100);
};
export const stamp = value => value ? new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(new Date(value)) : 'Scan time unavailable';
/** Like currency(), with a real minus sign and always rounded to cents. */
export const money = value => (value < -0.004 ? '−' : '') + currency(Math.abs(value));
export const dateOnly = value => value ? new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',month:'short',day:'numeric',year:'numeric'}).format(new Date(value)) : '';

let toastTimer, undoAction;
export function toast(message, undo) {
  clearTimeout(toastTimer); $('toastMessage').textContent = message; undoAction = undo;
  $('undoButton').hidden = !undo; $('toast').hidden = false;
  toastTimer = setTimeout(() => $('toast').hidden = true, 8000);
}
$('undoButton').addEventListener('click',()=>{undoAction?.();$('toast').hidden=true;clearTimeout(toastTimer);});
$('dismissToast').addEventListener('click',()=>{$('toast').hidden=true;clearTimeout(toastTimer);});

/** Close a dialog when its backdrop is clicked. */
export function closeOnBackdrop(dialog, allowed = () => true) {
  let pressedOutside = false;
  const outside = event => { const r = dialog.getBoundingClientRect(); return event.target === dialog && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom); };
  dialog.addEventListener('pointerdown', event => { pressedOutside = outside(event); });
  dialog.addEventListener('click', event => { if (pressedOutside && outside(event) && allowed()) dialog.close(); });
}

export function readStore(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } }
export function writeStore(key, value) { try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage is blocked; settings last for this visit. */ } }

/** Run tasks with a limit on how many are in flight, so sliBuy isn't hit all at once. */
export async function pool(items, size, task) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => { while (queue.length) await task(queue.shift()); }));
}
