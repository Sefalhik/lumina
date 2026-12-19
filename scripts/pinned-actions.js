// Pinned actions — reads every GitHub Action a workflow uses, its commit and its version.
// Imported by scripts/__tests__/pinned-actions.test.js, which holds every workflow to one form.
//
// An action is pinned twice (LUMN-84). By the SHA of a commit, so that a tag moved to other code
// changes nothing here; and by the full version of that commit, in a comment Renovate reads. With a
// floating tag there (`# v7`), Renovate proposes a new digest without a date, and the release age
// then holds it back for ever: see docs/dependencies/renovate.md, "Actions name a full version".
//
// The reader refuses what it cannot read rather than return less: a line it skipped would leave an
// action unchecked.

// A `uses` key, however YAML lets it be written: quoted, in a flow mapping, with a space before the
// colon. Only what stands in a whole-line comment is not one.
const MENTION = /(?:^|[\s{,])["']?uses["']?\s*:/;

// The version is the form helpers:pinGitHubActionDigestsToSemver accepts. The `v` is optional:
// shivammathur/setup-php tags its full versions without one.
const PINNED = /^\s*(?:- )?uses: ([\w.-]+(?:\/[\w.-]+)+)@([0-9a-f]{40}) # (v?\d+\.\d+\.\d+)$/;

/**
 * The actions a workflow uses, in order. Every line with a `uses` key must read
 * `uses: <owner>/<repository>@<SHA> # <full version>`, and nothing else. A local action or a
 * container image is refused too: the project has none, and neither would be pinned this way.
 *
 * @param {string} workflow
 * @returns {{ action: string, sha: string, version: string }[]}
 */
export function actionPins(workflow) {
    return workflow
        .split('\n')
        .filter((line) => !/^\s*#/.test(line) && MENTION.test(line))
        .map((line) => {
            const pinned = PINNED.exec(line);
            if (pinned === null) {
                throw new Error(
                    `"${line.trim()}" is not an action pinned by SHA with its full version ` +
                        '(uses: <owner>/<repository>@<SHA> # <major>.<minor>.<patch>)',
                );
            }
            const [, action, sha, version] = pinned;
            return { action, sha, version };
        });
}
