/** The photo viewer: one auction's photos, full screen. Click or tap the photo for its actual size. */
import { $ } from './ui.js';

const dialog = $('photoDialog'), stage = $('photoStage'), image = $('photoImage');
let photos = [], index = 0, title = '', changed = () => {}, zoomed = false, grab = null, moved = false, touch = null;

let scale = 1;
/** Fill the screen, but never stretch a small photo past twice its size. */
function fit() {
  if (!image.naturalWidth) return;
  const style = getComputedStyle(stage), room = [stage.clientWidth - parseFloat(style.paddingLeft) * 2, stage.clientHeight - parseFloat(style.paddingTop) * 2];
  scale = Math.min(room[0] / image.naturalWidth, room[1] / image.naturalHeight, 2);
  image.style.width = `${Math.floor(image.naturalWidth * scale)}px`; image.style.height = `${Math.floor(image.naturalHeight * scale)}px`;
}
const canZoom = () => scale < 0.98;
function setZoom(on, event) {
  if (on === zoomed) return;
  const box = image.getBoundingClientRect(), x = event ? (event.clientX - box.left) / box.width : 0.5, y = event ? (event.clientY - box.top) / box.height : 0.5;
  zoomed = on; dialog.classList.toggle('zoomed', on);
  if (!on) fit();
  else {
    image.style.width = `${image.naturalWidth}px`; image.style.height = `${image.naturalHeight}px`;
    stage.scrollLeft = image.offsetWidth * x - stage.clientWidth / 2; stage.scrollTop = image.offsetHeight * y - stage.clientHeight / 2;
  }
  hint();
}
function hint() {
  const larger = zoomed || canZoom();
  image.style.cursor = zoomed ? 'zoom-out' : larger ? 'zoom-in' : 'default';
  $('photoZoom').hidden = !larger || !image.complete; $('photoZoom').setAttribute('aria-pressed', String(zoomed));
  $('photoZoomLabel').textContent = zoomed ? 'Fit to screen' : 'Actual size';
}
function show(next) {
  index = (next + photos.length) % photos.length;
  setZoom(false);
  dialog.classList.add('loading'); dialog.classList.remove('failed'); $('photoZoom').hidden = true;
  image.src = photos[index]; image.alt = photos.length > 1 ? `${title}, photo ${index + 1} of ${photos.length}` : title;
  $('photoCount').textContent = photos.length > 1 ? `${index + 1} of ${photos.length}` : '';
  $('photoPrev').hidden = $('photoNext').hidden = photos.length < 2;
  if (photos.length > 1) new Image().src = photos[(index + 1) % photos.length]; // Ready before they ask for it.
  changed(index);
}

/** `onChange` hears which photo is showing, so the window behind can follow. */
export function openPhotos(list, start = 0, name = '', onChange = () => {}) {
  if (!list.length) return;
  photos = [...list]; title = name; changed = onChange; zoomed = false; dialog.classList.remove('zoomed');
  if (!dialog.open) dialog.showModal();
  show(start);
}
/** More photos arrived while the viewer was open. */
export function updatePhotos(list) {
  if (!dialog.open || !list.length || list.join() === photos.join()) return;
  const at = list.indexOf(photos[index]); photos = [...list];
  if (at < 0) return show(0);
  index = at; $('photoCount').textContent = photos.length > 1 ? `${index + 1} of ${photos.length}` : ''; $('photoPrev').hidden = $('photoNext').hidden = photos.length < 2; changed(index);
}

image.addEventListener('load', () => { fit(); dialog.classList.remove('loading'); hint(); });
image.addEventListener('error', () => { if (dialog.open) { dialog.classList.remove('loading'); dialog.classList.add('failed'); $('photoZoom').hidden = true; } });
$('closePhotos').addEventListener('click', () => dialog.close());
$('photoPrev').addEventListener('click', () => show(index - 1));
$('photoNext').addEventListener('click', () => show(index + 1));
$('photoZoom').addEventListener('click', () => setZoom(!zoomed));
stage.addEventListener('click', event => {
  if (moved) { moved = false; return; }
  if (event.target === image) { if (zoomed || canZoom()) setZoom(!zoomed, event); } else dialog.close();
});
dialog.addEventListener('keydown', event => {
  if (photos.length < 2 || zoomed || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault(); show(index + (event.key === 'ArrowRight' ? 1 : -1));
});
dialog.addEventListener('close', () => { image.removeAttribute('src'); photos = []; grab = touch = null; });

// Drag to look around with a mouse; touch screens scroll by themselves.
image.addEventListener('dragstart', event => event.preventDefault());
stage.addEventListener('pointerdown', event => { moved = false; if (zoomed && event.pointerType === 'mouse' && event.button === 0) grab = { x: event.clientX, y: event.clientY, left: stage.scrollLeft, top: stage.scrollTop }; });
window.addEventListener('pointermove', event => {
  if (!grab) return;
  const dx = event.clientX - grab.x, dy = event.clientY - grab.y;
  if (Math.abs(dx) + Math.abs(dy) > 5) moved = true;
  stage.scrollLeft = grab.left - dx; stage.scrollTop = grab.top - dy;
});
window.addEventListener('pointerup', () => { grab = null; });
// Swipe between photos, unless the photo is enlarged or the screen is pinched.
stage.addEventListener('touchstart', event => { touch = event.touches.length === 1 && !zoomed && (window.visualViewport?.scale ?? 1) < 1.05 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null; }, { passive: true });
stage.addEventListener('touchend', event => {
  if (!touch || photos.length < 2) return;
  const dx = event.changedTouches[0].clientX - touch.x, dy = event.changedTouches[0].clientY - touch.y; touch = null;
  if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) show(index + (dx < 0 ? 1 : -1));
});
window.addEventListener('resize', () => { if (dialog.open && !zoomed) { fit(); hint(); } });
