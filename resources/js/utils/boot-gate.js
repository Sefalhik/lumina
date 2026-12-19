/**
 * Whether the boot sequence plays (LUMN-126), apart from what it plays: every page asks, and only a
 * page that answers yes downloads the sequence — its component, its script, its table of origins.
 */
import { readStored } from './storage.js';

export const STORAGE_KEY = 'boot_sequence_played';

/**
 * Once per session — never when animations are stopped, nor when the browser cannot remember having
 * played it: a visitor whose storage is unreadable would otherwise sit through it on every page
 * (Laurent's decision, 2026-11-14).
 *
 * @param {object} page
 * @param {() => { getItem: (key: string) => string | null }} page.storage
 *   the session's storage; reaching it or reading it may throw
 * @param {() => 'on' | 'off'} page.motion  whether animations run (utils/motion.js)
 * @returns {boolean}
 */
export function bootSequencePlays({ storage, motion }) {
    const mark = readStored(storage, STORAGE_KEY);
    // undefined: a mark that cannot be read counts as seen.
    return mark !== undefined && !mark && motion() === 'on';
}
