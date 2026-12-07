// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unsandboxedShells } from './support/launches.js';

// The detection proven on fixed input first, then applied to every file of scripts/__tests__: a
// shell started outside runSandboxed loads the developer's ~/.bashrc, and moving one call site back
// to spawnSync broke no test before this one (LUMN-154).
const found = (source) => unsandboxedShells(source).map(({ line }) => line);

describe('unsandboxedShells — what it refuses', () => {
    it.each([
        ['the bash of the test process', "spawnSync(BASH, ['-c', ':']);"],
        ['the bash of a sandbox', "spawnSync(join(box.bin, 'bash'), [script]);"],
        ['sh, by execFileSync', "execFileSync('sh', ['-c', 'true']);"],
        ['sh, by its path, by execFile', "execFile('/bin/sh', ['-c', 'true'], done);"],
        ['a shell script started directly', "spawnSync('./scripts/deploy.sh', []);"],
        ['execSync, which always goes through a shell', "execSync('git status');"],
        ['exec, which always goes through a shell', "exec('git status', done);"],
        ['a background bash with a socket on stdin', "spawn(BASH, ['-c', ':']);"],
        ['a background bash with a pipe on stdin', "spawn(BASH, ['-c', ':'], { stdio: 'pipe' });"],
        ['a background bash whose stdin alone is a pipe', "spawn(BASH, [], { stdio: ['pipe', 'ignore'] });"],
        ['a call whose arguments hold a parenthesis in a string', "spawnSync(BASH, ['-c', 'echo \")\"']);"],
    ])('%s', (_, source) => {
        expect(found(source)).toEqual([1]);
    });

    it('names the line the call starts on, and the text of that line', () => {
        const source =
            "it('runs', () => {\n\n    const result = spawnSync(\n        BASH,\n        ['-c', ':'],\n    );\n});";

        expect(unsandboxedShells(source)).toEqual([{ line: 3, call: 'const result = spawnSync(' }]);
    });

    it('reads each call to its own end, not to the next call', () => {
        // The stdio of the second call is not the first one's.
        expect(found("spawn(BASH, []);\nspawn(BASH, [], { stdio: 'ignore' });")).toEqual([1]);
    });

    it('finds every call, not only the first', () => {
        expect(found("spawnSync(BASH, []);\nrunSandboxed(BASH, []);\nexecSync('ls');")).toEqual([1, 3]);
    });

    it('takes no exception that is not announced on the line just above, with a reason', () => {
        expect(found('// unsandboxed: a reason\n\nspawnSync(BASH, []);')).toEqual([3]);
        expect(found('// unsandboxed:\nspawnSync(BASH, []);')).toEqual([2]);
        expect(found('// sandboxed: a reason\nspawnSync(BASH, []);')).toEqual([2]);
    });

    it('reads a call that is never closed to the end of the source', () => {
        expect(found("spawn(BASH, ['-c', ':'], { stdio: 'pipe'")).toEqual([1]);
    });
});

describe('unsandboxedShells — what it lets through', () => {
    it.each([
        ['a shell started through runSandboxed', "runSandboxed(BASH, ['-c', ':']);"],
        ['a tool that is not a shell', "spawnSync('git', ['status']);"],
        ['a stand-in whose name only starts with sh', "spawnSync(join(box.bin, 'shasum'), args);"],
        ['node', 'spawnSync(process.execPath, [script]);'],
        ['a tool given the name of a shell as an argument', "spawnSync(join(box.bin, 'git'), ['-c', 'bash']);"],
        ['a background bash with stdin ignored', "spawn(BASH, ['-c', ':'], { stdio: 'ignore' });"],
        ['a background bash with stdin alone ignored', "spawn(BASH, [], { stdio: ['ignore', 'pipe', 'pipe'] });"],
        [
            'a background bash with stdin ignored, after a parenthesis in a string',
            "spawn(BASH, ['-c', 'echo \")\"'], { stdio: 'ignore' });",
        ],
        [
            'a background bash with stdin ignored, after an escaped quote and a parenthesis',
            "spawn(BASH, ['-c', 'echo \\')'], { stdio: 'ignore' });",
        ],
        ['the exec method of a regular expression', 'pattern.exec(text);'],
        ['an exception announced just above, with its reason', '// unsandboxed: the proof\nspawnSync(BASH, []);'],
    ])('%s', (_, source) => {
        expect(found(source)).toEqual([]);
    });
});

describe('unsandboxedShells — applied to scripts/__tests__', () => {
    const root = fileURLToPath(new URL('.', import.meta.url));
    // This file is left out: its fixed input is made of the very calls the detection refuses.
    // fixtures/ holds data, not code.
    const files = (directory) =>
        readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
            const path = join(directory, entry.name);
            if (entry.isDirectory()) {
                return entry.name === 'fixtures' ? [] : files(path);
            }
            return entry.name.endsWith('.js') && path !== fileURLToPath(import.meta.url) ? [path] : [];
        });

    it('finds the test files and their support', () => {
        const names = files(root).map((path) => relative(root, path));

        expect(names).toContain('release.test.js');
        expect(names).toContain(join('support', 'site.js'));
        expect(names).not.toContain('launches-support.test.js');
    });

    it('finds no shell started outside runSandboxed', () => {
        const offences = files(root).flatMap((path) =>
            unsandboxedShells(readFileSync(path, 'utf8')).map(
                ({ line, call }) => `${relative(root, path)}:${line}  ${call}`,
            ),
        );

        expect(offences).toEqual([]);
    });
});
