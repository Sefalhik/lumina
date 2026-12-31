# Security incident

What to do, and in which order, when someone may have read what a server holds, or what an account or a machine of the
project holds. Written after the intrusion at alwaysdata of 2026-12-15 and 16, treated as an exercise on preprod
(LUMN-169). Every gesture is made by hand; scripts come with LUMN-242.

**What could be read is taken for read.** An audit that finds nothing does not say that nothing happened: whoever holds
the machine can also erase. Every secret within reach is replaced, and the code is rebuilt, even after a clean audit.

| Step | Ends when |
|---|---|
| [1. Contain](#1-contain) | nobody but you gets in, and nothing deploys |
| [2. Establish](#2-establish) | what was changed is known and written down, and nothing was repaired yet |
| [3. Replace](#3-replace) | each secret within reach is new, and each old one was seen refused |
| [4. Rebuild](#4-rebuild) | the site runs a release built after step 3 |
| [5. Verify](#5-verify) | the probes are green from the outside |
| [6. Declare](#6-declare) | the 72 hours are answered: notified, or the reason why not is written |

**Open a file on your own machine first**, outside this public repository, and note the time of each thing learnt and
done. The 72 hours of step 6 are counted from it. No secret goes in it, nor in a message, nor to an assistant.

The commands run **on the server, in `bash`** (type it first: the shell of the account is fish), unless said otherwise.
Preprod and production are on the same account: **what reaches one reaches both**. Do each step for both.

```bash
bash
cd ~/lumina/prod        # then the same in ~/lumina/preprod
```

## 1. Contain

1. **The panel of the host**: new password, second factor enrolled again. It opens everything else. From a machine
   that is not suspected.
2. **The mailboxes**: new passwords. Whoever reads them resets the other accounts.
3. **Freeze the deployments**, from your machine: `gh workflow disable deploy.yml`. If it is GitHub that was reached,
   take the line of the pipeline out of `~/.ssh/authorized_keys` at once, without waiting for step 3.
4. **Close the site** if it may serve something altered, or if its database is at risk:

   ```bash
   (cd current && php artisan down --retry=3600)
   ```

   **Check it on `/fr/login`, which must answer `503`. Never on `/up`**: Laravel answers `200` there, closed or not.

## 2. Establish

**Read only, and before any deployment**: a deployment removes the oldest releases, and takes traces away with them.
Keep the output on your machine: `ssh <your access> bash -s < commands.sh 2>&1 | tee findings.txt`, errors included.

```bash
# Who can come in: a fingerprint per line, to compare with the keys you know. A line too many is an intruder.
ssh-keygen -lf ~/.ssh/authorized_keys

# PHP that can be asked for: index.php, and nothing else.
find -L current/public -name '*.php*'

# What moved since it began: put the date. That of the content can be forged, this one hardly.
find ~ -path '*/storage/logs' -prune -o -type f -newerct '<YYYY-MM-DD HH:MM>' -printf '%CF %CR %p\n' | sort

# What starts by itself, and what was asked with the key of the pipeline.
crontab -l; ls -la ~/.bashrc ~/.profile ~/.ssh/rc ~/.config/fish 2>/dev/null
tail -50 shared/storage/logs/deploy-gate.log
```

Then the code served, against its commit: `M` changed, `D` gone, `A` added.

```bash
cat current/RELEASE; echo       # a commit you know: of main, or the tag of a version in production
(
  export GIT_DIR=$PWD/repo GIT_INDEX_FILE=$(mktemp -u)
  git read-tree "$(cat current/RELEASE)" && cd current &&
    git --work-tree=. diff --name-status -- . ':!.github' ':!storage' &&
    git --work-tree=. ls-files --others --exclude-standard -- . ':!storage' ':!.served' | sed 's/^/A\t/' &&
    echo 'Compared to the end.'
  rm -f "$GIT_INDEX_FILE"
)
```

**Without its last line, nothing was compared**, and an empty answer says nothing: the release cannot be read, or its
commit is unknown here. What git ignores is not looked at — `vendor/`, `public/build/`: step 4 builds it again.

**The database is compared with a copy the intruder could not reach**, one kept outside the host. In December, that
copy alone proved that nothing had been changed. Restore it in a throwaway database, on your machine, never in one that
serves — then compare `users`, `site_identities`, `homepage_contents` and `experiences`. Where the copies are:
[The backups](deployment/README.md#the-backups).

Then write what was within reach, and since when: it decides what step 3 replaces and what step 6 declares.

## 3. Replace

**Everything the place reached was holding**, whatever the audit says. A new secret is typed or generated, never sent.
**A secret is replaced once the old one has been refused**, not once the new one works.

### On the server

One of each per environment, except the keys.

| Secret | Where it lives | How to change it | What that breaks |
|---|---|---|---|
| `DB_PASSWORD` | `shared/.env`, and **a copy in clear in each release**, `bootstrap/cache/config.php` | The panel: Databases → PostgreSQL → Users. Then [the file](#the-password-of-the-database-and-the-key) | Every page, until the file has the new one: close the site first |
| `APP_KEY` | The same two places | [The file](#the-password-of-the-database-and-the-key) | Every session, and the second factor of the administrator, which it encrypts |
| The password and the second factor of the administrator | The database: a digest, and a secret `APP_KEY` opens | [Make the account anew](#the-administrator) | Nothing else: it is the only account |
| `SMOKE_BASIC_USER`, `SMOKE_BASIC_PASSWORD` | A digest in the file `AuthUserFile` names, in the panel. In clear in GitHub, environments `preprod-probes` and `production-probes`, and in the `.env` of the developer's machine | [The password file](deployment/server.md#preprod-is-behind-http-basic-authentication), then `gh secret set SMOKE_BASIC_PASSWORD --env <environment>` | The probes, until GitHub has it |
| `id_ed25519_github` | `~/.ssh` on the server: it reads the repository, which is public | [A new pair](deployment/server.md#cloning-the-server-uses-a-deploy-key), then delete the old key in the settings of the repository | Deployments, until the new one is registered |
| `MAIL_PASSWORD` | Nowhere: the site sends no mail (`MAIL_MAILER=log`) | — the day it has a value, it follows `DB_PASSWORD` | Nothing today |
| The certificate, the DKIM key | At the host, out of our reach | The panel: issue them again. The new DKIM key goes in [the zone](deployment/environments.md#the-domain-and-its-mail) | Mail refused, if the zone keeps the old DKIM key |

The **public** half of a key, in `authorized_keys`, opens nothing: a key of yours or of the pipeline's is replaced when
the machine that holds its private half was reached, not when the server was.

### In GitHub

| Secret | Where it lives | How to change it | What that breaks |
|---|---|---|---|
| The GitHub account | A password manager | Password, second factor, then review the sessions, the tokens and the SSH keys of the account | Whatever used a token removed |
| `DEPLOY_SSH_KEY`, made as `lumina-deploy-preprod` | The environment `preprod`, and nowhere else | [Rotating or revoking the key](deployment/pipeline.md#rotating-or-revoking-the-key) | Deployments, until the new one answers |
| `JIRA_PIPELINE_TOKEN`, `JIRA_PIPELINE_EMAIL` | The repository | [Renewing it](jira-pipeline-identity.md#renewing-it): the token alone, the address opens nothing | Issues stop moving; no deployment waits for it |

### On the developer's machine

| Secret | Where it lives | How to change it | What that breaks |
|---|---|---|---|
| `ANTHROPIC_API_KEY` | `.env`, and never on a server | Revoke it in the Anthropic console, create another | The translation commands |
| Your own SSH keys, for the server and for GitHub | `~/.ssh`, under a passphrase | A new pair, authorised **before** the old line is removed | Your access, if the order is reversed |
| Accounts whose password was the same as a stolen one | A password manager | Change them all: one password per access | — |

The local `DB_PASSWORD` and `APP_KEY` open the development database only, from that machine only.

### The password of the database and the key

The site closed, once the panel has the new password:

```bash
nano shared/.env                                        # DB_PASSWORD, between quotes. Never `echo` or `sed`: the history keeps them
cd current
php artisan key:generate --force                        # APP_KEY, through the link, in shared/.env
php artisan config:cache                                # the release in service reads the new values
cd ..
ls -la shared/.env*                                     # an old copy of the file holds the old secrets: delete it
```

`key:generate` has to say `Application key set successfully`: it refuses, and ends as if all were well, when the file no
longer holds the key the release was built with. Put that key back first.

Then the copies in clear that the other releases keep. Each one deleted is named:

```bash
find releases/*/bootstrap/cache -name config.php ! -samefile current/bootstrap/cache/config.php -print -delete
```

`rollback.sh` writes the copy of a release again when it puts it back in service.

**Never keep the old key in `APP_PREVIOUS_KEYS`.** Laravel offers it to go on reading what the old key encrypted. After
a leak, that is what must stop.

### The administrator

No screen resets a second factor, and `admin:create` never touches an existing account. The account is deleted, with
every session, then made anew. `php artisan db`, in `current`, opens the database:

```sql
BEGIN;
DELETE FROM users WHERE id IN (
    SELECT model_id FROM model_has_roles JOIN roles ON roles.id = role_id WHERE roles.name = 'admin'
);
DELETE FROM model_has_roles WHERE model_id NOT IN (SELECT id FROM users);
DELETE FROM sessions;
DELETE FROM password_reset_tokens;
DELETE FROM personal_access_tokens;
DELETE FROM cache;
COMMIT;
```

```bash
php artisan admin:create
```

Log in as soon as the site is open, and enrol the second factor: until then the password alone opens the account.
Delete the old entry of the authenticator.

## 4. Rebuild

1. **Fix the flaw first** if it is ours. Fix the known ones too: `node scripts/audit-advisories.js`, on your machine.
2. **Build a commit of `main` again, by hand.** Not with the pipeline while the site is closed: its probes would find
   it closed, and it would put the suspect release back in service. The scripts are taken from the repository, not
   from the release found there. Production receives [the commit of its version](deployment/production.md).

   ```bash
   git -C repo fetch origin main && mkdir releases/rebuild
   git -C repo archive FETCH_HEAD | tar -x -C releases/rebuild
   bash releases/rebuild/scripts/release.sh FETCH_HEAD
   ```

3. **Open the site** if it was closed, `(cd current && php artisan up)`: a new release does not do it.
4. **Delete the releases built before**, once the new one serves: a rollback would bring them back.
5. `gh workflow enable deploy.yml`, from your machine.

If the audit found a change that the repository does not explain, do not repair: set the site up again from nothing,
[beside the old one](deployment/server.md#setting-up-a-site).

## 5. Verify

From your machine, and not from the server:

- `php artisan deploy:smoke --url=<the site> --expect-release=<the SHA deployed>`, on both sites: all green;
- the old password of the site answers `401`; the database refuses the old one; the old second factor opens nothing;
- `gh workflow run deploy.yml --ref main -f request=php-version` answers, and `bash scripts/check-deploy-key.sh` says
  that a new key can do nothing else;
- `gh workflow run jira-probe.yml --ref main` is green, if the token was changed;
- the commands of step 2, once more: a line that came back means that a way in is still open.

## 6. Declare

The publisher of the site answers for the data it holds, whoever was attacked: the host does not notify in their place.

**Is there personal data?** [What is kept, and for how long](privacy.md#what-is-kept-and-for-how-long) lists it: the IP
addresses of the logs, the sessions — and **the mail**, which weighs the most: whoever wrote to the site gave a name,
an address and what they had to say. The backups hold all of it.

| The breach | Written in the register | The CNIL, within 72 hours | The persons |
|---|---|---|---|
| no risk for anyone | yes | no | no |
| a risk | yes | yes | no |
| a high risk | yes | yes | yes, as soon as possible, in plain words |

- **The 72 hours** run from the moment it is reasonably certain that personal data was touched, not from the end of the
  investigation. Notify with what is known, and complete it later: the CNIL expects two rounds.
- **The register is not optional**: a breach without any risk is written there too, with the reason. It lives with the
  notes of the incident, never in this repository.
- The form: [Notifier une violation de données personnelles](https://www.cnil.fr/fr/notifier-une-violation-de-donnees-personnelles);
  the rules: [Les règles à suivre](https://www.cnil.fr/fr/violations-de-donnees-personnelles-les-regles-suivre).

Then correct this page with what the incident taught, and leave out what would serve only an attacker.
