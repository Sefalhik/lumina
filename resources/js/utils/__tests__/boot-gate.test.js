import { describe, expect, it, vi } from 'vitest';
import { bootSequencePlays, STORAGE_KEY } from '../boot-gate.js';

/** A session's storage holding `mark` under the sequence's key, and nothing else. */
const holding = (mark) => () => ({ getItem: (key) => (key === STORAGE_KEY ? mark : null) });

const refusals = {
    'storage that cannot be reached': () => {
        throw new DOMException('refused', 'SecurityError');
    },
    'storage that cannot be read': () => ({
        getItem: () => {
            throw new DOMException('refused', 'SecurityError');
        },
    }),
};

describe('bootSequencePlays', () => {
    it.each([
        ['a first visit', null],
        ['an empty mark, which says nothing', ''],
    ])('plays on %s, animations running', (_, mark) => {
        expect(bootSequencePlays({ storage: holding(mark), motion: () => 'on' })).toBe(true);
    });

    it('does not play once animations are stopped', () => {
        expect(bootSequencePlays({ storage: holding(null), motion: () => 'off' })).toBe(false);
    });

    it('does not play twice in a session', () => {
        expect(bootSequencePlays({ storage: holding('1'), motion: () => 'on' })).toBe(false);
    });

    it.each(Object.entries(refusals))('does not play with %s: it would on every page', (_, storage) => {
        expect(bootSequencePlays({ storage, motion: () => 'on' })).toBe(false);
    });

    it('only reads: asking does not mark the sequence as played', () => {
        const store = { getItem: vi.fn(() => null), setItem: vi.fn() };

        bootSequencePlays({ storage: () => store, motion: () => 'on' });

        expect(store.setItem).not.toHaveBeenCalled();
    });
});
