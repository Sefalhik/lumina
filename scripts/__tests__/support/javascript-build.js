// What the JavaScript of a build is made of (LUMN-126): which module went into which file, and what
// a page downloads when it asks for one. Read by javascript-build.test.js.
import { build } from 'vite';

/**
 * Builds the site as `npm run build` does, in memory: nothing is written, and what is read is the
 * code as it stands, never a build left from another day.
 *
 * @param {string} root  the repository
 * @returns {Promise<object[]>} the JavaScript files of the build, as Rolldown describes them
 */
export async function javaScriptFiles(root) {
    const { output } = await build({ root, logLevel: 'error', build: { write: false } });
    return output.filter(({ type, fileName }) => type === 'chunk' && fileName.endsWith('.js'));
}

/**
 * The file asked for, and every file it imports, however far: all of them are downloaded before a
 * line of it runs. What it imports on demand is not.
 *
 * @param {{ fileName: string, imports: string[] }[]} files
 * @param {string} fileName
 * @returns {object[]}
 */
export function downloadedWith(files, fileName) {
    const found = new Set([fileName]);
    for (const name of found) {
        files.find((file) => file.fileName === name).imports.forEach((imported) => found.add(imported));
    }
    return files.filter((file) => found.has(file.fileName));
}

/**
 * The modules that really are in a file: those Rolldown kept something of.
 *
 * @param {{ modules: Record<string, { renderedLength: number }> }} file
 * @returns {string[]}
 */
export function modulesIn({ modules }) {
    return Object.entries(modules)
        .filter(([, { renderedLength }]) => renderedLength > 0)
        .map(([id]) => id);
}

/**
 * The npm package a module belongs to, or null for a module of the site.
 *
 * @param {string} id
 * @returns {string | null}
 */
export function packageOf(id) {
    return id.match(/(?:^|.*\/)node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1] ?? null;
}
