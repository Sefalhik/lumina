# Deployment — Production

Part of [Deployment](README.md).

## The production site

In service since 2026-12-25, on a provisional address behind a password, so that the surprises of the server came early. It is
[set up](server.md#setting-up-a-site) as preprod is, beside it, and shares nothing with it but the account:

| | Preprod | Production |
|---|---|---|
| Directory | `~/lumina/preprod` | `~/lumina/prod` |
| Root of the site | `lumina/preprod/current/public` | `lumina/prod/current/public` |
| Database, and its user | `cardascia-it_preprod` | `cardascia-it_prod`: one cannot read the other |
| `APP_KEY` | its own | its own, **never copied**: it signs the sessions and encrypts the second factor |
| `APP_URL`, `SESSION_DOMAIN` | `preprod.cardascia-it.org` | `prod.cardascia-it.org`, then the domain: [the switch](domain.md#the-switch) |
| What is deployed | the head of `main`, by a workflow | [a version](versions.md), by hand |
| The key of the pipeline | held to its gate | **not there**: no job of GitHub reaches it, until LUMN-54 |
| Password in front | always | until the domain moves |

The rest of its `.env` is [that of preprod](environments.md#the-preprod-env-ready-to-fill). `ANTHROPIC_API_KEY` is in
neither. `SITE_INDEXABLE` is absent from both, which means out of the index.

**Its administrator** was created in a terminal on the server, `php artisan admin:create`, and enrolled the second factor at
once: until then, the password alone opens the account. Its address is one that is published nowhere.

**What the footer and the legal notice say** — name, contact, profiles — is in the database, written in the administration.

| To | Read |
|---|---|
| put a version there, or take it back | [Cutting a version](versions.md) |
| move the domain, or move it back | [The domain](domain.md) |
| restore its database | [Restoring one](restoring.md) |
| know whether it was broken into | [Security incident](../security-incident.md) |

## A version in production, told to JIRA

A version is put in production by hand, on the server. What follows is asked from GitHub (LUMN-252):

```bash
gh workflow run production.yml --ref main -f version=2026.12.1
```

```
probe ──► green: issues   the issues of the version move to « En production », then the version is released
      └─► red:   nothing moves, the run is red
```

| Job | What it does | What it holds |
|---|---|---|
| `probe` | runs [`deploy:smoke`](../smoke-tests/overview.md#running-it) from the outside, and expects the commit of the version's tag | the address of the site, and its password while it has one, in the environment `production-probes` |
| `issues` | runs `scripts/released-issues.sh` | the JIRA token |

- **It deploys nothing, and could not**: neither job knows the server. A run that fails leaves the site as it was.
- **A status is the consequence of a site seen at work**, never of a click: nobody moves an issue to « En
  production » by hand.
- **The number is read in a tag**, which a rule of the repository keeps from moving. A branch, a SHA, a number nobody
  cut are refused before anything is asked.

## Which issues move

**Those JIRA holds in the version**, not those its commits name. Both lists had 80 issues for `2026.12.0`, and they
differed: a commit may name an issue it does not finish. They are attached by hand until LUMN-77.

**The versions before it as well.** A site that serves a commit serves everything it comes from: every version whose
tag is an ancestor is taken in the same run. That is how the versions released before this existed caught up.

**None is left behind in silence.** JIRA says how many issues each version holds. The whole project is then read, a
hundred keys at a time, and nothing moves unless it gives exactly as many. Reading ends at a hundred keys in a row that
name no issue: a hole that wide, in a project that has none, would stop the run rather than pass. A search by version
would be shorter, and would ask for a wider token: [What it may do](../jira-pipeline-identity.md#what-it-may-do).

**Then all of it is read again.** An issue in production without a resolution is green on the board and open in every
report: the version is not released, and the run names it. The transition sets the resolution, in the settings of
JIRA: [the resolutions](../jira-workflow-reference.md#résolutions--le-statut-ne-ferme-pas-un-ticket).

| What happens | What it does | What to do |
|---|---|---|
| production serves another commit, or a probe is red | nothing moves | look at the site first |
| JIRA has no such version, or no issue in it | nothing moves | create it, attach its issues, run it again |
| an issue stands elsewhere: blocked, never deployed on preprod | names it with its real status, moves the others; the version is not released | set the issue right in JIRA, run it again |
| JIRA refuses, does not answer, or answers what cannot be read | stops there, and gives the words of JIRA | run it again: what has moved is left alone |
| the two counts differ | nothing moves | run it again in a minute: the count comes from an index, seen late by a moment on 2026-12-30 |
| the version was released already | its issues move, its date stays | |

**What went wrong is on the page of the run**, at the top: the probes that are red, or the issue and what JIRA said of
it. The report of the probes, with what to do for each, is further down the same page.

After a rollback, run nothing: production no longer serves that version, and no issue goes back by itself.

## Setting it up

The environment of the probes, once. Each secret asks for its value, and does not show it:

```bash
gh api -X PUT repos/Sefalhik/lumina/environments/production-probes \
  -F 'deployment_branch_policy[protected_branches]=false' \
  -F 'deployment_branch_policy[custom_branch_policies]=true'
gh api -X POST repos/Sefalhik/lumina/environments/production-probes/deployment-branch-policies -f name=main -f type=branch

gh variable set SITE_URL --env production-probes --body https://prod.cardascia-it.org
gh secret set SMOKE_BASIC_USER --env production-probes
gh secret set SMOKE_BASIC_PASSWORD --env production-probes
```

**The day the domain moves**, the address changes and the password goes:

```bash
gh variable set SITE_URL --env production-probes --body https://cardascia-it.org
gh secret delete SMOKE_BASIC_USER --env production-probes
gh secret delete SMOKE_BASIC_PASSWORD --env production-probes
```
