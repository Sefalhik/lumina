// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { inRepository, read } from './support/repository.js';
import { JOURNAL, callsIn, fillPath, runSandboxed } from './support/sandbox.js';
import { temporaryDirectory } from './support/temporary.js';

const SHA = '0123456789abcdef0123456789abcdef01234567';
const ADDRESS = 'https://example.org';
const PHP = `${JOURNAL}\nprintf '%s\\n' "$STUB_REPORT"\nexit "$STUB_EXIT"\n`;
const REPORT = 'Smoke test\n  ✔ The site answers';
const red = (...names) => names.map((name) => `  ✗ ${name} — /fr — 401.\n      → Look at it.`).join('\n');

/** Runs the script with `php` replaced. */
function probe(args = ['preprod', ADDRESS, SHA], { exit = 0, report = REPORT, env = {} } = {}) {
    const root = temporaryDirectory('probe-site');
    const [bin, tmp] = ['bin', 'tmp'].map((name) => join(root, name));
    mkdirSync(tmp);
    fillPath(bin, { real: ['bash', 'cat', 'mktemp', 'rm', 'tee'], standins: { php: PHP } });
    const summary = join(root, 'summary.md');
    const result = runSandboxed(join(bin, 'bash'), [inRepository('scripts/probe-site.sh'), ...args], {
        cwd: root,
        encoding: 'utf8',
        env: {
            PATH: bin,
            TMPDIR: tmp,
            GITHUB_STEP_SUMMARY: summary,
            STUB_LOG: join(root, 'calls.log'),
            STUB_EXIT: String(exit),
            STUB_REPORT: report,
            ...env,
        },
    });
    return {
        ...result,
        summary: existsSync(summary) ? readFileSync(summary, 'utf8') : null,
        calls: callsIn(join(root, 'calls.log')),
        leftovers: readdirSync(tmp),
    };
}

describe('probe-site.sh', () => {
    it('looks at the site it is given, and expects the commit it is given', () => {
        expect(probe().calls).toEqual([
            ['php', 'artisan', 'deploy:smoke', `--url=${ADDRESS}`, `--expect-release=${SHA}`],
        ]);
    });

    it.each([0, 1, 2])(
        'ends with the verdict of the probes, and leaves their report on the page of the run: %i',
        (exit) => {
            const result = probe(['production', ADDRESS, SHA], { exit });

            expect(result.status).toBe(exit);
            expect(result.stdout.startsWith(`${REPORT}\n`)).toBe(true);
            expect(result.summary).toBe(['### Probes — production', '', '```text', REPORT, '```', ''].join('\n'));
            expect(result.leftovers).toEqual([]);
        },
    );

    it('says nothing more when they are green, a warning included', () => {
        expect(probe(undefined, { report: '  ⚠ The homepage answers quickly — 2000 ms' }).stdout).not.toContain(
            '::error',
        );
    });

    it.each([
        ['one', red('Pages answer'), '1 red: Pages answer.'],
        [
            'three',
            red('Pages answer', 'Assets load', 'The admin area requires a login'),
            '3 red: Pages answer; Assets load; The admin area requires a login.',
        ],
        ['more', red('A', 'B', 'C', 'D', 'E'), '5 red: A; B; C; and 2 more.'],
    ])('names the red ones where the run is read first: %s', (_, report, message) => {
        const { stdout } = probe(['production', ADDRESS, SHA], { exit: 1, report: `${REPORT}\n${report}` });

        expect(stdout.match(/^::error.*$/gm)).toEqual([
            `::error title=Probes — production::${message} What to do is in the report, on the page of this run.`,
        ]);
    });

    it('says so when they gave no verdict: an application that does not start, say', () => {
        const { stdout, status } = probe(undefined, { exit: 255, report: 'PHP Fatal error' });

        expect(status).toBe(255);
        expect(stdout).toContain('::error title=Probes — preprod::The probes gave no verdict (exit status 255)');
    });

    it('reads the marks the report is written with', () => {
        const report = read('app/Services/Smoke/Report/SmokeReport.php');

        expect(report).toContain("$check->blocks() => '✗',");
        expect(report).toContain(' — ');
    });

    it('works without a page to write on', () => {
        expect(probe(undefined, { env: { GITHUB_STEP_SUMMARY: '' } }).status).toBe(0);
    });

    // An environment that is not configured gives empty strings. And without a commit, deploy:smoke skips the
    // probe of the release and passes: any version would do.
    it.each([
        ['nothing', []],
        ['no name', ['', ADDRESS, SHA]],
        ['no address', ['preprod', '', SHA]],
        ['an address that is not https', ['preprod', 'http://example.org', SHA]],
        ['an address without a host', ['preprod', 'https:///fr', SHA]],
        ['no commit', ['preprod', ADDRESS, '']],
        ['no commit at all', ['preprod', ADDRESS]],
        ['a short SHA', ['preprod', ADDRESS, SHA.slice(0, 12)]],
        ['a version in place of its commit', ['preprod', ADDRESS, '2026.12.1']],
        ['a SHA and something else', ['preprod', ADDRESS, `${SHA} `]],
    ])('probes nothing, and fails, when given %s', (_, args) => {
        const result = probe(args);

        expect(result.status).toBe(1);
        expect(result.stdout).toContain('::error title=Probes::');
        expect(result.calls).toEqual([]);
        expect(result.summary).toBeNull();
    });
});
