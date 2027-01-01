# Deployment — Cutting a version

Part of [Deployment](README.md).

**Production receives versions, and nothing else** (decided on 2026-12-25). A version is a commit of `main` that has passed
everything, and carries a number: `<year>.<month>.<order>`, so `2027.01.0`, then `2027.01.1` for a correction. Cut by hand
until LUMN-78 does it; each step below is one it will take.

## Before the tag

| # | What | How it is known |
|---|---|---|
| 1 | Choose the commit. **What is merged afterwards belongs to the next version** | `git fetch origin; and git rev-parse origin/main` |
| 2 | The whole CI is green on it, under Chromium, Firefox and WebKit | `gh run list --branch main --workflow CI --limit 1` |
| 3 | No advisory is open | `node scripts/audit-advisories.js` |
| 4 | Preprod serves it, and its probes are green | `gh workflow run deploy.yml --ref main -f request=deploy`: it takes the head of `main`, so nothing is merged between step 1 and here |
| 5 | It has been looked at, and a new view listened to | [Listening to a page](../screen-readers.md#listening-to-a-page) |
| 6 | In JIRA, the version holds its issues, compared with the commits | `git log --oneline <previous version>..<commit>` |

**Anything red: no tag, and no number spent.** The correction is a commit, and the list starts again at step 1.

## The tag

On the commit, once everything above is green. **A rule of the repository keeps a version's tag from being moved or deleted**:
a mistake is corrected by the next number.

```bash
git tag -a 2027.01.0 <commit> -m "2027.01.0"
git push origin 2027.01.0
```

Then the release of GitHub on that tag, with the notes of the version written by JIRA.

## Into production

```bash
# Here: does it carry a migration? Nothing printed, nothing to save.
git diff --name-only <version in production> 2027.01.0 -- database/migrations

# On the server
cd ~/lumina/prod
git -C repo fetch origin tag 2027.01.0
bash current/scripts/release.sh 2027.01.0
```

- **A migration asks for a copy of the database first**, in `~/lumina/prod`:
  [A deployment that carries a migration](deploying.md#a-deployment-that-carries-a-migration).
- **A position of the CV already delivered is never replaced**: the seeder adds what is missing. To deliver a corrected text,
  delete the position in the administration first; the deployment creates it again from the file —
  [Delivering the timeline](../cv-timeline.md#delivering-the-timeline).

**Then ask from the outside**, with the password while the site has one:

```bash
SMOKE_BASIC_USER=… SMOKE_BASIC_PASSWORD=… php artisan deploy:smoke --url=https://prod.cardascia-it.org \
  --expect-release="$(git rev-parse '2027.01.0^{commit}')"
```

Green: [tell JIRA](production.md#a-version-in-production-told-to-jira). Red: go back.

## Going back

```bash
# On the server
bash ~/lumina/prod/current/scripts/rollback.sh
```

**It brings the code back, never the data.** Tried for real on 2026-12-30: `2026.12.1` in production, back to `2026.12.0`, then
forward again, the probes green each time. The eight positions of the CV that `2026.12.1` had written were still there under
`2026.12.0`. So an older version may meet data it has never seen: [Rolling back](deploying.md#rolling-back).

Run nothing for JIRA after that, and leave the tag where it is: the version exists, production just does not serve it.
