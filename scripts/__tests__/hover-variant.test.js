import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compile } from 'tailwindcss';
import { describe, expect, it } from 'vitest';

/**
 * The `hover` variant of resources/css/app.css (LUMN-27): what the pointer lights up, keyboard focus lights up too,
 * in every class of the project and without anyone having to remember it.
 */

const source = readFileSync(join(import.meta.dirname, '../../resources/css/app.css'), 'utf8');
const variant = source.match(/@custom-variant hover \{[\s\S]*?\n\}/)?.[0] ?? '';

/** The CSS Tailwind writes for one class, spaces collapsed. */
async function cssFor(name) {
    const { build } = await compile(`${variant}\n@tailwind utilities;`);
    return build([name]).replace(/\s+/g, ' ');
}

describe('the hover variant', () => {
    it('applies to keyboard focus as well as to the pointer', async () => {
        const css = await cssFor('hover:underline');

        expect(css).toContain('.hover\\:underline:focus-visible { text-decoration-line: underline; }');
        expect(css).toContain('@media (hover: hover) { .hover\\:underline:hover {');
    });

    it('does so for what a group lights up inside itself', async () => {
        const css = await cssFor('group-hover:underline');

        expect(css).toContain(':is(:where(.group):focus-visible .group-hover\\:underline) {');
        expect(css).toContain('@media (hover: hover) { :is(:where(.group):hover .group-hover\\:underline) {');
    });

    it('never answers to a focus the pointer gave', async () => {
        expect(await cssFor('hover:underline')).not.toMatch(/:focus(?!-visible)/);
    });
});
