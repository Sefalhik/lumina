# Deployment

Reference for running this application somewhere other than a developer's machine.
Hosting is **alwaysdata**; the site is served by **Apache, with PHP over FastCGI** (`cgi-fcgi`, measured on 2026-10-11 — not PHP-FPM, as this file said until then), behind a
TLS-terminating front proxy.

**This file contains no secret values and never will.** It documents where each
value *comes from*, so that a new environment can be rebuilt without hunting.

---

| Part | What it holds |
|---|---|
| [environments.md](environments.md) | Environments, secrets and drivers |
| [server.md](server.md) | The server |
| [deploying.md](deploying.md) | Deploying |
| [candidates-and-switches.md](candidates-and-switches.md) | Candidates and switches |
| [pipeline.md](pipeline.md) | The pipeline's access to the server |
| [continuous.md](continuous.md) | From a request to the issues: deploy, probe, undo, move the issues |
| [production.md](production.md) | Production as it is, and how a version there reaches JIRA |
| [versions.md](versions.md) | Cutting a version by hand, putting it in production, taking it back |
| [domain.md](domain.md) | The domain: the switch, the way back, and the mail |
| [restoring.md](restoring.md) | The backups, and restoring one |
| [postgresql-version.md](postgresql-version.md) | The PostgreSQL version: production is the reference, and how a major changes |
| [history.md](history.md) | What the first deployments taught |


## Not done yet

- **No deployment on merge.** One request deploys, probes, and undoes or moves the issues (LUMN-53), but
  someone still has to ask: on purpose, until the site is open.
- **The domain still leads to the previous site**, until [the switch](domain.md#the-switch) (LUMN-96). Its nameservers stay
  one.com's after it: they move with the domain itself (LUMN-107).
- **Nothing watches production from the outside** (LUMN-114, LUMN-60): a failure is seen by whoever looks.
- **A version is cut and put in production by hand** (LUMN-78, LUMN-54).
- **DMARC only observes** (`p=none`). Moving to `quarantine` is a decision to take once the
  aggregate reports show nothing but alwaysdata sending for the domain.
- **No copy of the backups outside alwaysdata** (LUMN-171): [The backups](restoring.md#the-backups).
- **Nothing distinguishes preprod from production in the logs**, since both run
  `APP_ENV=production` deliberately. A dedicated variable is needed. (LUMN-40)
