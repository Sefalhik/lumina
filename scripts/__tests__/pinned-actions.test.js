// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { actionPins } from '../pinned-actions.js';
import { renovateConfig, yamlUnder } from './support/repository.js';

/**
 * Every action is pinned by SHA and names the full version of that commit (LUMN-84): without it,
 * Renovate cannot date an update, and `renovate/stability-days` stays pending for ever — a check that
 * never answers is a check nobody reads. The refusals of the reader are proven first, on fixed input;
 * the real workflows only ever show it the accepted form.
 *
 * What no test can see without the network: that the version named is really the one of the commit.
 * Renovate reads both, on its next visit.
 */

const SHA = '0123456789abcdef0123456789abcdef01234567';
const step = (uses) => `jobs:\n  a:\n    steps:\n      - name: One\n        ${uses}\n`;

describe('actionPins', () => {
    it('reads the action, the commit and the version of every step, in order', () => {
        const workflow = `    steps:\n      - uses: actions/checkout@${SHA} # v7.0.1\n      - name: PHP\n        uses: shivammathur/setup-php@${SHA} # 2.40.0\n`;

        expect(actionPins(workflow)).toEqual([
            { action: 'actions/checkout', sha: SHA, version: 'v7.0.1' },
            { action: 'shivammathur/setup-php', sha: SHA, version: '2.40.0' },
        ]);
    });

    it.each([
        ['a version without v', 'owner/name', '2.40.0'],
        ['numbers of several digits', 'owner/name', 'v10.20.30'],
        ['an action in a subdirectory', 'github/codeql-action/upload-sarif', 'v4.1.2'],
        ['a name with a dot, a dash and an underscore', 'my-org/my_action.js', 'v0.0.1'],
    ])('accepts %s', (_case, action, version) => {
        expect(actionPins(step(`uses: ${action}@${SHA} # ${version}`))).toEqual([{ action, sha: SHA, version }]);
    });

    it.each([
        // The version: what Renovate cannot date, or would not read.
        ['no comment', `uses: a/b@${SHA}`],
        ['an empty comment', `uses: a/b@${SHA} # `],
        ['a major alone', `uses: a/b@${SHA} # v7`],
        ['a major and a minor', `uses: a/b@${SHA} # v7.2`],
        ['four numbers', `uses: a/b@${SHA} # v7.2.0.1`],
        ['a prerelease', `uses: a/b@${SHA} # 2.40.0-beta`],
        ['a branch', `uses: a/b@${SHA} # main`],
        ['a wildcard', `uses: a/b@${SHA} # v7.2.x`],
        ['another prefix', `uses: a/b@${SHA} # version7.2.0`],
        ['a capital V', `uses: a/b@${SHA} # V7.2.0`],
        ['words after the version', `uses: a/b@${SHA} # v7.2.0 do not touch`],
        ['words before the version', `uses: a/b@${SHA} # pinned v7.2.0`],
        ['a comment stuck to the SHA', `uses: a/b@${SHA}# v7.2.0`],
        ['a version stuck to the sign', `uses: a/b@${SHA} #v7.2.0`],
        // The commit: what a moved tag could change.
        ['a tag instead of a commit', 'uses: a/b@v7.2.0 # v7.2.0'],
        ['no reference at all', 'uses: a/b # v7.2.0'],
        ['a commit one character short', `uses: a/b@${SHA.slice(1)} # v7.2.0`],
        ['a commit one character long', `uses: a/b@${SHA}0 # v7.2.0`],
        ['a commit that is not hexadecimal', `uses: a/b@${SHA.replace('a', 'g')} # v7.2.0`],
        ['a commit in capitals', `uses: a/b@${SHA.toUpperCase()} # v7.2.0`],
        // The action, and what is not one.
        ['a name without an owner', `uses: checkout@${SHA} # v7.2.0`],
        ['a local action', 'uses: ./.github/actions/build'],
        ['a container image', 'uses: docker://alpine:3.23'],
        ['an expression', 'uses: ${{ matrix.action }}'],
        // Every other way YAML has of writing the same key.
        ['a quoted value', `uses: "a/b@${SHA}" # v7.2.0`],
        ['a quoted key', `"uses": a/b@${SHA} # v7.2.0`],
        ['a key in apostrophes', `'uses': a/b@${SHA} # v7.2.0`],
        ['a space before the colon', `uses : a/b@${SHA} # v7.2.0`],
        ['two spaces after the colon', `uses:  a/b@${SHA} # v7.2.0`],
        ['a value on the next line', `uses:\n          a/b@${SHA} # v7.2.0`],
        ['a flow mapping', `- {uses: a/b@${SHA}} # v7.2.0`],
        ['a flow mapping, further in', `- { name: x,uses: a/b@${SHA} } # v7.2.0`],
        ['something before the key', `- name: uses: a/b@${SHA} # v7.2.0`],
        ['a Windows line ending', `uses: a/b@${SHA} # v7.2.0\r`],
    ])('refuses %s', (_case, uses) => {
        expect(() => actionPins(step(uses))).toThrow('is not an action pinned by SHA with its full version');
    });

    it('names the line it refuses, and refuses the whole workflow for one of them', () => {
        const workflow = `${step(`uses: a/b@${SHA} # v1.0.0`)}${step('uses: c/d@v2')}`;

        expect(() => actionPins(workflow)).toThrow('"uses: c/d@v2"');
    });

    it.each([
        ['an empty file', ''],
        ['a step that runs a command', step('run: npm ci')],
        ['a step that is commented out', step('# uses: actions/checkout@v7')],
        ['a key that only ends like it', step('pauses: 3')],
        ['the word without a key', step('name: This job uses no action')],
    ])('finds no action in %s', (_case, workflow) => {
        expect(actionPins(workflow)).toEqual([]);
    });
});

describe('the repository', () => {
    // Everything under .github, not the workflows alone: an action of our own would use others too.
    const files = yamlUnder('.github');
    const pins = () => files.flatMap(([, text]) => actionPins(text));

    it.each(files)('%s pins every action by SHA, with its full version', (_, text) => {
        expect(() => actionPins(text)).not.toThrow();
    });

    it('uses actions, or the check above proves nothing', () => {
        expect(pins().map(({ action }) => action)).toContain('actions/checkout');
    });

    it('runs one version of each action, at one commit', () => {
        const written = new Set(pins().map(({ action, sha, version }) => `${action}@${sha} ${version}`));

        expect(written.size).toBe(new Set(pins().map(({ action }) => action)).size);
    });
});

describe('Renovate', () => {
    const config = renovateConfig();
    const PRESET = 'helpers:pinGitHubActionDigestsToSemver';

    it('follows the full versions of the actions, with the preset no ignore list takes back', () => {
        expect(config.extends).toContain(PRESET);
        expect(config.ignorePresets).not.toContain(PRESET);
        // The preset it extends, which keeps the SHA.
        expect(config.ignorePresets).not.toContain('helpers:pinGitHubActionDigests');
    });

    it('still treats an update without a date as too young', () => {
        // The easy way out of LUMN-84, and the wrong one: a tag moved to malicious code has no date.
        expect(config.minimumReleaseAgeBehaviour).toBe('timestamp-required');
    });

    it.each(['minimumReleaseAgeBehaviour', 'versioning', 'extractVersion', 'pinDigests'])(
        'has no rule that sets %s again, behind the two above',
        (option) => {
            expect(config.packageRules.filter((rule) => option in rule)).toEqual([]);
        },
    );
});
