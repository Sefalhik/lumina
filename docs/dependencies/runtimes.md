# Dependency updates — Runtime versions: Node, PHP, PostgreSQL

Part of [Dependency updates](README.md). A runtime is not a library: moving it changes what every
environment executes, so Renovate announces it and a ticket moves it.

## Runtime majors

Renovate can only change the version written in the repository. Accepting "postgres 19" would
move CI alone while production stays on the version its host offers — CI would then test a runtime
production does not run. A runtime major is a coordinated change across every environment, with its
own ticket (LUMN-55 for PostgreSQL 18). Patches and image digests still flow.

PostgreSQL majors stay disabled: the version this project runs is the one production runs, and
production takes the latest major its host offers — a rule Renovate cannot express. See
[The PostgreSQL version](../deployment/postgresql-version.md).

The `"php"` constraint of `composer.json` is disabled for the same reason: PHP is announced from
`.php-version` instead — see [PHP: every new version announced, never a pull request](#php-every-new-version-announced-never-a-pull-request).

## Node: the next LTS, never a release before it

Node is the exception, since LUMN-97: its majors are **proposed once they reach LTS**, and held on
the dashboard like any other major.

**The version is written once, in `.nvmrc`** — a bare major, so that its patches flow. Every
`actions/setup-node` step reads it with `node-version-file`, and Renovate tracks it with its `nvm`
manager. `scripts/__tests__/node-version.test.js` fails when a workflow writes a version of its own,
or when the alwaysdata row of `docs/deployment/server.md` names a number instead of pointing to the
file. Two places cannot read it and follow it by hand: alwaysdata's panel, and the developer
machine, where Node comes from the distribution's packages — Fedora's `nodejsNN-bin` — not from
nvm. `engines` in `package.json` names the same major, as a floor: npm warns on an older Node.

**Why only LTS lines are proposed.** Renovate's `node` versioning treats a major as unstable until
its line reaches LTS, and `ignoreUnstable` — on by default — keeps unstable releases out. Measured
on 2026-11-07 with `.nvmrc` set to `24`: `nodejs/node` listed v25.0.0, v26.0.0 and
v27.0.0-alpha.0.0.0; the dry run proposed `major:26` alone, on `renovate/node-26.x`. Set to `26`,
it proposed nothing. Node 25 never reached LTS; 27 is the first major of the yearly schedule, and
will be proposed when it does.

**A signal, never the change.** Node is a runtime, and a runtime major is never a Renovate PR (the
[dependencies rule](../rules/dependencies.md)): Renovate's pull request would change `.nvmrc`
alone, moving CI ahead of alwaysdata, where `npm ci` and `npm run build` run on every deployment
with the version the panel selects. The proposal on the dashboard is what says a new LTS exists; it
is never approved. The move is a ticket, in this order: the panel first, then a deployment run by
hand on `main` to check the build there; the developer machine; then one pull request for
`.nvmrc`, `engines` and this document. Once `.nvmrc` names the new major, Renovate drops its
proposal. Node 26 came this way, under LUMN-162 (December 2026), as soon as the panel offered it.

## PHP: every new version announced, never a pull request

Since LUMN-166, PHP is built like Node. Until then Renovate said nothing about it: the `"php"`
constraint of `composer.json` is disabled, `^8.5` would have admitted 8.6 anyway, and Renovate does
not read `setup-php`'s `php-version`. PHP 8.6 came out, alwaysdata offered it, and nothing in the
project said so — Laurent saw it in the panel.

**The version is written once, in `.php-version`** — major and minor, `8.5`, so that patches flow.
Every `shivammathur/setup-php` step reads it with `php-version-file`. `composer.json` repeats it as a
floor, `^` followed by the file. `scripts/__tests__/php-version.test.js` fails when a workflow writes
a version of its own, when the floor drifts from the file, or when the README, `CLAUDE.md` or the
PHP rows of `docs/deployment/server.md` name a version instead of pointing to the file. Three places
cannot read it and follow it by hand: alwaysdata's panel, the developer machine's PHP, and the PHP
that FrankenPHP embeds.

**Every new minor or major is announced, not majors alone.** In semver, 8.5 → 8.6 is a minor: a
rule copied from Node's would stay silent until PHP 9. Patches are not proposed — the file does not
carry them. No built-in manager reads `.php-version`, so a regex manager in `renovate.json5` does;
its versions are the tags of `php/php-src`, kept only when they read `php-X.Y.Z`, which leaves out
alphas, betas and release candidates. Measured by a dry run on 2026-12-12 with `.php-version` at
`8.5`: one update, `minor` 8.6.0, on `renovate/php-8.x`, dated 2026-11-21; no patch, no
pre-release.

**A signal, never the change** — as for Node, and for the same reason. The proposal is held for
approval on the dashboard and never approved: the move is a ticket that sets the panel, the
developer machine and FrankenPHP's binary, then changes `.php-version` and the floor of
`composer.json` in one pull request. Once the file names the new version, the proposal goes.
