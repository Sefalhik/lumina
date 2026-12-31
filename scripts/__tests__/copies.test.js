// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { trackedFiles } from '../claude-rules.js';
import { inRepository, read } from './support/repository.js';
import { temporaryDirectory } from './support/temporary.js';

// Code written twice is refused (LUMN-248). The detector is not ours to test: that it is plugged in, with
// settings that see what this project writes twice, is — a threshold raised by one figure lets everything
// through, and stays green.
const jscpd = inRepository('node_modules/.bin/jscpd');
const { scripts } = JSON.parse(read('package.json'));

/**
 * How many copies the project still holds. It only goes down: a copy regrouped leaves the list, and
 * lowers this number. Raising it is a decision, and shows as one.
 */
const KNOWN_COPIES = 33;

function run(cwd, command) {
    const [, ...options] = command.split(' ');
    const { status, stdout, stderr } = spawnSync(jscpd, options, { cwd, encoding: 'utf8' });
    return { status, output: stdout + stderr };
}

/** A project of its own, under this one's settings, that knows of no copy. */
function project(files) {
    const root = temporaryDirectory('copies');
    const settings = JSON.parse(read('.jscpd.json'));
    settings.path.forEach((path) => mkdirSync(join(root, path), { recursive: true }));
    copyFileSync(inRepository('.jscpd.json'), join(root, '.jscpd.json'));
    writeFileSync(join(root, '.jscpd-baseline.json'), '{"version": 2, "fingerprints": {}}');
    // Never empty: --fail-on-empty would refuse for another reason than the one tested.
    const always = { 'app/Alone.php': php('Alone', ALONE) };
    Object.entries({ ...always, ...files }).forEach(([path, content]) => {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), content);
    });
    return root;
}

