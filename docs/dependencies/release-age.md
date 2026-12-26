# Dependency updates — The release age

Part of [Dependency updates](README.md).

## Release age

**A release of an npm package, of a Composer package or of a GitHub Action waits 3 days**, and the
number is written four times, because no tool reads another's:

| Where | Setting | What it governs |
|---|---|---|
| `renovate.json5` | `minimumReleaseAge: '3 days'`, on the `npm`, `github-tags` and `packagist` datasources | what Renovate proposes |
| `renovate.json5`, `lockFileMaintenance` | the same `minimumReleaseAge`, again | the npm versions a maintenance picks — [The maintenance of the lock files](#the-maintenance-of-the-lock-files) |
| `.npmrc` | `min-release-age=3` | what an `npm install` or an `npx` typed by hand resolves |
| `composer.json`, `config.policy.cooldown` | `"period": "3 days"` | what `composer update` and `composer require` resolve, whoever runs them: you or Renovate |

`scripts/update-frankenphp.sh` applies the same delay to the FrankenPHP binary and is not a fifth
copy: it reads the number from `.npmrc` — see [The FrankenPHP binary](frankenphp.md#the-frankenphp-binary).

A malicious version is usually pulled from the registry within hours, so waiting means never
installing it; three days also cover the 72 hours during which npm lets an author unpublish.
`minimumReleaseAgeBehaviour: timestamp-required` treats a release with no publication date as too
young. npm's security fixes are exempt: see [Renovate does not read `.npmrc`](#renovate-does-not-read-npmrc).

**Why 3 and not 14.** This document said 14 days from LUMN-21 until LUMN-64, and credited
`config:best-practices` with it. The preset sets 3: it was read in a job log on 2026-10-03, which is
the only place the applied value can be read. Fourteen days is what Renovate recommends *when
updates are automerged*, to make up for the reviewer who is not there — and nothing is automerged
here. Three days is also Dependabot's default; pnpm and Yarn ship one. The value is restated in
`renovate.json5` so that it no longer depends on what a preset decides.

**Four copies, one test.** Renovate's documentation recommends setting the delay in both places and
states that it cannot derive one from the other. `tests/Feature/Documentation/ReleaseAgeParityTest.php`
therefore fails when one of them, or the table above, stops agreeing with `.npmrc`. Change the number
everywhere, or the suite says which one was forgotten.

**Actions wait too, since LUMN-68.** A compromised release of an action runs with access to the
repository and its secrets, and CI cannot tell a compromised action from a healthy one — only
waiting can. Two different attacks, two different guards: a **newly published** malicious release
is what the delay is for; an **existing tag moved** to malicious code, as happened to
`tj-actions/changed-files` in March 2025, is what pinning by SHA is for. For a tag, Renovate keeps
the later of two dates: the commit's — or the tag's own, when it is annotated — and the one its
GitHub release was published (`lib/modules/datasource/github-tags/index.ts`, read at 45.38.0 on
2026-12-19). This document said the commit's alone until then.

**Composer waits too, since LUMN-163.** It had none: Packagist was believed to give no publication
date. It gives two, and Renovate reads them — `published-time`, then `time`
(`lib/modules/datasource/packagist/schema.ts`, read on 2026-12-07). On LUMN-163 a single
`composer update` brought Guzzle 8.6.4, published that very day.

Sources: [Renovate — minimum release age](https://docs.renovatebot.com/key-concepts/minimum-release-age/),
[Renovate — upgrade best practices](https://docs.renovatebot.com/upgrade-best-practices/) for the
14 days tied to automerge, and
[GitHub — the case for a cooldown](https://github.blog/security/supply-chain-security/the-case-for-a-cooldown-why-dependabot-now-waits-before-issuing-version-updates/).

## The maintenance of the lock files

Once a week Renovate rebuilds both lock files from nothing, which moves every package at once, the
transitive ones included. **It ignored the release age until LUMN-165, and this documentation said the
opposite.** Measured on 2026-12-19, when #132 was merged: 51 of the 85 versions it added were less than
3 days old, `vue` among them, published the day before and served by preprod within minutes.

The rules of `renovate.json5` give their delay by datasource, and a maintenance has none: it is not the
update of a package. So it has its own, which each package manager applies in its own way:

| | What holds a young version back | Measured on 2026-12-19, from the same `package.json` and `composer.json` |
|---|---|---|
| npm | `minimumReleaseAge` in `lockFileMaintenance`, which Renovate hands over as `--before` | 30 versions under 3 days without it, none with it |
| Composer | the cooldown of `composer.json`, which Composer applies since 2.11 whoever runs it | 10 without it; with it, refused |

**`minimumReleaseAgeBehaviour: 'timestamp-optional'` goes with it, in that block alone.** A maintenance
has no publication date. Under `timestamp-required` its pull request would be too young for ever, the
way actions were — [Actions name a full version](renovate.md#actions-name-a-full-version). Everywhere
else a missing date still means too young, and `ReleaseAgeParityTest` holds both halves of that.

**What gets past it.** When no version of a package is old enough for its constraint, npm answers
`ETARGET`, and Renovate starts again *without* the delay. Composer does not: it fails, and so does the
branch, with a warning on the dashboard. That happens when the only version without a known flaw is a
young one — on 2026-12-19 it was Guzzle's case. It ends by itself once the fix is 3 days old.

### Measuring it

```bash
git fetch origin pull/<number>/head
node scripts/lock-ages.js origin/main FETCH_HEAD                              # old enough to merge now?
node scripts/lock-ages.js origin/main FETCH_HEAD --at=2026-12-21T08:00:00Z    # and the day it was built?
```

`scripts/lock-ages.js` dates every version a branch adds to the lock files, and exits 0 when all are old
enough, 1 when one is not, 2 when one cannot be dated. `--at` is what tells whether the delay was
*applied*: measured days later, any version has had time to grow old.

## A Composer security fix does not wait

Composer's cooldown makes no exception for a security fix, where npm's delay lets Renovate's through.
**A fix published less than 3 days ago is refused**, and Renovate's pull request fails — decided on
2026-12-19 with that cost known (LUMN-165). What watches Composer's flaws is the daily audit, which
turns red and sends a mail, as it did for Laravel on 2026-12-10, a fix then made by hand. Read the
advisory, then:

```bash
composer update <vendor>/<package> --with-dependencies --no-cooldown
```

`--no-cooldown` holds for that one command, and lifts nothing else. Never lower the period in
`composer.json` for it. `composer install` is not concerned: it installs what the lock file says, on the
server as in CI.

**Until that fix is 3 days old, Renovate's *composer (minor and patch)* fails when the package comes with
Laravel**: it recomputes the dependencies too, finds the fix too young and every other version flawed, and
the dashboard says *artifact update failed*. Seen on 2026-12-26, with Carbon. Wait, or update by hand,
naming every package but that one, which then stays where it is — no delay is lifted:

```bash
composer update <package> <package> --minimal-changes
```

## What the delay does to an install typed by hand

Measured on 2026-10-03 with npm 12.0.2 and 12.2.0:

| Command | Result |
|---|---|
| `npm ci`, or `npm install` on an up-to-date lockfile | unaffected — locked versions are not re-checked, even with a delay of ten years |
| a range, `npm install eslint@^10` | installs the newest version older than three days |
| an exact version younger than three days, for a package nothing else depends on | refused, `ETARGET` |
| the same for a package others peer-depend on (`eslint@10.12.0` that day) | **npm never answers** — interrupt it |
| `npx <package>@latest` | runs the newest version older than three days |

CI only runs `npm ci`, so it does not see the delay, and a security PR carrying a one-day-old fix
installs there as usual. To install a release that is too young once it has been read, pass
`--min-release-age=0` to that one command.

## Renovate does not read `.npmrc`

`renovate.json5` sets an `npmrc` option, and any string there **replaces** the repository file for
Renovate's own npm runs (`npmrcMerge` is `false` by default).

Without it, npm would apply `min-release-age` while Renovate rebuilds the lockfile — including for a
security fix, which Renovate deliberately exempts from the release age. A fix published the day
before would be refused by npm, or send it spinning, and the job would end like the one described in
[A ticked box, a green job, no PR](renovate-day-to-day.md#a-ticked-box-a-green-job-no-pr). That path was deduced from
Renovate's source and from npm's measured behaviour; it cannot be exercised before a real alert.

Nothing is lost for routine updates: Renovate passes `--before=<now − 3 days>` to npm itself, which
protects transitive dependencies exactly as `min-release-age` would. The job log shows it — `Repo
.npmrc file is ignored due to config.npmrc`, then `Setting npm --before based on
minimumReleaseAge`.

**A setting added to `.npmrc` later — a private registry, for instance — has to be repeated in
that option**, or Renovate will not see it.
