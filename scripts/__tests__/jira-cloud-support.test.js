// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { JIRA_CLOUD, unlikeJira } from './support/jira-cloud.js';

describe('unlikeJira — what it refuses of a stand-in', () => {
    const real = { id: '1', released: true, date: null, list: [{ id: '1' }, { id: '2', name: 'x' }], none: [] };

    it('accepts what JIRA answers, and less', () => {
        expect(unlikeJira(real, real)).toEqual([]);
        expect(unlikeJira({ id: '9' }, real)).toEqual([]);
        expect(unlikeJira({ list: [{ name: 'y' }, { id: '3' }], none: [] }, real)).toEqual([]);
    });

    it.each([
        ['a key JIRA does not have', { uuid: '1' }, 'answer.uuid does not exist in JIRA'],
        ['a number for a text', { id: 1 }, 'answer.id is number, and string in JIRA'],
        ['a text for a boolean', { released: 'true' }, 'answer.released is string, and boolean in JIRA'],
        ['nothing for a text', { id: null }, 'answer.id is null, and string in JIRA'],
        ['an object for a list', { list: {} }, 'answer.list is object, and array in JIRA'],
        [
            'an item like none of them',
            { list: [{ id: '1' }, { id: 3 }] },
            'answer.list[1].id is number, and string in JIRA',
        ],
        ['an item where JIRA was only seen with none', { none: ['x'] }, 'answer.none[0] has no model'],
    ])('names %s', (_, played, message) => {
        expect(unlikeJira(played, real)).toEqual([message]);
    });
});

// The scripts rest on these: what was recorded has to show them.
describe('the answers recorded', () => {
    it('hold a version released and dated, and one that is neither', () => {
        expect(JIRA_CLOUD.versions).toMatchObject([
            { released: true, releaseDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
            {},
        ]);
        expect(JIRA_CLOUD.versions[1]).not.toHaveProperty('releaseDate');
    });

    it('hold an issue with a resolution and one without, and what comes back for keys that name none', () => {
        expect(JIRA_CLOUD.fetch.issues.map(({ fields }) => fields.resolution === null)).toEqual([false, true]);
        expect(JIRA_CLOUD.fetchNone).toMatchObject({ issues: [], issueErrors: [] });
    });
});
