# Branch protection and merge policy

Set up 2026-09-12. `main` is governed by a **single ruleset**, `Protection de main`
(`id 23077780`), active, with **no bypass actors** — it applies to administrators, including the
repository owner.

| Rule | Effect |
|------|--------|
| `deletion` | `main` cannot be deleted |
| `non_fast_forward` | no force-push |
| `required_linear_history` | no merge commits |
| `pull_request` | direct pushes blocked; **0 required approvals**; squash is the only allowed merge method |
| `required_status_checks` (**strict**) | the [required checks](#required-checks) must pass, and the branch must be up to date |

## Required checks

**This is the only list.** Other documents link here instead of repeating the names or their
number: a count written in three files was wrong in three files the day a fourth check arrived.

By exact context name — a typo here produces a requirement that is never satisfied, and the PR
hangs forever:

```
PHP — PHPStan + PHPUnit
JS — ESLint + Stylelint + Vitest
E2E — Playwright
E2E — Firefox, engine specs
E2E — Safari, engine specs
Security — Dependency review
```

**`Security — Dependency review` judges what a pull request introduces, not the state of `main`**
(LUMN-65). It fails when the PR brings in a package with a known vulnerability of high severity or
worse; a flaw already present is reported by Dependabot alerts instead. That split is deliberate:
on 2026-10-03 an advisory with no fixed version would have blocked every merge had the gate been a
plain `npm audit`. See [Known vulnerabilities](quality/ci-and-vulnerabilities.md#known-vulnerabilities).

**A check can only be required once its job exists on `main`.** Requiring it earlier leaves every
pull request opened before it waiting for a check its own workflow never runs. Merge the job first,
then edit the ruleset.

**`JIRA Sync` is deliberately excluded.** It is not a quality gate: it runs when a pull request is
opened and when it is merged, not on every push, so it cannot gate a merge. Since LUMN-17 it does
fail, visibly, on anything but a move made or already made — the red run is the signal, never a
warning that passes.

## Approvals, strict mode and merge method

**Zero required approvals is not an oversight.** GitHub forbids approving your own pull request, so
on a solo repository requiring even one approval locks the owner out permanently.

**Strict mode means rebasing.** Once a PR is merged, every other open PR becomes out of date and
must be rebased onto `main` before it can be merged. With one or two branches in flight this costs
seconds, and it is what catches a branch that no longer passes against the new base.

At the repository level, **squash is the only merge method** (`allow_merge_commit` and
`allow_rebase_merge` are off), and `delete_branch_on_merge` is on.

**The squash commit takes the pull request title** (`squash_merge_commit_title: PR_TITLE`, set on
2026-10-03). GitHub's default, `COMMIT_OR_PR_TITLE`, uses the title of the *commit* when a pull
request holds only one — which is every Renovate pull request. LUMN-69 was merged that way: the PR
had been renamed `[LUMN-69] …` and the commit on `main` says `Update dependency concurrently to
v10`, with no key and no way to rewrite it. Read the setting with
`gh api repos/Sefalhik/lumina --jq .squash_merge_commit_title`.

## One intention, one ticket, one PR, one commit

`main` receives exactly one squashed commit per pull request, and each carries the JIRA key of **one
intention**. Several commits inside a branch are fine — the squash collapses them. What breaks the
rule is several *pull requests* sharing one key.

When a ticket turns out to span more than one intention, it is not the rule that bends: the ticket is
at the wrong level. `Epic` exists in this project and `LUMN-3` to `LUMN-7` already use it. Convert
the parent and give each intention its own child rather than repeating a key across commits — which
is also what makes decommissioning work, since the epic then enumerates exactly what to revert.

Amending a commit already on `main` is not an option here and never will be: the ruleset carries
`non_fast_forward` and `pull_request`, with no bypass actor.

### Pull requests that carry no key

The rule binds work that has a ticket. Four kinds of pull request reach `main` without one, each on
purpose:

- **Routine Renovate updates** — see [Dependency updates](dependencies/README.md).
- **Session brain dumps**, when no ticket is in flight — see
  [Session brain dumps](#session-brain-dumps).
- **Documentation-only changes**, since 2026-10-07: a pull request from a `docs/…` branch. A
  ticket would track nothing there — no behaviour to accept, deploy or roll back.
- **Repairs to the tests of a ticket already merged**, since 2026-10-10: a pull request from a
  `fix/…` branch. The ticket has its one commit on `main` and takes no second one; a new ticket
  would track a debt of the first, not an intention.

**Every one of them a person opens is titled `[HORS-TICKET] …`**, whatever its kind — the rule
since 2026-10-11, where the prefix had first been written for the fourth kind alone. It stands
where the key would: reading the log, a commit without a ticket says so itself, instead of looking
like one whose key was forgotten. The kind is said by the branch, `docs/…` or `fix/…`. And the
message of the commit says, in a line or two, what it does and why no ticket tracks it: the squash
keeps it (`squash_merge_commit_message: COMMIT_MESSAGES`), and nothing in JIRA will.

Renovate's pull requests are the one exception: the bot titles them, and they are recognised by
their author. The documentation pull requests merged before that date are titled `docs: …`, and
`main` keeps them as they are.

The third holds only while the pull request changes documentation **and nothing else**.
Documentation that describes a change of behaviour travels with the ticket that changes the
behaviour. One pull request still carries one subject.

The fourth holds only while what changes is what the ticket had already promised: its tests, and
its code where a test shows the promise was not kept. A behaviour nobody had asked for is a new
intention, and gets a ticket. The first of them, on 2026-10-10, also carried the tool that found
the gaps — `scripts/mutate-lines.js` — since a repair nobody can replay is half a repair.

**Neither the branch name nor the title may quote a ticket key.** `jira-sync.yml` reads both — see
[Re-keying a pull request means opening a new one](#re-keying-a-pull-request-means-opening-a-new-one) —
and a `[HORS-TICKET]` pull request titled after `LUMN-73` would move LUMN-73 to review.

## Session brain dumps

`docs/blog-prep/` holds one Markdown file per working session — what was found, what resisted, and
the article leads that came out of it. Named `session-YYYY-MM-DD.md`, with a `b`, `c`… suffix when a
day has more than one.

**A brain dump travels with the ticket in flight — unless no ticket is in flight.**

It is not a deliverable: it documents a session, not a feature. Attaching it to a ticket it does not
implement ties a piece of prose to that ticket's fate — and if the ticket is blocked, the writing
sits in an open pull request waiting on something it has nothing to do with. That happened once, for
a day, on LUMN-13.

Nothing was actually stuck there: `jira-sync.yml` gates every transition on the expected source
state, so merging could never have moved a blocked ticket. The pull request was simply pointless.
Commit the dump alongside the work of the session that produced it and the question does not arise.

**The exception, and its condition.** When a session ends with nothing in flight — the last ticket
merged, the next not started — the dump has nothing to travel with. Holding it until the next ticket
opens is not what the rule asked for: the rule exists to keep prose off a ticket's critical path, and
there is no critical path to stay off.

It then ships alone, as a `[HORS-TICKET]` pull request with no JIRA key, and the branch is named after the
session rather than after a ticket: `docs/session-YYYY-MM-DD`.

The condition is what makes this an exception rather than a loophole: **no ticket in flight** means
none — not "none I feel like waiting for". If a ticket is open and the dump documents its session,
the dump goes with it. The failure mode being avoided is a dump blocked by someone else's work, not a
dump that has to wait its turn.

Recorded 2026-09-14, the first time the case arose: the rule as written would have held a finished
session's writing hostage to a ticket that did not exist yet.

## Re-keying a pull request means opening a new one

`jira-sync.yml` extracts the key from the **branch name first**, the title second:

```bash
KEY=$(printf '%s\n%s' "$HEAD_REF" "$PR_TITLE" | grep -oiE 'LUMN-[0-9]+' | head -1 | ...)
```

So changing the title alone leaves the synchronisation aimed at the old ticket.

Renaming the branch does not fix it either, and this was measured on 2026-09-14 rather than assumed.
`POST /repos/{owner}/{repo}/branches/{branch}/rename` moved the branch and fired a `push` event —
**no `pull_request` event** — and GitHub then *closed* the pull request while keeping
`head.ref` pointing at a branch that no longer existed. Merging it would have transitioned the epic.

**Rename the branch, then open a fresh pull request from it.** The commits are untouched; only the
pull request number changes. Close the old one with a comment saying why, so the history explains
itself.

## Checking protection — do not use the classic endpoint

```bash
gh api repos/Sefalhik/lumina/rules/branches/main   # effective rules, with their ruleset_id
gh api repos/Sefalhik/lumina/rulesets              # existing rulesets
gh api repos/Sefalhik/lumina/rulesets/<id>         # detail, including bypass_actors
```

`GET /repos/{owner}/{repo}/branches/main/protection` reports **classic branch protection only** and
is blind to rulesets. On this repository it answers `404 Branch not protected` while the branch is
in fact protected — a false negative that has already produced one wrong diagnosis.

Always inspect `bypass_actors` as well: a ruleset that can be bypassed is a reminder, not a
protection. The previous ruleset had one in `always` mode, which is why it did not apply to the
owner.
