# Dependency updates — Renovate — what it does, and why

Part of [Dependency updates](README.md).

## What it does

| What | Behaviour |
|---|---|
| npm minor + patch | one grouped PR per week |
| Composer minor + patch | one grouped PR per week |
| Any major of a library | held until approved from the **Dependency Dashboard** issue |
| GitHub Actions | one grouped PR for every update, **majors included**, no approval — see [GitHub Actions are routine](#github-actions-are-routine-majors-included) |
| **Node majors** | **once LTS**, on the dashboard as a signal, moved under a ticket — read from `.nvmrc`, see [Node: the next LTS, never a release before it](runtimes.md#node-the-next-lts-never-a-release-before-it) |
| **PostgreSQL majors in CI** | **disabled** — see [Runtime majors](runtimes.md#runtime-majors) |
| **PHP** | **every new minor or major**, on the dashboard as a signal, moved under a ticket — read from `.php-version`; the `"php"` constraint of `composer.json` is never updated — see [PHP: every new version announced, never a pull request](runtimes.md#php-every-new-version-announced-never-a-pull-request) |
| GitHub Actions | pinned to a SHA, with the full version in a comment — see [Actions name a full version](#actions-name-a-full-version) |
| CI Docker images | pinned to a digest, kept current |
| Lockfiles | refreshed weekly, under the release age too — see [The maintenance of the lock files](release-age.md#the-maintenance-of-the-lock-files) |
| Release age | 3 days, for every release of a package or of an action — see [Release age](release-age.md#release-age) |
| Vulnerability fixes | at Renovate's next run, bypassing schedule and release age — **only for an open Dependabot alert**, see [Installing — once](renovate-day-to-day.md#installing--once), and **an alert does not trigger that run**: see [An alert does not wake Renovate up](renovate-day-to-day.md#an-alert-does-not-wake-renovate-up) |
| Known vulnerabilities | listed on the dashboard, **direct dependencies only** — see [Installing — once](renovate-day-to-day.md#installing--once) |
| Abandoned packages | flagged on the dashboard (`abandonments:recommended`) |

**Schedule: all day Monday, Europe/Paris.** At most 3 open PRs, 2 created per hour.

**One dependency is out of Renovate's sight**: the `./frankenphp` binary, updated by a script of
this repository under the same release age — see [The FrankenPHP binary](frankenphp.md#the-frankenphp-binary).

## Why the configuration looks the way it does

### The schedule window is a whole day

The free app visits an *active* repository every 4 hours
and an *inactive* one once a day, at a time it chooses. A window narrower than a day — the 4–7am
first drafted in LUMN-21, or the 0–4am of the `:maintainLockFilesWeekly` preset — would usually be
missed, and no PR would ever be opened. Both schedules are set to the whole of Monday. Never narrow
them below 24 hours.

### Lock files are rebuilt by a full install

`skipInstalls: false` makes Renovate run a real `npm install` in its temporary clone instead of
`npm install --package-lock-only`. Only the lockfile is committed.

It works around [npm/cli#9800](https://github.com/npm/cli/issues/9800). npm 12 refuses by default
any dependency served from a URL (`allow-remote=none`), and wrongly takes a registry tarball for one
when the package declares `bundleDependencies` — but only in the modes that install nothing.
`@tailwindcss/oxide-wasm32-wasi`, an optional dependency of Tailwind 4, is such a package, so from
2026-10-03 every npm branch failed, without an error anywhere.

Two other ways out were rejected. Pinning Renovate to npm 11 with `constraints` ages if it is
forgotten, and has the bot write the lockfile with another npm than the developer machine.
`allow-remote=all` switches a protection off to get around a false positive.

The lockfile keeps the form a developer machine produces. Compared under npm 12.2.0, the two modes
differ by 7 entries out of 489: a full install does not record the six dependencies bundled inside
that wasm32-only package, which no real machine installs. **Remove the setting once #9800 is
fixed** — the first Renovate PR afterwards will add those six entries, and that is expected.

The workaround stops at Renovate: `npm install --package-lock-only` typed by hand still fails under
npm 12.

### `:pinDevDependencies` is ignored

The preset pins devDependencies to exact versions; this project
keeps every constraint on `^` because the committed lockfile and `npm ci` already fix what is
installed.

### Routine updates carry no JIRA key

`jira-sync.yml` finds none in a Renovate branch or title and
exits cleanly. Removing those tickets is the point: LUMN-2, 8, 16 and 20 were one task filed four
times. A major of a library keeps a human ticket, because it calls for a decision.

### GitHub Actions are routine, majors included

Every update of an action arrives in one grouped pull request, `renovate/github-actions`, without
approval and without a ticket — a major like a patch, and straight to the latest major rather than
one at a time.

An action runs nowhere but in CI, and the pull request that updates it runs the new version: a
breaking change is a red check before the merge. LUMN-68 read the five majors that were waiting —
`checkout` 6 and 7, `setup-node` 6 and 7, `cache` 6 — and none changed anything here. They were
internal rewrites, and there was no decision for a ticket to record.

**This holds only while every action is exercised by a pull request.** That is true today: every
job of `ci.yml` runs on pull requests, and so does `jira-sync.yml`, whose one action is a checkout. An action used by a
deployment workflow alone would be updated without ever being run before the merge.

The deployment workflow exists since LUMN-50, and the rule did not have to be narrowed:
`deploy.yml` uses **no action at all**, and `scripts/__tests__/deploy-workflow.test.js` fails the
day it does. That was decided for another reason first — no third-party code next to the SSH key,
see [The pipeline's access to the server](../deployment/pipeline.md#the-pipelines-access-to-the-server) — and
it keeps this rule true as a consequence. **Narrow the rule the day a deployment workflow needs an
action** (LUMN-51 to 54).

The rule matches `depType: action`, which leaves out the `postgres` service image: see
[Runtime majors](runtimes.md#runtime-majors). The Node version is no longer in the workflows at all — see
[Node: the next LTS, never a release before it](runtimes.md#node-the-next-lts-never-a-release-before-it).

### Actions name a full version

```yaml
uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
```

The SHA is what runs. The comment is what Renovate reads, and it names **three numbers, never a
floating tag** like `# v7` (LUMN-84). The preset `helpers:pinGitHubActionDigestsToSemver` makes
Renovate follow full versions; `scripts/pinned-actions.js` reads every `uses` line under `.github/`,
and its test fails on any other form.

With `# v7`, the day the tag moved Renovate proposed a *digest* update, which carries no date. Under
`timestamp-required` that is too young for ever: `renovate/stability-days` stayed pending on #61 and
#108, both merged by hand after reading the dates. A check that never answers is one nobody reads.
Measured on 2026-12-19 with Renovate 45.38.0, `--platform=local --dry-run=lookup`, for `setup-php`:

| Comment | Update proposed | Date |
|---|---|---|
| `# v2` | digest, to `c91f2a2` | none |
| `# 2.40.0` | minor, to `2.41.0` | 2026-12-17 04:04 UTC |

Accepting updates without a date (`timestamp-optional`) was rejected: a tag moved to malicious code
would then pass with no delay at all.

**The `v` follows the action**: `setup-php` tags its full versions without one, the others with.

**What this does not cover.** A full version tag **moved by force** still reaches us as a digest
update, and its date can be an old one: the release's, and a commit's, which its author chooses. The
delay is then no defence. The SHA is: nothing changes here until a pull request shows a new one under
the same version, and **that is a pull request to refuse**. Nor does the test compare the version
with the SHA, which would take the network: when you pin an action by hand, read the pair with
`git ls-remote --tags https://github.com/<owner>/<repository>`.

### No auto-merge

Every PR waits for a human merge. The repository's *Allow auto-merge* setting is
off, so even a misconfigured rule cannot merge anything. Enabling it is a separate decision, to take
after observing a few cycles. **The day it is enabled, the npm release age goes to 14 days in the
same change** — see [Release age](release-age.md#release-age).
