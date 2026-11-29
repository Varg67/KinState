// Names shared by the screen and (later) the run.

export const APP_NAME = 'KinState';
export const APP_VERSION = '0.1.0';

/** The program's two files in its Kindroid folder. One writer each: the screen writes settings, the run writes status. */
export const SETTINGS_FILE = 'settings.json';
export const STATUS_FILE = 'status.json';

/** The program's one action (Update status, Start tracking), run by the screen. */
export const ACTION = 'update_status';

/** Kindroid starts the program every 15 minutes (weak version: fixed; spec, section 4.3). */
export const CHECK_EVERY_MIN = 15;