/** The two ends of every copy a run names. */
const placesNamedIn = (output) =>
    [...output.matchAll(/^ +(?:- )?([\w./]+) \[\d+:\d+ - /gm)].map(([, path]) => path).sort();

const php = (name, body) =>
    `<?php\n\ndeclare(strict_types=1);\n\nnamespace App\\Services;\n\nuse App\\Models\\User;\nuse Illuminate\\Http\\RedirectResponse;\n` +
    `use Illuminate\\Http\\Request;\nuse Illuminate\\Support\\Facades\\Log;\nuse Illuminate\\Support\\Str;\n\nfinal class ${name}\n{\n    ${body}\n}\n`;

const LOCKOUT = `private function wait(array $limits): ?int
    {
        $wait = null;
        foreach ($limits as $key => $most) {
            if ($this->limiter->tooManyAttempts($key, $most)) {
                $wait = max($wait ?? 0, $this->limiter->availableIn($key));
            }
        }

        return $wait;
    }`;

const RENAMED = LOCKOUT.replace('wait(', 'longest(').replaceAll('$wait', '$delay').replaceAll('$limits', '$counters');

const ALONE = `public function slug(string $title): string
    {
        return Str::of($title)->ascii()->lower()->replaceMatches('/[^a-z0-9]+/', '-')->trim('-')->limit(60, '')->value();
    }`;

// The same again, with a line of its own.
const REWORKED = RENAMED.replace('return $delay;', 'Log::info("Waited for");\n\n        return $delay;');

const SHELL = `journal() {
  { printf '%s %s\\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" >> "$JOURNAL"; } 2> /dev/null ||
    printf 'Warning: %s could not be written.\\n' "$JOURNAL" >&2
}
trap 'journal stopped; exit 130' INT
trap 'journal stopped; exit 143' TERM
`;

const VIEW = `<label for="code" class="label"><span class="label-text">{{ __('auth.code') }}</span></label>
<input type="text" id="code" name="code" class="input {{ $errors->has('code') ? 'border-error' : '' }}"
       inputmode="numeric" autocomplete="one-time-code" maxlength="6" required autofocus>
@error('code')
    <p class="mt-2 text-error text-xs font-mono">{{ $message }}</p>
@enderror
`;

describe('npm run lint:copies — what it refuses', () => {
    it.each([
        ['a PHP method', { 'app/Services/One.php': php('One', LOCKOUT), 'app/Http/Two.php': php('Two', LOCKOUT) }],
        ['the same method, renamed', { 'app/One.php': php('One', LOCKOUT), 'app/Two.php': php('Two', RENAMED) }],
        ['the same, reworked', { 'app/One.php': php('One', LOCKOUT), 'app/Two.php': php('Two', REWORKED) }],
        [
            'a few lines of a shell script',
            { 'scripts/one.sh': `set -e\n${SHELL}`, 'scripts/two.sh': `set -u\n${SHELL}` },
        ],
        [
            'a piece of a view',
            { 'resources/views/one.blade.php': VIEW, 'resources/views/two.blade.php': `<h1>Two</h1>\n${VIEW}` },
        ],
    ])('%s, naming both places', (_, files) => {
        const { status, output } = run(project(files), scripts['lint:copies']);

        expect(status, output).toBe(1);
        // One copy, and its two ends: a file that repeats itself would be red for another reason.
        expect(placesNamedIn(output)).toEqual(Object.keys(files).sort());
    });

    it('a new copy, and says nothing then of the ones it knows', () => {
        const root = project({ 'scripts/one.sh': SHELL, 'scripts/two.sh': SHELL });
        run(root, 'jscpd --baseline .jscpd-baseline.json --update-baseline');
        ['app/One.php', 'app/Two.php'].forEach((path) => writeFileSync(join(root, path), php('Copy', LOCKOUT)));

        const { status, output } = run(root, scripts['lint:copies']);

        expect(status, output).toBe(1);
        expect(placesNamedIn(output)).toEqual(['app/One.php', 'app/Two.php']);
    });

    it('a run that reads no code at all', () => {
        const root = project({});
        writeFileSync(join(root, 'app/Alone.php'), '<?php\n');

        expect(run(root, scripts['lint:copies']).status).toBe(1);
    });
});

describe('npm run lint:copies — what it lets through', () => {
    it.each([
        [
            'files that share their header, and nothing else',
            { 'app/One.php': php('One', LOCKOUT), 'app/Two.php': php('Two', 'public int $n = 1;') },
        ],
        ['tests, which repeat themselves on purpose', { 'scripts/one.sh': SHELL, 'scripts/__tests__/two.sh': SHELL }],
        [
            'migrations, which nobody edits once they have run',
            { 'app/One.php': php('One', LOCKOUT), 'database/migrations/two.php': php('Two', LOCKOUT) },
        ],
    ])('%s', (_, files) => {
        const { status, output } = run(project(files), scripts['lint:copies']);

        expect(status, output).toBe(0);
    });
});

describe('what the detector reads', () => {
    it('is every directory that holds code, but those left out on purpose', () => {
        const leftOut = {
            config: 'settings, most of them Laravel’s own',
            lang: 'texts',
            tests: 'they repeat themselves on purpose',
        };
        const holdingCode = new Set(
            trackedFiles(inRepository())
                .filter((path) => /^[^/]+\/.*\.(php|js|vue|scss|sh)$/.test(path))
                .map((path) => path.split('/')[0]),
        );

        expect([...holdingCode].sort()).toEqual(
            [...JSON.parse(read('.jscpd.json')).path, ...Object.keys(leftOut)].sort(),
        );
    });
});

describe('the list of the copies the project still holds', () => {
    const { fingerprints } = JSON.parse(read('.jscpd-baseline.json'));

    it('is exact: a new copy is not in it, and one that has gone is not in it any more', () => {
        const list = join(temporaryDirectory('copies-list'), 'baseline.json');
        copyFileSync(inRepository('.jscpd-baseline.json'), list);

        const { status, output } = run(inRepository(), `jscpd --baseline ${list} --update-baseline --no-tips`);

        expect(status, output).toBe(0);
        expect(
            JSON.parse(readFileSync(list, 'utf8')).fingerprints,
            'npx jscpd --baseline .jscpd-baseline.json --update-baseline, then lower KNOWN_COPIES',
        ).toEqual(fingerprints);
    });

    it('only gets shorter', () => {
        const total = Object.values(fingerprints).reduce((sum, count) => sum + count, 0);

        expect(total).toBe(KNOWN_COPIES);
    });
});

describe('the detector is started', () => {
    it.each([
        ['the audit', 'scripts/check.sh', /^step "Copies"\s+npm run --silent lint:copies$/gm],
        ['the CI', '.github/workflows/ci.yml', /^ {8}run: npm run lint:copies$/gm],
    ])('by %s, once', (_, file, step) => {
        expect(read(file).match(step)).toHaveLength(1);
    });
});
