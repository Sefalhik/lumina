# Quality tooling — Keeping the code at level: Rector

Part of [Quality tooling](README.md).

## What it does

`rector/rector` (LUMN-160) rewrites what a new version of PHP or Laravel replaces or deprecates —
typed class constants, `#[\Override]`, `new Foo()->bar()`, the attributes Laravel 13 gives to
commands and models — from rules published for each version.

The Laravel rules come with Rector since 2.9.5, which refuses to be installed beside
`driftingly/rector-laravel`, the package that held them. **Never require that package again**, nor
lower `rector/rector` under `^2.9.5`: the Laravel rules would be missing.

It is a **permanent check**, not a tool run once per upgrade: code that has fallen behind the level
it targets fails the audit and CI, the way a threshold of complexity does. A ratchet: the level
only goes up.

| Where | What it does |
|---|---|
| `npm run check:full` | `rector process --dry-run`: a file Rector would change fails the step |
| CI, `php` job | the same command, before Pint and PHPStan |
| `composer rector:check` | the same, by hand |
| `composer rector` | rewrites the files — then run Pint: Rector prints what it changes in its own way |

There is no hook: Rector reads the whole project to decide, and takes seconds where Pint takes
milliseconds on the staged files.

## The level is read, never written

`rector.php` names no version. `withPhpSets()` reads the `"php"` floor of `composer.json`, which
`scripts/__tests__/php-version.test.js` holds to `.php-version`; `withComposerBased(laravel: true)`
reads the installed Laravel. Moving PHP or Laravel moves Rector with it, and every change Rector then
makes is due to that move — which is why it was adopted at PHP 8.5, before the move to 8.6
(LUMN-161).

Only the level sets are on: PHP and Laravel. Rector's dead-code, code-quality or naming sets are not
— each would be a decision of its own.

## Rector, then Pint

Rector reprints the nodes it changes: it put a whole chain of `->assertSee…()` on one line, wrote
`fn(` without Pint's space, and attributes with their full class names. Pint puts the style back,
and the two must agree — run on the result, Rector finds nothing to change. That is why the audit
runs Rector before Pint, the order in which they fix the code.

What neither tool does: split again a chain Rector flattened (done by hand on adoption, 30 chains),
or keep a comment inside code Rector replaced — it dropped the reason above a loop in
`TextFormat::keeps()`, put back by hand. **Read every diff Rector makes.**

## Rules skipped, and why

None today. `AddMockConsoleOutputFalseToConsoleTestsRector` was, from 2026-12-12 to 2026-12-19: it made
`artisan()` return an int in tests that read its output, and failed 65 of them. The version bundled
with Rector 2.9.6 leaves such tests alone — run without the skip, it changes nothing here.

A rule is skipped in `rector.php` with its reason beside it, as a PHPStan suppression is: never to
make the check pass, only when the rule is wrong for this project.

## Adoption, 2026-12-12

First run at PHP 8.5 and Laravel 13: 65 files, 18 rules, mostly declarations — typed constants (31),
`#[\Override]` on properties, `readonly` classes, the command and model attributes of Laravel 13.
Three loops became `array_all` / `array_any` — in `SmokeReport`, `TextFormat` and the test helper
`AssertsLogs` — and two of them came out as double negations (`! (! … || …)`), simplified by hand.
Each was mutated: the two in `app/` were killed by existing tests; the helper's survived — nothing
proved it refuses a context that does not match — and `tests/Unit/Concerns/AssertsLogsTest.php` was
written for it. Two other survivors, in `TelescopeServiceProvider` (its `viewTelescope` gate and the
non-local branches of its filter), could not run in this project: the provider is registered in
`local` only, where Telescope authorizes without the gate and `$isLocal` keeps every entry. As
guards that cannot fire are, they were deleted, with the request details it hid outside `local`
for the same reason: the provider now overrides nothing, and the parent's gate, which admits
nobody, stands in their place — `TelescopeRegistrationTest` holds it, an admin included.
