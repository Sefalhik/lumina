// Checks a coverage configuration against the files it names (LUMN-159).
//
// vitest.config.js holds some files to a threshold of their own. A threshold only checks a file the
// coverage measures, and Vitest says nothing when it does not: take a file out of `include`, and
// its 100% goes on passing, over nothing. Nor does it say anything of a metric left out of a
// threshold: the file is then held to the global 80% on that one. coverage-scope.test.js applies
// both checks to the configuration.
import { matchesGlob } from 'node:path';

// The keys of `thresholds` that are metrics; every other key names files.
const METRICS = ['statements', 'branches', 'functions', 'lines'];

/**
 * The patterns of `thresholds` that check nothing: those naming no file of the repository, and
 * those naming a file `include` leaves out.
 *
 * @param {{include: string[], thresholds: Record<string, unknown>}} coverage
 * @param {(pattern: string) => string[]} filesMatching  the files of the repository a pattern names
 * @returns {string[]}
 */
export function unmeasuredThresholds({ include, thresholds }, filesMatching) {
    return Object.keys(thresholds)
        .filter((key) => !METRICS.includes(key))
        .filter((pattern) => {
            const files = filesMatching(pattern);
            return files.length === 0 || files.some((file) => !include.some((measured) => matchesGlob(file, measured)));
        });
}

/**
 * The patterns of `thresholds` that leave a metric out, and so hold their files to less than they
 * say on it — a threshold that is not an object of metrics at all among them.
 *
 * @param {{thresholds: Record<string, unknown>}} coverage
 * @returns {string[]}
 */
export function partialThresholds({ thresholds }) {
    return Object.entries(thresholds)
        .filter(([key]) => !METRICS.includes(key))
        .filter(([, metrics]) => Object(metrics) !== metrics || METRICS.some((metric) => !(metric in metrics)))
        .map(([pattern]) => pattern);
}
