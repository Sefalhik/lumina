import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountIslands } from '../islands.js';

const COMPONENT = { name: 'Component' };

/** An island whose loading can be watched. */
const island = (id, options = {}) => ({ id, load: vi.fn(() => COMPONENT), ...options });

const element = (id) => document.getElementById(id);

describe('mountIslands', () => {
    beforeEach(() => {
        document.body.innerHTML = '<div id="here" data-first-name="Case"></div><div id="there"></div>';
    });

    it('mounts each island in its element, and nothing in the others', async () => {
        const mount = vi.fn();

        await Promise.all(mountIslands({ doc: document, islands: [island('here'), island('there')], mount }));

        expect(mount.mock.calls).toEqual([
            [COMPONENT, undefined, element('here')],
            [COMPONENT, undefined, element('there')],
        ]);
    });

    it('does not load an island the page has no element for, nor ask whether it has anything to do', async () => {
        const mount = vi.fn();
        const absent = island('elsewhere', { when: vi.fn(() => true) });

        expect(mountIslands({ doc: document, islands: [absent], mount })).toEqual([]);

        expect(absent.load).not.toHaveBeenCalled();
        expect(absent.when).not.toHaveBeenCalled();
        expect(mount).not.toHaveBeenCalled();
    });

    it('does not load an island that has nothing to do on this page', async () => {
        const mount = vi.fn();
        const idle = island('here', { when: () => false });
        const busy = island('there', { when: () => true });

        await Promise.all(mountIslands({ doc: document, islands: [idle, busy], mount }));

        expect(idle.load).not.toHaveBeenCalled();
        expect(mount.mock.calls).toEqual([[COMPONENT, undefined, element('there')]]);
    });

    it('waits for the component of an island loaded on demand', async () => {
        const mount = vi.fn();
        const onDemand = island('here', { load: async () => COMPONENT });

        await Promise.all(mountIslands({ doc: document, islands: [onDemand], mount }));

        expect(mount).toHaveBeenCalledWith(COMPONENT, undefined, element('here'));
    });

    it("gives an island its props, read from its element's data attributes", async () => {
        const mount = vi.fn();
        const withProps = island('here', { props: ({ firstName }) => ({ greeting: `Hello ${firstName}` }) });

        await Promise.all(mountIslands({ doc: document, islands: [withProps], mount }));

        expect(mount).toHaveBeenCalledWith(COMPONENT, { greeting: 'Hello Case' }, element('here'));
    });

    it('tells the failure of one island, and mounts the others', async () => {
        const mount = vi.fn();
        const lost = island('here', { load: () => Promise.reject(new TypeError('lost on the network')) });

        const [first, second] = await Promise.allSettled(
            mountIslands({ doc: document, islands: [lost, island('there')], mount }),
        );

        expect(first).toMatchObject({ status: 'rejected', reason: { message: 'lost on the network' } });
        expect(second.status).toBe('fulfilled');
        expect(mount.mock.calls).toEqual([[COMPONENT, undefined, element('there')]]);
    });

    it('a component that throws as it mounts takes no other with it, and tells', async () => {
        const mount = vi.fn((component, props, el) => {
            if (el.id === 'here') throw new Error('broken props');
        });

        const [first, second] = await Promise.allSettled(
            mountIslands({ doc: document, islands: [island('here'), island('there')], mount }),
        );

        expect(first).toMatchObject({ status: 'rejected', reason: { message: 'broken props' } });
        expect(second.status).toBe('fulfilled');
    });
});
