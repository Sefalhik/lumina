// What JIRA Cloud really answers, recorded: fixtures/jira-cloud-answers.json says from where. The stand-ins that
// play JIRA are held to it: a stand-in written from memory proves the memory of whoever wrote it.
import { read } from './repository.js';

export const JIRA_CLOUD = JSON.parse(read('scripts/__tests__/fixtures/jira-cloud-answers.json'));

const kindOf = (value) => (value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value);

/**
 * What a stand-in answers that JIRA would not: a key JIRA does not have, or a value of another kind. A stand-in may
 * say less than JIRA, never otherwise. In a list of the real answer, any of its items will do.
 *
 * @param {unknown} played
 * @param {unknown} real
 * @param {string} [path]
 * @returns {string[]} empty when there is nothing to say
 */
export function unlikeJira(played, real, path = 'answer') {
    if (kindOf(played) !== kindOf(real)) return [`${path} is ${kindOf(played)}, and ${kindOf(real)} in JIRA`];
    if (Array.isArray(played)) {
        return played.flatMap((item, index) => {
            const tries = real.map((other) => unlikeJira(item, other, `${path}[${index}]`));
            return tries.some((found) => found.length === 0) ? [] : (tries[0] ?? [`${path}[${index}] has no model`]);
        });
    }
    if (kindOf(played) !== 'object') return [];
    return Object.keys(played).flatMap((key) =>
        key in real ? unlikeJira(played[key], real[key], `${path}.${key}`) : [`${path}.${key} does not exist in JIRA`],
    );
}
