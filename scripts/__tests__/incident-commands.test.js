// @vitest-environment node
import { appendFileSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { inRepository, read } from './support/repository.js';
import { BASH, runSandboxed } from './support/sandbox.js';
import { GIT_ENV, addRelease, git, layOut, paths, serve } from './support/site.js';
import { temporaryDirectory } from './support/temporary.js';

/**
 * The shell commands of docs/security-incident.md that would fail in silence (LUMN-169), run as they are written there,
 * in a site laid out as the server's. The worst answer of an audit is not an error: it is nothing to report, when nothing
 * was compared.
 */

/** The one block of the document that holds a text. */
function block(text) {
    const blocks = [...read('docs/security-incident.md').matchAll(/^ *```bash\n(.*?)^ *```$/gms)]
        .map(([, commands]) => commands)
        .filter((commands) => commands.includes(text));
    if (blocks.length !== 1) throw new Error(`${blocks.length} blocks of the document hold "${text}".`);
    return blocks[0];
}

const COMPARE = block('Compared to the end.');
const DELETE_COPIES = block('releases/*/bootstrap/cache');
const THE_END = 'Compared to the end.';

let site;
const run = (commands) => {
    const { status, stdout, stderr } = runSandboxed(BASH, ['-c', commands], {
        cwd: site,
        env: GIT_ENV,
        encoding: 'utf8',
    });
    return { status, stderr, said: stdout.split('\n').filter(Boolean) };
};
const inCurrent = (path) => join(paths(site).current, path);

describe('the code served, against its commit', () => {
    let sha;
    /** What the comparison says, after the commit it names first. */
    const differences = () => {
        const { said } = run(COMPARE);
        expect(said[0]).toBe(sha);
        return said.slice(1);
    };

    beforeEach(() => {
        site = join(temporaryDirectory('incident'), 'site');
        const origin = join(site, '..', 'origin');
        const files = {
            '.gitignore': '.env\n/RELEASE\n/vendor\n',
            '.github/workflows/ci.yml': 'on: push\n',
            'public/index.php': '<?php\n',
            'app/A.php': '<?php // a\n',
            'storage/logs/.gitignore': '*\n',
        };
        Object.entries(files).forEach(([path, content]) => {
            mkdirSync(join(origin, path, '..'), { recursive: true });
            writeFileSync(join(origin, path), content);
        });
        git(origin, 'init', '--quiet', '--initial-branch=main');
        git(origin, 'add', '--all');
        git(origin, 'commit', '--quiet', '--message=one');
        sha = git(origin, 'rev-parse', 'HEAD');

        layOut(site);
        git(site, 'clone', '--quiet', '--bare', origin, 'repo');
        // As release.sh and deploy.sh leave one: no .github, the shared files as links, what the build adds.
        const release = addRelease(site, 'r1', { sha, files: { ...files, 'vendor/autoload.php': '<?php\n' } });
        rmSync(join(release, '.github'), { recursive: true });
        rmSync(join(release, 'storage'), { recursive: true });
        symlinkSync(join(paths(site).shared, 'storage'), join(release, 'storage'));
        symlinkSync(join(paths(site).shared, '.env'), join(release, '.env'));
        serve(site, 'r1');
    });

    it('says nothing of a release that is its commit, but that it went to the end', () => {
        expect(differences()).toEqual([THE_END]);
    });

    it('names a file changed, one gone and one added', () => {
        appendFileSync(inCurrent('public/index.php'), 'eval($_GET["x"]);\n');
        rmSync(inCurrent('app/A.php'));
        writeFileSync(inCurrent('public/shell.php'), '<?php\n');

        expect(differences()).toEqual(['D\tapp/A.php', 'M\tpublic/index.php', 'A\tpublic/shell.php', THE_END]);
    });

    it('names a .gitignore changed to hide what was added', () => {
        appendFileSync(inCurrent('.gitignore'), 'shell.php\n');
        writeFileSync(inCurrent('public/shell.php'), '<?php\n');

        expect(differences()).toEqual(['M\t.gitignore', THE_END]);
    });

    it('names a file whose name holds a space or an accent', () => {
        writeFileSync(inCurrent('public/a é.php'), '<?php\n');

        const [added, end] = differences();
        expect(added).toMatch(/^A\t.*public\/a .*\.php/);
        expect(end).toBe(THE_END);
    });

    it.each([
        ['has no RELEASE', () => rmSync(inCurrent('RELEASE'))],
        ['has an empty one', () => writeFileSync(inCurrent('RELEASE'), '')],
        [
            'names a commit the repository does not hold',
            () => writeFileSync(inCurrent('RELEASE'), `${'1'.repeat(40)}\n`),
        ],
        ['names something that is no commit', () => writeFileSync(inCurrent('RELEASE'), 'main; ls\n')],
        ['is a link that leads nowhere', () => rmSync(join(paths(site).releases, 'r1'), { recursive: true })],
        ['has lost its repository', () => rmSync(paths(site).repo, { recursive: true })],
    ])('never says it went to the end when the release %s', (_, spoil) => {
        spoil();

        const { said, stderr } = run(COMPARE);

        expect(said).not.toContain(THE_END);
        expect(stderr).not.toBe('');
    });

    it('leaves no index behind in the repository of the deployments', () => {
        expect(differences()).toEqual([THE_END]);

        expect(existsSync(join(paths(site).repo, 'index'))).toBe(false);
    });

    it('says nothing either of this very repository, released', () => {
        // What a release leaves out is decided in .gitattributes: another path there, and the audit would cry wolf.
        rmSync(paths(site).repo, { recursive: true });
        git(site, 'clone', '--quiet', '--bare', '--depth=1', `file://${inRepository()}`, 'repo');
        sha = git(paths(site).repo, 'rev-parse', 'HEAD');
        const release = addRelease(site, 'r2', { sha });
        expect(run(`git -C repo archive HEAD | tar -x -C releases/r2`).status).toBe(0);
        rmSync(join(release, 'storage'), { recursive: true });
        symlinkSync(join(paths(site).shared, 'storage'), join(release, 'storage'));
        serve(site, 'r2');

        expect(existsSync(inCurrent('artisan'))).toBe(true);
        expect(differences()).toEqual([THE_END]);
    });
});

describe('the copies in clear of the other releases', () => {
    const cached = (name) => join(paths(site).releases, name, 'bootstrap/cache/config.php');

    beforeEach(() => {
        site = join(temporaryDirectory('incident'), 'site');
        layOut(site);
        ['r1', 'r2', 'r3'].forEach((name) =>
            addRelease(site, name, {
                sha: '1'.repeat(40),
                files: { 'bootstrap/cache/config.php': '<?php // secrets', 'bootstrap/cache/packages.php': '<?php' },
            }),
        );
        serve(site, 'r2');
    });

    it('are deleted and named, that of the release in service kept', () => {
        const { said } = run(DELETE_COPIES);

        expect(said.sort()).toEqual([
            'releases/r1/bootstrap/cache/config.php',
            'releases/r3/bootstrap/cache/config.php',
        ]);
        expect(['r1', 'r2', 'r3'].map((name) => existsSync(cached(name)))).toEqual([false, true, false]);
        expect(existsSync(join(cached('r1'), '../packages.php'))).toBe(true);
    });

    it('are deleted past a release that has none', () => {
        rmSync(join(paths(site).releases, 'r1/bootstrap'), { recursive: true });

        expect(run(DELETE_COPIES).said).toEqual(['releases/r3/bootstrap/cache/config.php']);
    });

    it.each([
        ['has no copy of its own yet', () => rmSync(cached('r2'))],
        ['is not known', () => rmSync(paths(site).current)],
    ])('are all kept, with an error, when the release in service %s', (_, spoil) => {
        spoil();

        const { status, said, stderr } = run(DELETE_COPIES);

        expect(status).not.toBe(0);
        expect(stderr).not.toBe('');
        expect(said).toEqual([]);
        expect(existsSync(cached('r1')) && existsSync(cached('r3'))).toBe(true);
    });
});
