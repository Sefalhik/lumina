# Database — relations and queries

How the application reads its tables. Which databases exist, and the drivers of each environment, are
in [Environments](deployment/environments.md#one-driver-everywhere).

## Relations are loaded ahead

Reading a relation in a loop costs one query per row when it was not loaded with the rows. The page is
the same, the tests are green, and it slows down as its content grows. Nothing shows it — so since
LUMN-173 it is refused, before the first relation of the application was written.

```php
Experience::with('technologies')->get();   // two queries, whatever the number of rows
Experience::all();                         // one more per row, at the first ->technologies
```

| Where | What happens |
|---|---|
| `local`, `testing` | `LazyLoadingViolationException`, naming the model and the relation |
| anywhere else — production, and preprod, which runs as `production` | the page is served, and `LazyLoadingReporter` logs one `warning` per relation and per request, with the trace that leads to the line |

`AppServiceProvider::forbidLazyLoading()` sets it. Three things to know:

- **Laravel only watches rows loaded together.** One row alone triggers nothing: `first()`, `find()`, or a
  list that holds one. **A test of a list starts from two rows**, or it checks nothing.
- **The strict environments are the ones listed**, not "all but production": under a name nobody thought
  of, a visitor gets the page rather than an error.
- **The setting is static.** It is set both ways at each start: left by an application started as
  production in a test, it would silence the next ones.

`Model::automaticallyEagerLoadRelationships()` was set aside: it repairs the mistake without showing it,
and the code no longer says what it loads.

## Pin the number of queries

A page that lists rows has a test that its number of queries does not depend on how many there are —
`ExperienceTest` does it for the CV, as an invariance rather than a fixed count, so that it survives a new
section. The guard above sees a relation read too late; it does not see a query written in a loop.

## A migration goes both ways

`MigrationsGoBothWaysTest` applies each migration alone, fills the tables, then undoes them one by one, and
compares the schema with the one each had found: a missing `down()`, one that leaves something behind, or one
that only empty tables let through, fails under the name of the migration. A new one is covered the day it is
written. If it creates what the test does not compare — a view, a function, a trigger, a type — it is refused
until the test knows how.

What it does not say:

- **That the data comes back.** A column dropped, then put back, is empty. A migration that converts what the
  rows hold needs a test of its own, on rows: the job title's is in the same file.
- **That the release before it runs on the new schema**, which is what a rollback of the code asks. Nothing
  checks it: it is read in review, until LUMN-52.

## A server refuses to empty its database

`AppServiceProvider::forbidEmptyingTheDatabase()` locks `migrate:rollback`, `migrate:reset`, `migrate:refresh`,
`migrate:fresh` and `db:wipe` anywhere but in `local` and `testing`, whatever `--force` or `--env` says. `migrate`
stays free: a deployment runs it. **It stops a command typed by mistake, not a migration that drops a table.**
