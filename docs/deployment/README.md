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
| [production.md](production.md) | Production: once a version is there, its issues and its release in JIRA |
| [postgresql-version.md](postgresql-version.md) | The PostgreSQL version: production is the reference, and how a major changes |
| [history.md](history.md) | What the first deployments taught |


## Not done yet

- **No deployment on merge.** One request deploys, probes, and undoes or moves the issues (LUMN-53), but
  someone still has to ask: on purpose, until the site is open.
- **Nameserver delegation to alwaysdata** is not done (LUMN-96); `cardascia-it.org` still
  resolves through one.com, which redirects to the previous site, untouched. It no longer waits for
  the mail, which moved first — see [The domain and its mail](environments.md#the-domain-and-its-mail).
- **DMARC only observes** (`p=none`). Moving to `quarantine` is a decision to take once the
  aggregate reports show nothing but alwaysdata sending for the domain.
- **No copy of the backups outside alwaysdata** (LUMN-171): [The backups](#the-backups).
- **Nothing distinguishes preprod from production in the logs**, since both run
  `APP_ENV=production` deliberately. A dedicated variable is needed. (LUMN-40)

## The backups

alwaysdata makes one a day and keeps it 30 days, in `~/admin/backup`: the files, each PostgreSQL database and the
mail. They hold the logs too, so a visitor's trace outlives its own duration there:
[The server's side](../privacy.md#the-servers-side).

**They are in another datacenter: that answers a fire, not an intrusion.** On 2026-12-15 the databases and their thirty
days of backups were within reach of the same person. Decided by Laurent on 2026-12-19:

- **a copy of the databases is kept at home, on the developer's machine** (LUMN-171, after the opening). A second
  provider was set aside, for its cost;
- **home comes and fetches it, the server never pushes**: it would hold the key of the house, for the next intruder to
  find.

Until then, the only copies outside the host are those made by hand, before
[a deployment that carries a migration](deploying.md#a-deployment-that-carries-a-migration), and brought home.
