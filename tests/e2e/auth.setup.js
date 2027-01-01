import { expect, test as setup } from './helpers/test.js';
import { ADMIN_SESSIONS } from './helpers/auth.js';
import { sessionFileFor, slotsUsedBy, urlFor } from './helpers/workers.js';

/**
 * Creates one isolated server-side admin session per group of specs, on the server of every slot the run uses.
 *
 * Separate browser contexts are not enough: two contexts built from the same
 * storageState send the same laravel_session cookie and therefore share one
 * server-side session. Distinct auth files mean distinct cookies, hence fully
 * isolated flash-message stores.
 *
 * Each slot has its own database (LUMN-111), and a session exists only in the database that
 * created it: every group therefore gets one session per slot, and helpers/test.js hands each test
 * the one of its own slot. See helpers/auth.js for why each group needs its own.
 *
 * Asked for without a page: what is kept is a cookie. Each session used to open the dashboard in the browser, the snow of
 * its theme included: forty-four pages, which Firefox could not draw within the time of a test on a slow machine of CI,
 * on 2027-01-01.
 *
 * The slots are prepared in parallel, and each slot's sessions one after the other. Parallel across
 * slots, because every slot has its own server and database. In series within a slot, because
 * `php artisan serve` handles one request at a time — nothing to gain — and /e2e/admin-auth runs
 * User::firstOrCreate: two concurrent calls on one database could both try to create the admin.
 */
setup('create admin sessions on every slot', async ({ playwright: { request } }, { config }) => {
    await Promise.all(
        slotsUsedBy(config.workers).map(async (slot) => {
            for (const group of ADMIN_SESSIONS) {
                const session = await request.newContext({ baseURL: urlFor(slot) });
                const answer = await session.get('/e2e/admin-auth');
                expect(answer.url()).toMatch(/\/fr\/admin$/);
                expect(answer.status()).toBe(200);
                await session.storageState({ path: sessionFileFor(group, slot) });
                await session.dispose();
            }
        }),
    );
});
