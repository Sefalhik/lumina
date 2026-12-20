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
