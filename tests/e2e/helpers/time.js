/**
 * The page's timers, in the test's hands (LUMN-180): the snow and the boot sequence run on `setTimeout`, and a machine
 * too slow for them made their tests fail, or say nothing.
 *
 * Timers only. An animation of the stylesheet has a clock of its own: ask the browser for it, with `getAnimations()`.
 */

/** To call before the page opens. Its time then runs as usual, until it is played. */
export const holdTime = (page) => page.clock.install();

/**
 * The page has drawn what was just asked of it: two of its frames, however long they take.
 *
 * For what must not change. An assertion that waits is content at the first look, and the first look can come before
 * the page has heard of the gesture: it would read the state of before, and find it unchanged.
 */
export const drawn = (page) =>
    page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

/** Plays this much of the page's time at once: every timer due fires, in order, however slow the machine. */
export const playTime = (page, milliseconds) => page.clock.runFor(milliseconds);
