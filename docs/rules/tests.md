---
paths:
  - "tests/**"
  - "scripts/__tests__/**"
  - "resources/js/**/__tests__/**"
  - "phpunit.xml"
  - "vitest.config.js"
  - "playwright.config.js"
---

# Rules — tests

Read [the doctrine](../testing/doctrine.md#the-doctrine) before writing or changing any test,
however small the change: three lines of regex are not exempt.

## Write

- Test each thing at its lowest level: the logic in a unit test, the wiring once in a Feature test,
  what the user sees in Playwright. A higher level never repeats a lower one.
- Write the cases from the specification, starting from what the code must **refuse**: the refused
  case, the error, the boundary, the third party that does not answer, the storage that throws, the
  improbable input. One test per acceptance criterion is the floor, not the measure.
- Give a tolerance you add — a second accepted form, a branch of an `||` — a permanent test that
  exercises it on fixed input. A manual run is not a test.
- Write a stand-in for an outside service from its recorded answers, refusals included, never from memory, and fail
  when it departs from them — [the doctrine](../testing/doctrine.md#a-stand-in-is-held-to-what-it-stands-for).
- Look for a helper before writing one: `tests/Concerns/`, `tests/Support/`, `tests/e2e/helpers/`,
  `scripts/__tests__/support/`. One a second file needs moves there, and is not copied: no tool watches the
  tests — [The forms a copy takes](../quality/copies.md#the-forms-a-copy-takes).
- Take a text of the site from the site: `__('nav.cv')` in PHP, `label('nav.cv')` in Playwright. Written out in a test, a
  change of wording breaks it with no defect; ESLint refuses it in Playwright. Write it out where the wording is what is tested: a translation, a rule on
  fixed input — [The texts of the site](../testing/playwright-elements.md#the-texts-of-the-site).
- Ship a fix with the test that fails without it.
- Never let a test depend on the order of execution, on what another test left, or on a date computed
  from now that decides the result.
- Never weaken, skip or comment out a test to get a green run.

## Prove

- Trust a test once breaking the code has turned it red, for the right reason. Run both passes: hand
  mutations chosen from what the code must refuse, then `node scripts/mutate-lines.js <file> -- <command>`.
  Give every survivor a written verdict, and the count.
- End with the inventory: every test added or changed, each data set included, has been seen red once.
  The pull request says so.
- Restore from a copy, never with `git checkout --`.
- **Never mutate code that destroys data.** List first what the file executes — a database, the file
  system, the network, a server. If anything reaches outside the test sandbox, mutate it only under a
  replaced executor. In doubt, ask.

## Run

- PHP tests run on PostgreSQL, database `cardascia_it_test`; never SQLite, never `cardascia_it`.
- Never reach the network: `Http::preventStrayRequests()` is on for the whole suite.
- Start a shell script under test with `runSandboxed` (`scripts/__tests__/support/sandbox.js`), never
  `spawnSync`: a socket on stdin makes bash load the developer's `~/.bashrc`, and a script that
  hangs must fail its test, not the suite. `launches-support.test.js` fails on any other launch of
  a shell; an exception carries `// unsandboxed: <reason>` on the line just above the call.
- After killing a process group, wait for all of it with `waitForGroup` before reading what it left.
- A deprecation fails the suite; so does a test that checks nothing — `failOnRisky` for PHPUnit,
  `expect.requireAssertions` for Vitest.
- Coverage: 80% enforced, 99% targeted, 100% for logic. Never exclude code to pass a threshold: a
  guard that cannot fire is deleted.
- Cover every line a change adds or modifies at 100%, whatever the threshold. Where no tool measures
  it — a shell script, a test harness, a workflow — prove it by mutation: each new line, and each
  side of each new condition, killed.
- Playwright: find an element as a visitor perceives it — `getByRole()` with its name, then its text. One no role can name
  is hidden from a screen reader too: look at the page. A CSS selector is for what nobody perceives as an element, and says
  why; ESLint refuses the others — [Finding an element](../testing/playwright-elements.md#by-its-role-and-its-name).
- Playwright: wait for an event, never for a duration or a silent network; say "nothing happens" after `pageReady()`,
  or with the page's timers in hand — [How a test waits](../testing/playwright.md#playwright--how-a-test-waits).
- Playwright: import `test` and `expect` from `tests/e2e/helpers/test.js`. The suite tests the
  compiled build — run `npm run build` after a front-end change; `E2E_DEV_SERVER=1` tests the dev
  server, on purpose only.

References: [testing conventions](../testing/README.md).
