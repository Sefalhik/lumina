// Lock requirers — which installed packages require each copy of a package, read from
// package-lock.json (LUMN-163). Imported by scripts/__tests__/advisory-premises.test.js.
//
// An advisory may be accepted (accepted-advisories.json) because the flawed copies are reached through one
// chain alone: js-beautify's, until 2026-12-31. An acceptance holds for an advisory and a package, whatever
// path the package arrives by: the day a build tool requires a flawed glob, the acceptance would cover it
// without a word. This finds the copies that break that claim.

const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
const FOLDER = 'node_modules/';

/**
 * The packages of a lockfile, keyed by install path — `""` for the project, `node_modules/a`,
 * `node_modules/a/node_modules/b`. A lockfile that lists none is refused: read as empty, it would
 * vouch for every claim.
 *
 * @param {unknown} lock
 * @returns {Record<string, {version?: string} & Record<string, unknown>>}
 */
export function packagesOf(lock) {
    const packages = /** @type {{packages?: unknown}} */ (lock)?.packages;
    if (typeof packages !== 'object' || packages === null || !('' in packages)) {
        throw new Error('Not a package-lock.json of npm 7 or later: no "packages" with the project at "".');
    }
    return /** @type {Record<string, {version?: string} & Record<string, unknown>>} */ (packages);
}

/**
 * The package name an install path ends with — `@scope/name` included; `""` for the project.
 *
 * @param {string} path
 * @returns {string}
 */
export function nameAt(path) {
    return path.slice(path.lastIndexOf(FOLDER) + FOLDER.length);
}

/**
 * Where `name`, required by the package installed at `from`, is found: in `from`'s own node_modules,
 * then in each enclosing one up to the project's, as Node resolves it. `null` when it is installed
 * nowhere on that way — an optional dependency left out.
 *
 * @param {Record<string, unknown>} packages
 * @param {string} from
 * @param {string} name
 * @returns {string | null}
 */
export function resolveFrom(packages, from, name) {
    for (let folder = from; ; folder = folder.slice(0, Math.max(folder.lastIndexOf(`/${FOLDER}`), 0))) {
        const candidate = `${folder === '' ? '' : `${folder}/`}${FOLDER}${name}`;
        if (candidate in packages) return candidate;
        if (folder === '') return null;
    }
}

/**
 * Every package installed at a path, with the paths of the packages it requires.
 *
 * @param {Record<string, Record<string, unknown>>} packages
 * @returns {Map<string, string[]>}
 */
function requirementsOf(packages) {
    return new Map(
        Object.entries(packages).map(([path, entry]) => [
            path,
            DEPENDENCY_FIELDS.flatMap((field) => Object.keys(/** @type {object} */ (entry[field] ?? {})))
                .map((name) => resolveFrom(packages, path, name))
                .filter((resolved) => resolved !== null),
        ]),
    );
}

/**
 * Whether `version` comes before `fixed`. Both are `major.minor.patch`, with an optional pre-release:
 * a pre-release comes before its release, and one that differs from a pre-release `fixed` is counted
 * below it — this compares no pre-releases, and a copy flagged by mistake costs a look, one missed
 * costs the claim. A version that cannot be read is refused rather than guessed.
 *
 * @param {string} version
 * @param {string} fixed
 * @returns {boolean}
 */
export function isBelow(version, fixed) {
    const [a, b] = [version, fixed].map((text) => {
        const parts = /^(\d+)\.(\d+)\.(\d+)(-.+)?$/.exec(text);
        if (parts === null) throw new Error(`Not a version this check can compare: "${text}".`);
        return parts;
    });
    for (const index of [1, 2, 3]) {
        if (Number(a[index]) !== Number(b[index])) return Number(a[index]) < Number(b[index]);
    }
    return a[4] !== undefined && a[4] !== b[4];
}

/**
 * The copies of the flawed packages that something outside `root`'s chain requires: each copy below
 * its fixed version, with the requirers that are not `root` nor anything `root` brings in. Empty when
 * the flaws are reached through `root` alone.
 *
 * @param {unknown} lock
 * @param {string} root the package the flaws are meant to sit under — js-beautify
 * @param {Record<string, string>} fixed the first fixed version of each flawed package
 * @returns {{path: string, version: string, requirers: string[]}[]}
 */
export function copiesReachedOutside(lock, root, fixed) {
    const packages = packagesOf(lock);
    const requirements = requirementsOf(packages);

    const chain = new Set(Object.keys(packages).filter((path) => nameAt(path) === root));
    // A Set visits what is added while it is walked: the loop follows the chain to its end. Every path
    // in it is a key of the lockfile, so each has its requirements.
    for (const path of chain) {
        for (const required of /** @type {string[]} */ (requirements.get(path))) chain.add(required);
    }

    return Object.entries(packages)
        .filter(([path]) => Object.hasOwn(fixed, nameAt(path)))
        .filter(([path, entry]) => isBelow(String(entry.version), fixed[nameAt(path)]))
        .map(([path, entry]) => ({
            path,
            version: String(entry.version),
            requirers: [...requirements]
                .filter(([from, required]) => required.includes(path) && !chain.has(from))
                .map(([from]) => from),
        }))
        .filter((copy) => copy.requirers.length > 0);
}

/**
 * The first fixed version of each package, read from the reasons of its acceptances — "Fixed in
 * 14.0.6 only" — the highest when several advisories name the same package. A reason that does not
 * say it is refused: the check would otherwise know nothing to compare against.
 *
 * @param {{package: string, reason: string}[]} accepted
 * @param {string[]} names
 * @returns {Record<string, string>}
 */
export function fixedVersions(accepted, names) {
    /** @type {Record<string, string>} */
    const fixed = {};
    for (const { package: name, reason } of accepted.filter((entry) => names.includes(entry.package))) {
        const stated = /^Fixed in (\S+) only;/.exec(reason);
        if (stated === null) throw new Error(`The acceptance of ${name} does not begin "Fixed in <version> only;".`);
        if (!(name in fixed) || isBelow(fixed[name], stated[1])) fixed[name] = stated[1];
    }
    return fixed;
}
