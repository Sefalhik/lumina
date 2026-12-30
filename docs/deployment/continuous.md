# Deployment — From a request to the issues

Part of [Deployment](README.md).

## What a deployment goes through

Since LUMN-53, asking for a deployment is the only gesture. `.github/workflows/deploy.yml` follows it to its end:

```bash
gh workflow run deploy.yml --ref main -f request=deploy
```

```
preprod ──► probe ──► green: issues   the JIRA issues move, then the marker
(the key)   (none)  └► else:  undo    the release before is back, the run is red
                              (the key)
```

| Job | What it does | What it holds |
|---|---|---|
| `preprod` | asks the server to release the commit: [the pipeline's access](pipeline.md#the-pipelines-access-to-the-server) | the SSH key, no action |
| `probe` | runs [`deploy:smoke`](../smoke-tests/overview.md#running-it) from the outside, on that commit, through `scripts/probe-site.sh`. Its report is on the page of the run | the password of the site, in an environment of its own |
| `undo` | asks for the rollback, with the very step that deploys | the SSH key, no action |
| `issues` | runs `scripts/deployed-issues.sh` | the JIRA token, and the right to write one reference |

- **Whatever was not seen to work does not stay.** Red probes, probes that could not run, a job somebody stopped:
  all are undone. A deployment that failed put nothing in service, so nothing is undone. One case is left to a
  person: a connection lost just after the switch leaves the new release in service, unprobed, and the log says so.
- **A failure moves no issue back** (decided on 2026-12-12). It shows on the run, not on the board.
- **The code goes back, never the database**: a migration has to stay compatible with the release before it.
- **JIRA has no say in what is served.** Its job is the last, and apart: red, it leaves a verified site in service.
- **It is started by hand, on purpose, until the site is open** (decided on 2026-12-28). The other two requests,
  `php-version` and `rollback`, do what they say and nothing after it.

**Why two environments.** The probes need PHP, so actions written by others, and whatever runs in a job can reach
every secret of its environment. `preprod` holds the key and runs no action; `preprod-probes` holds the password
of a site under construction, and nothing else.

## Which issues move

Every commit since the last verified deployment, up to the one deployed. The key is read **at the head of the
title**, `[LUMN-12] …`, never in the body, which names other issues: 49 keys against 36, measured on 2026-12-12.
A commit without a key (`[HORS-TICKET]`, Renovate) is passed over; a title that tries to carry one and fails,
`[LUMN-12]Title`, is an error.

`refs/deploy/preprod-verified` on origin says up to where it has been done. It is neither a branch nor a tag: no
clone receives it, no ruleset covers it. **It moves last, once every issue has**, so nothing is lost:

| What happens | What it does | What to do |
|---|---|---|
| JIRA does not answer | stops there; the marker stays | start the job again |
| an issue stands elsewhere: « En cours », cancelled, unknown | names it with its real status, moves the others; the marker stays | set the issue right in JIRA, start the job again |
| nobody does anything | | the next deployment takes the same commits, and says it again |
| an older run is started again | nothing: the marker never goes back | |

**A deployment made by hand on the server moves no issue and no marker.** The next one asked from GitHub covers it.

### Reading and moving the marker

```bash
git ls-remote origin refs/deploy/preprod-verified
```

By hand in two cases only: the first time, and when an issue can never move, a title that names one that does not
exist, say. Put it on the last commit whose issues are where they should be:

```bash
git push origin <sha>:refs/deploy/preprod-verified
```

It was first put on `794dbbf`: the issues had been moved by hand up to there on 2026-10-11.

## Setting it up

The key and its environment: [Setting it up](pipeline.md#setting-it-up). The probes', once:

```bash
gh api -X PUT repos/Sefalhik/lumina/environments/preprod-probes \
  -F 'deployment_branch_policy[protected_branches]=false' \
  -F 'deployment_branch_policy[custom_branch_policies]=true'
gh api -X POST repos/Sefalhik/lumina/environments/preprod-probes/deployment-branch-policies -f name=main -f type=branch

gh secret set SMOKE_BASIC_USER --env preprod-probes        # each asks for the value, and does not show it
gh secret set SMOKE_BASIC_PASSWORD --env preprod-probes
```

A wrong password does not go unseen: every probe is refused, and the deployment is undone.
