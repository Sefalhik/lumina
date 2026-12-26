import { describe, expect, it } from 'vitest';
import { faultOf } from '../../tests/e2e/helpers/focus-ring.js';

/**
 * The judgement of tests/e2e/focus-ring.spec.js (LUMN-27), on lines of pixels written by hand. An instrument that
 * is wrong says nothing: each way a ring can be invisible is refused here, without a browser.
 */

const WHITE = [1, 1, 1];
const BLACK = [0, 0, 0];
/** 2.7:1 against white: under what a ring needs. */
const GREY = [0.62, 0.62, 0.62];

const times = (count, pixel) => Array.from({ length: count }, () => pixel);
const line = (...runs) => runs.flatMap(([count, pixel]) => times(count, pixel));

describe('a focus ring, judged on the pixels drawn', () => {
    it('is accepted at two pixels, dark on both sides', () => {
        expect(faultOf(line([5, BLACK], [2, WHITE], [5, BLACK]), WHITE, 1)).toBeNull();
    });

    it('is accepted when scanlines darken it a little', () => {
        expect(faultOf(line([5, BLACK], [2, [0.86, 0.86, 0.86]], [5, BLACK]), WHITE, 1)).toBeNull();
    });

    it.each([
        ['is not drawn', line([12, BLACK]), 'no ring'],
        ['is of another colour in one channel alone', line([5, BLACK], [2, [1, 1, 0.8]], [5, BLACK]), 'no ring'],
        ['is one pixel thick', line([5, BLACK], [1, WHITE], [6, BLACK]), '1 px thick'],
        ['drowns in a halo outside', line([5, GREY], [2, WHITE], [5, BLACK]), '2.7:1 outside'],
        ['touches a button of its own lightness', line([5, BLACK], [2, WHITE], [5, GREY]), '2.7:1 inside'],
        ['cannot be told from the element it fills', line([5, BLACK], [7, WHITE]), 'a ring with no end'],
        [
            'starts at the edge of the image',
            line([1, BLACK], [2, WHITE], [9, BLACK]),
            'nothing to compare it with outside',
        ],
        [
            'stops at the edge of the image',
            line([9, BLACK], [2, WHITE], [1, BLACK]),
            'nothing to compare it with inside',
        ],
    ])('is refused when it %s', (_, pixels, fault) => {
        expect(faultOf(pixels, WHITE, 1)).toBe(fault);
    });

    it('is measured in pixels of the page on a screen of double density', () => {
        expect(faultOf(line([8, BLACK], [4, WHITE], [8, BLACK]), WHITE, 2)).toBeNull();
        expect(faultOf(line([8, BLACK], [2, WHITE], [8, BLACK]), WHITE, 2)).toBe('1 px thick');
    });

    it('may lose half a pixel of the page to a position between two pixels, no more', () => {
        expect(faultOf(line([8, BLACK], [1, GREY], [3, WHITE], [1, GREY], [8, BLACK]), WHITE, 2)).toBeNull();
        expect(faultOf(line([8, BLACK], [1, GREY], [2, WHITE], [1, GREY], [8, BLACK]), WHITE, 2)).toBe('1 px thick');
    });
});
