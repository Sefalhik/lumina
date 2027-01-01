# Deployment — The backups, and restoring one

Part of [Deployment](README.md).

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

**What may be lost: up to twenty-four hours of entries.** Accepted for the opening: the site is written by one person, and
its texts are in the repository.

## Restoring one, to see that it can be

Done on 2026-12-26 with the night's backup of production, in a database made for it on the developer's machine: 21 tables,
109 constraints and 42 indexes, each table identical to production.

```bash
# Here, in bash. A copy of production: readable by you alone, and deleted afterwards
umask 077; work=$(mktemp -d); day=$(date +%F)
scp "alwaysdata:admin/backup/$day/postgresql/cardascia-it_prod.sql.zst" "$work/prod.sql.zst"
zstd -dq "$work/prod.sql.zst" -o "$work/prod.sql"

# The backup names the roles of the host, unknown here: those lines are left out
grep -avE '^(ALTER .* OWNER TO "cardascia-it[a-z_]*";|ALTER DEFAULT PRIVILEGES .*"cardascia-it.*;|(GRANT|REVOKE) .*( TO | FROM )("cardascia-it[a-z_]*"|PUBLIC);)$' \
  "$work/prod.sql" > "$work/local.sql"

set -a; . <(grep -E '^DB_(HOST|PORT|USERNAME|PASSWORD)=' .env); set +a
export PGHOST=$DB_HOST PGPORT=$DB_PORT PGUSER=$DB_USERNAME PGPASSWORD=$DB_PASSWORD
createdb -T template0 -E UTF8 lumina_restore                    # refused if it exists: never over another
psql -X -q -v ON_ERROR_STOP=1 -1 -d lumina_restore -f "$work/local.sql" > /dev/null && echo restored
psql -X -Atc "select count(*) from pg_tables where schemaname = 'public'" lumina_restore

# Once looked at
dropdb lumina_restore; rm -r "$work"
```

## Restoring production

**Never rehearsed in place**: what was proven is that the backup holds everything. LUMN-164 makes it a command. Until then:

1. **Nothing is restored over the database in service.** Create another one in the panel of alwaysdata, restore the backup
   into it, and look at it: the one that is broken stays, until the site has run on the other.
2. **On the host, its roles exist**: the lines left out above stay in.
3. Point `DB_DATABASE` at it in `~/lumina/prod/shared/.env`, then `php artisan config:cache` in `~/lumina/prod/current`, and
   run the probes.

**A database goes back with the key of its time.** The second factor of the administrator is encrypted with `APP_KEY`: restored
beside another key, nobody signs in any more. The key is in the `.env` of the server, and in the password manager. Without it,
[the account is made anew](../security-incident.md#the-administrator).
