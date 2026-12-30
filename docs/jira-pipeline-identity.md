# The pipeline's identity in JIRA

GitHub writes to JIRA — a pull request opened or merged moves its issue, a deployment and a version theirs — as a **service account**,
« Lumina Pipeline », never as a person (LUMN-81). Until then it used a personal token, which carried
everything its owner could do on every Atlassian site, and signed the pipeline's moves with their name:
the history of an issue could not tell a deployment from a click.

## What it holds

| | |
|---|---|
| Account | `Lumina Pipeline`, a service account of the organisation. It cannot sign in to a page |
| Access | Jira, in two groups: `jira-users-cardascia-it` and `jira-admins-cardascia-it` — see below why an administrator |
| Token | `lumina-github-actions`, one year at most: Atlassian gives no longer |
| In GitHub | secrets `JIRA_PIPELINE_EMAIL` and `JIRA_PIPELINE_TOKEN`, variable `JIRA_PIPELINE_TOKEN_EXPIRES` (`YYYY-MM-DD`) |

**A token with scopes is taken by Atlassian's gateway alone**, `https://api.atlassian.com/ex/jira/<cloud id>`,
never by the address of the site. That address is written once, in `scripts/lib/jira.sh`, which every
script that speaks to JIRA sources. It is an identifier, not a secret.

## What it may do

Granular scopes, chosen from what each call asks for in Atlassian's own description of its API:

| The pipeline… | Scopes |
|---|---|
| reads an issue or a hundred, their status, their history | `read:issue:jira`, `read:issue-meta:jira`, `read:issue-security-level:jira`, `read:issue.vote:jira`, `read:issue.changelog:jira`, `read:status:jira`, `read:user:jira`, `read:avatar:jira`, `read:field-configuration:jira` |
| moves it, attaches it to a version | `read:issue.transition:jira`, `write:issue:jira`, `write:issue.property:jira` |
| creates, renames and publishes a version, counts its issues | `read:project-version:jira`, `write:project-version:jira` |

**No search.** `POST /search/jql` would ask for five more scopes. Asked for by their key, a hundred issues at a time
(`/issue/bulkfetch`), the issues of a version are found with those above (LUMN-252).

**The four classic scopes would have done, and more**: `write:jira-work` also deletes issues, and
`manage:jira-project` changes the project's settings. A stolen token here can move issues and rename
versions, which is seen and undone. It deletes nothing.

**Scopes do not replace permissions**: a call needs both the scope of the token and the right of the
account. Browsing, editing and moving issues come with access to Jira. Managing versions does not, and
the free plan of Jira cannot grant that right alone: permissions are not editable there. So the account
is an **administrator of Jira** (decided by Laurent on 2026-12-28), and **the token is what holds it**:
without the scope, an administrator is refused like anyone else, and nobody can sign in as the account.
The probe checks it, on the settings of the project as well. A paid plan would allow the smaller right,
« Gérer les versions »: then take the other one away.

Without the right, JIRA does not say so: it answers 404, as if the version did not exist.

**A version is not created, renamed or published by hand** once the pipeline does it (LUMN-77, LUMN-78).

## Trying the token without seeing it

`scripts/jira-probe.sh` asks JIRA instead of a person. It moves LUMN-167, an issue nobody works on, there
and back; takes a version of its own from one end to the other, and finds the issue in it; checks that deleting is refused; and reads
in the history who signed. It leaves everything as it found it.

```bash
gh workflow run jira-probe.yml --ref main
```

It also runs on the pull requests that change it, or what it calls.

## The JIRA the tests play

No test reaches JIRA: a stand-in for `curl` plays it. **It is held to the real one.**
`scripts/__tests__/fixtures/jira-cloud-answers.json` keeps answers recorded from JIRA Cloud, refusals included, and
`unlikeJira()` fails on a stand-in that answers a key or a kind of value JIRA does not. The probe above is the other
half: it runs the same functions, for real. A new call to JIRA is recorded there first.

## When the token ends

`security-audit.yml` runs `scripts/jira-token-check.sh` every day. It turns red **thirty days before** the
date written in `JIRA_PIPELINE_TOKEN_EXPIRES`, and the day the token is refused, whatever its date. A
failure here blocks no merge and no deployment.

## Renewing it

Scopes cannot be changed on a token that exists: another scope means another token, by the same steps.

1. In `admin.atlassian.com`: Directory → Service accounts → « Lumina Pipeline » → create credentials →
   API token. Name it, give it 365 days, tick the scopes above. It is shown once.
2. Put it in GitHub, from a terminal: each command asks for the value and does not show it. **Never paste
   it anywhere else**, an assistant included.

   ```bash
   gh secret set JIRA_PIPELINE_TOKEN
   gh variable set JIRA_PIPELINE_TOKEN_EXPIRES --body 2027-12-28   # the new date
   ```
3. Try it: the probe, above. Green, revoke the old one, on the same page of the account. Red, the old one
   still exists: put it back.
