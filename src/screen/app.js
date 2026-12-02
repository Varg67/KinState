// The screen: a view of status.json (written by the run) and the controls that write settings.json. The run does the
// work, every 15 minutes or when Update status is pressed; the screen never asks the Kin anything itself.
// Here the pieces meet: the store (state and actions), the announcer (screen reader), the views (the page) and what
// only the page knows: focus, scrolling, the theme and the timers.
import { h, keepFocus } from './dom.js';
import { createStore } from './store.js';
import { createAnnouncer } from './announcer.js';
import { renderStatus } from './views/status.js';
import { renderNeedDetail } from './views/needDetail.js';
import { renderAway } from './views/away.js';
import { renderProfile } from './views/profile.js';
import { renderSettings } from './views/settings.js';
import { renderNoKin } from './views/kinList.js';
import { formatRelative, safeTimeZone } from '../core/format.js';

const POLL_MS = 60000; // status.json is read again every minute while the screen is visible
const POLL_WAITING_MS = 5000; // ...and every 5 seconds while a first-activation line is being asked again
const RELATIVE_MS = 30000; // "5 minutes ago" is brought up to date this often

/** Whether the Kin on screen has a first-activation line being asked again (its answer comes in a few seconds). */
function waitingForAnswer(store) {
  const kin = store.selectedKin();
  const b = kin ? store.entryOf(kin.id).bootstrap : null;
  return Boolean(b && ((b.waiting && b.waiting.length > 0) || b.answers.some((a) => a.retrying)));
}

function applyTheme(id) {
  if (id === 'sage') document.documentElement.setAttribute('data-theme', 'sage');
  else document.documentElement.removeAttribute('data-theme');
}

/** The page for the current view. */
function renderView(v) {
  const kin = v.store.selectedKin();
  if (!kin) return [renderNoKin(v)];
  const view = v.S.view;
  if (view.name === 'need' && view.need) return renderNeedDetail(v, kin, view.need);
  if (view.name === 'away') return renderAway(v, kin);
  if (view.name === 'profile') return renderProfile(v, kin);
  const main = renderStatus(v, kin);
  return [].concat(main, [renderSettings(v)]);
}

/**
 * Starts the screen on a connected channel. `kins` is the first list from the page (null when the page answered
 * files but not the Kins, e.g. a still picture of the screen: the names then come from status.json).
 */
export async function startApp({ root, channel, kins, clock = () => new Date() }) {
  const announcer = createAnnouncer(document);
  const store = createStore({ channel, kins, clock, announcer, onChange: () => render() });
  let lastView = '';

  const ui = {
    renderAndFocus(key) { render(); const el = root.querySelector(`[data-key="${key}"]`); if (el) el.focus(); },
    /** Opens a view and puts the keyboard on `focusKey` (the back button, or the row that opened it). */
    go(view, focusKey) { store.go(view); const el = root.querySelector(`[data-key="${focusKey}"]`); if (el) el.focus({ preventScroll: true }); },
    applyTheme,
  };

  function render() {
    if (store.S.dragging) return;
    const now = clock();
    const v = { S: store.S, store, ui, now, tz: safeTimeZone(store.S.settings.tz) };
    const viewKey = JSON.stringify(store.S.view);
    const hadFocus = root.contains(document.activeElement);
    keepFocus(root, () => {
      // replaceChildren would show a null as the text "null"
      root.replaceChildren(h('header', { class: 'app-head' }, h('h1', {}, 'KinState'), h('p', {}, 'Your Kin’s body over real time')), ...renderView(v).flat(Infinity).filter(Boolean));
    });
    if (viewKey !== lastView) { lastView = viewKey; window.scrollTo(0, 0); }
    // The focused control is gone (a view closed, the Kin detached): the keyboard stays in the app.
    if (hadFocus && !root.contains(document.activeElement)) {
      const fallback = root.querySelector('[data-key="back"], [data-key="update"], [data-key^="pick-"], button');
      if (fallback) fallback.focus();
    }
  }

  await store.loadSettings();
  applyTheme(store.S.settings.theme);
  await store.loadStatus();
  store.syncSettings();
  channel.onKins((list) => store.kinsChanged(list));
  setInterval(() => { if (document.visibilityState !== 'hidden') store.loadStatus(); }, POLL_MS);
  setInterval(() => { if (document.visibilityState !== 'hidden' && waitingForAnswer(store)) store.loadStatus(); }, POLL_WAITING_MS);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') store.loadStatus(); });
  setInterval(() => { for (const el of root.querySelectorAll('.rel[data-iso]')) el.textContent = formatRelative(el.getAttribute('data-iso'), clock()); }, RELATIVE_MS);
  render();
}
