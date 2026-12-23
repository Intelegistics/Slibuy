/** Signing in to sliBuy through this site's server, and calls that need it. */
import { $, closeOnBackdrop, toast } from './ui.js';

/** server: 'checking' | 'ready' | 'missing' (a static copy of this site, such as GitHub Pages). */
export const account = { server: 'checking', signedIn: false, uid: '', name: '' };
export const accountEvents = new EventTarget();

function setAccount(next) {
  const before = JSON.stringify(account);
  Object.assign(account, { signedIn: false, uid: '', name: '' }, next);
  renderAccount();
  if (JSON.stringify(account) !== before) accountEvents.dispatchEvent(new Event('change'));
}

export async function api(path, options) {
  let response, data;
  try { response = await fetch(`/api/${path}`, { credentials: 'same-origin', ...options }); data = await response.json(); }
  catch { throw Object.assign(new Error('Couldn’t reach this site’s server. Check your connection and try again.'), { code: 'offline', status: response?.status }); }
  if ((data.error === 'signed_out' || data.sessionEnded) && account.signedIn) { setAccount({ signedIn: false }); toast('sliBuy signed you out. Sign in again to bid and see your shipping and wins.'); }
  if (!response.ok) throw Object.assign(new Error(data.message || 'That didn’t work. Try again.'), { code: data.error, status: response.status, detail: data });
  return data;
}

function renderAccount() {
  const button = $('accountButton');
  button.hidden = account.server !== 'ready';
  button.classList.toggle('has-items', account.signedIn);
  $('accountLabel').textContent = account.signedIn ? account.name || 'Signed in' : 'Sign in';
  button.title = account.signedIn ? 'Your sliBuy sign-in' : 'Sign in to sliBuy';
  $('signedOutPanel').hidden = account.signedIn;
  $('signedInPanel').hidden = !account.signedIn;
  $('accountName').textContent = account.name ? `Signed in as ${account.name}.` : 'You’re signed in.';
}

let afterSignIn = null;
/** Open the sign-in window. `then` runs once if the visitor signs in from it. */
export function openAccount(then = null) {
  afterSignIn = then;
  $('signInError').hidden = true;
  if (!$('accountDialog').open) $('accountDialog').showModal();
  if (!account.signedIn) $('signInUser').focus();
}

$('signInForm').addEventListener('submit', async event => {
  event.preventDefault();
  const button = $('signInButton');
  button.disabled = true; button.textContent = 'Signing in to sliBuy…'; $('signInError').hidden = true;
  try {
    const data = await api('session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: $('signInUser').value, password: $('signInPassword').value }) });
    setAccount(data);
    $('accountDialog').close();
    toast(data.name ? `Signed in to sliBuy as ${data.name}.` : 'Signed in to sliBuy.');
    const then = afterSignIn; afterSignIn = null; then?.();
  } catch (error) {
    $('signInError').textContent = error.message; $('signInError').hidden = false; $('signInPassword').focus();
  } finally { $('signInPassword').value = ''; button.disabled = false; button.textContent = 'Sign in'; }
});
$('signOutButton').addEventListener('click', async () => {
  $('signOutButton').disabled = true;
  try { await api('session', { method: 'DELETE' }); accountEvents.dispatchEvent(new Event('signout')); setAccount({ signedIn: false }); $('accountDialog').close(); toast('Signed out of sliBuy on this browser.'); }
  catch (error) { toast(error.message); }
  finally { $('signOutButton').disabled = false; }
});
$('accountButton').addEventListener('click', () => openAccount());
$('closeAccount').addEventListener('click', () => $('accountDialog').close());
$('wonFromAccount').addEventListener('click', () => $('accountDialog').close());
$('showPassword').addEventListener('click', () => {
  const show = $('signInPassword').type === 'password';
  $('signInPassword').type = show ? 'text' : 'password';
  $('showPassword').textContent = show ? 'Hide' : 'Show';
  $('showPassword').setAttribute('aria-pressed', String(show));
});
closeOnBackdrop($('accountDialog'));

/** On load: is this browser still signed in, or has sliBuy ended the session? */
export const accountReady = (async () => {
  try {
    const data = await api('session');
    account.server = 'ready';
    setAccount(data);
    if (data.ended) toast('sliBuy ended your session. Sign in again when you need shipping or items won.');
  } catch (error) {
    account.server = error.status === undefined || error.status >= 500 ? 'ready' : 'missing';
    setAccount({ signedIn: false });
  }
  accountEvents.dispatchEvent(new Event('change'));
})();
