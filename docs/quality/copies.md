# Quality tooling — Code written twice

Part of [Quality tooling](README.md). The rule is in `CLAUDE.md`; this is the check that comes with it (LUMN-248).

`npm run lint:copies` runs [jscpd](https://github.com/kucherenko/jscpd) on the code of the site and of the
scripts: PHP, Blade, Vue, JavaScript, SCSS, shell. It is a step of `check:full` and of the CI. A new copy
fails it, and both places are named. It takes less than a second.

## What to do when it refuses

Regroup the two, and run it again. When it is not a copy — see below — record it in the list, and say why in
the pull request.

## The forms a copy takes

Knowing the rule did not prevent the three copies of 2026-12-28. Each form was met here, and most escape the tool:

| What is written twice | Met here                                                                             | Where it goes                      |
| --------------------- | ------------------------------------------------------------------------------------ | ---------------------------------- |
| a rule                | the refusal after too many wrong codes, in both two-factor forms                     | one method, or a service           |
| a sequence            | price, run, write down what is owed: once for the files, once for the CMS            | one class both call (`PlanRunner`) |
| a question            | "is code written here, or do visitors come?", asked by two guards in their own words | one method with a name             |
| a value               | a delay, a path, a list of environments                                              | a constant, or the configuration   |
| a helper of a test    | the temporary directory of 23 suites, each with its own cleaning                     | `tests/Concerns/`, `support/`      |
| a piece of a view     | the field for the code, on both two-factor pages                                     | a Blade component                  |

**What is not a copy**: two pieces that look alike and change for different reasons. Two form requests both name
an address; the day one accepts something else, the other must not follow. Ask what would happen if only one of
the two were corrected: a defect left behind, it is a copy; nothing, it is not.

## The copies the project still holds

There were 52 on the day the check came, 44 once the ticket had regrouped its own. `.jscpd-baseline.json`
lists them, as fingerprints; `npx jscpd` shows them in full. The list is kept exact by `copies.test.js`:

- **A copy regrouped leaves it**: `npx jscpd --baseline .jscpd-baseline.json --update-baseline`, then lower
  `KNOWN_COPIES` in the test.
- **Adding one is the same command, and a number that goes up**: a decision, that shows in the review.

## The settings, and what decided them

Measured on 2026-12-28 and 29, in `.jscpd.json`:

| Setting                       | Why                                                                                                                                                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 35 tokens, 5 lines            | at 50, it does not see the functions `deploy.sh` and `rollback.sh` share                                                                                                                                                        |
| `similarity` 0.75             | compares the shape of functions: a method copied, renamed, then given a line of its own is still seen. At 0.85 it is not; at 0.7, constructors begin to look alike. Not in shell, nor in Blade                                  |
| `ignorePattern`               | the `use` lines at the head of a class are the same everywhere: nearly a third of what was found                                                                                                                                |
| tests left out, for now       | at 35 tokens they give more than a hundred copies, most of them on purpose. At 100 they give 21, of which 17 are the same two helpers, in the tests of the smoke probes: once those are regrouped, the tests can be watched too |
| migrations, drawings left out | nobody edits a migration that has run; two favicons share their shape                                                                                                                                                           |
| `config/` left out            | settings, most of them Laravel's own                                                                                                                                                                                            |

## What it does not see

**It is a net against copy and paste, not a proof.** On 2026-12-28 three pieces had been copied the same day:
it would have caught none of them. Two had been rewritten another way, the third sat in a string.

- the same rule written another way, or in another language;
- anything in a test, for now: `temporary.test.js` watches one case, the directories a suite makes for itself;
- a value repeated: a delay, a path, a list of environments.

Two other checks were measured on 2026-12-29 and set aside. Functions of the same signature: 233 of the 335
methods of `app/`. Private methods of the same name in several classes: five groups, one of them a copy, which
jscpd already sees; and renaming is enough to silence it. The rule and the review stay what holds.
