// The screen's state and what changes it: settings.json (written here), status.json (read here, written by the run),
// the program's action, and which view is open. No page here: `onChange` asks for a render, the announcer speaks.
import { normalizeSettings, normalizeScreenStatus as normalizeStatus, normalizeScreenEntry as normalizeEntry, normalizeProfile, profileOf } from '../core/screenState.js';
import { SETTINGS_FILE, STATUS_FILE, ACTION } from '../core/constants.js';
import { deviceTimeZone } from '../core/format.js';
/** @import { Settings, Status, Entry, Profile } from '../core/state.js' */
/** @typedef {{ id: string, name: string }} Who */
/** @typedef {{ name: 'status'|'need'|'away'|'profile', need?: string }} View */

// ------------------------------------------------------------ the state, and what it shows (pure)

/** `kins` is the first list from the page (null when the page answered files but not the Kins). */
export function initialState(kins) {
  /**
   * @type {{ kins: Who[], kinsKnown: boolean, settings: Settings, status: Status, statusText: string|null,
   *   busy: Object<string, string>, error: { kinId?: string, save?: boolean, text: string }|null, picking: boolean,
   *   settingsOpen: boolean, dragging: boolean, view: View, draft: Profile|null, savedAt: string|null }}
   */
  const S = {
    kins: kins || [],
    kinsKnown: Array.isArray(kins),
    settings: normalizeSettings(null),
    status: normalizeStatus(null),
    statusText: null, // status.json as last read: an unchanged file is not rendered again
    busy: {}, // kin id -> the action op running for that Kin
    error: null,
    picking: false, // the Kin list is open on the card
    settingsOpen: false,
    dragging: false, // true while dragging the interval slider so background polls do not interrupt
    view: { name: 'status' },
    draft: null, // the profile being edited (saved with Save profile)
    savedAt: null, // when the profile was last saved, for "Saved"
  };
  return S;
}

/** The Kins to show: the page's list, or (a still picture of the screen) the names status.json remembers. */
export function knownKins(S) {
  if (S.kinsKnown) return S.kins;
  return Object.entries(S.status.kins).filter(([, e]) => e.name).map(([id, e]) => ({ id, name: e.name || id }));
}

/** The Kin on screen; with several attached and none chosen, none (the person picks). */
export function selectedKin(S) {
  const list = knownKins(S);
  return list.find((k) => k.id === S.settings.kinId) || (list.length === 1 ? list[0] : null);
}

/** @returns {Entry} */
export const entryOf = (S, id) => S.status.kins[id] || normalizeEntry(null);

/** What the run needs from the screen and does not have yet: the person's time zone, and the only attached Kin. */
export function settingsFixes(S, tz) {
  /** @type {Partial<Settings>} */
  const fixes = {};
  if (S.settings.tz !== tz) fixes.tz = tz;
  if (S.kins.length === 1 && S.settings.kinId !== S.kins[0].id) fixes.kinId = S.kins[0].id;
  return fixes;
}

// ------------------------------------------------------------ the store

export function createStore({ channel, kins, clock, onChange, announcer }) {
  const S = initialState(kins);
  let savedSettings = S.settings;

  async function saveSettings(patch) {
    const change = normalizeSettings({ ...S.settings, ...patch });
    S.settings = change;
    onChange(); // at once; the save goes on
    try {
      await channel.write(SETTINGS_FILE, JSON.stringify(change));
      savedSettings = change;
      if (S.error && S.error.save) { S.error = null; onChange(); }
      return true;
    } catch {
      if (S.settings === change) S.settings = savedSettings;
      S.error = { save: true, text: 'Your change could not be saved in Kindroid. Try again in a moment.' };
      announcer.alertOnce(S.error.text);
      onChange();
      return false;
    }
  }

  async function loadSettings() {
    try { S.settings = savedSettings = normalizeSettings(await channel.read(SETTINGS_FILE)); } catch { /* defaults; saving will retry */ }
  }

  /** What the run needs from the screen, saved whenever the Kins are known. Never from a still picture (no Kin list). */
  function syncSettings() {
    if (!S.kinsKnown) return;
    const fixes = settingsFixes(S, deviceTimeZone());
    if (Object.keys(fixes).length) saveSettings(fixes);
  }

  async function loadStatus({ asked = false } = {}) {
    let body;
    try { body = await channel.read(STATUS_FILE); } catch { if (asked) onChange(); return; } // the next poll tries again
    if (body === S.statusText && !asked) return; // nothing new: no render, focus left alone
    S.statusText = body;
    S.status = normalizeStatus(body);
    onChange();
  }

  /** The program's action for the Kin on screen: read it now (op "read"), or start / go on with the first activation. */
  async function update(op = 'read') {
    const kin = selectedKin(S);
    if (!kin || S.busy[kin.id]) return; // repeated clicks join the run in progress
    S.busy[kin.id] = op;
    S.error = null;
    announcer.forget();
    onChange();
    try {
      const reply = await channel.action(ACTION, { kin: kin.id, op });
      if (!reply.ok) S.error = { kinId: kin.id, text: reply.summary || 'The update failed. Try again in a moment.' };
    } catch {
      S.error = { kinId: kin.id, text: 'Kindroid did not answer. Try again in a moment.' };
    }
    delete S.busy[kin.id];
    await loadStatus({ asked: true });
    if (S.error) announcer.alertOnce(S.error.text);
    else announcer.announce(op === 'read' ? `${kin.name} was read.` : `Asked ${kin.name}.`);
  }

  return {
    S, saveSettings, loadSettings, syncSettings, loadStatus, update,
    known: () => knownKins(S),
    selectedKin: () => selectedKin(S),
    entryOf: (id) => entryOf(S, id),
    profile: () => { const kin = selectedKin(S); return profileOf(S.settings, kin ? kin.id : null); },

    pick(kin) {
      S.picking = false;
      S.error = null;
      S.view = { name: 'status' };
      saveSettings({ kinId: kin.id });
      announcer.announce(`Selected ${kin.name}.`);
    },

    /** Opens a view. The profile starts a draft from what is saved. */
    go(view) {
      S.view = view;
      if (view.name === 'profile') { S.draft = profileOf(S.settings, (selectedKin(S) || { id: null }).id); S.savedAt = null; }
      onChange();
    },

    /** Changes the profile draft. `render`: show it at once (a list changed); typing waits for Save. */
    setDraft(patch, { render = false } = {}) {
      if (!S.draft) return;
      S.draft = normalizeProfile({ ...S.draft, ...patch });
      S.savedAt = null;
      if (render) onChange();
    },

    async saveProfile() {
      const kin = selectedKin(S);
      if (!kin || !S.draft) return;
      const ok = await saveSettings({ profiles: { ...S.settings.profiles, [kin.id]: normalizeProfile(S.draft) } });
      if (!ok) return;
      S.savedAt = clock().toISOString();
      announcer.announce(`${kin.name}’s profile was saved.`);
      onChange();
    },

    /** The page sent the Kin list again (the person attached or detached a Kin). */
    kinsChanged(list) {
      S.kins = list;
      S.kinsKnown = true;
      syncSettings();
      loadStatus({ asked: false });
      onChange();
    },
  };
}
