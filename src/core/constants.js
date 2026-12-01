// Names shared by the screen and the run.

export const APP_NAME = 'KinState';

/**
 * The app's version (package.json's, checked by a test). The screen shows it in Settings, and the run writes it to
 * status.json each time it saves, so a screen and a run from different updates are noticed.
 */
export const APP_VERSION = '0.10.0';

/** The program's two files in its Kindroid folder. One writer each: the screen writes settings, the run writes status. */
export const SETTINGS_FILE = 'settings.json';
export const STATUS_FILE = 'status.json';

/** The program's one action, run by the screen: read now, ask the first-activation question, start tracking. */
export const ACTION = 'update_status';
export const OPS = ['read', 'start', 'track'];

/** Kindroid starts the program every 15 minutes (weak version: fixed; spec, section 4.3). */
export const CHECK_EVERY_MIN = 15;

/** Days of chat the Kin sees when it is asked (grant chat:read:<days>), as in Clotheskin. */
export const CHAT_DAYS = 2;
