# Dependency updates — The FrankenPHP binary: how it is tested

Part of [Dependency updates](README.md). What the script does is in
[The FrankenPHP binary](frankenphp.md#the-frankenphp-binary).

`scripts/__tests__/update-frankenphp.test.js` runs the real script in a temporary directory, with
a `PATH` that holds nothing but the tools it needs and stand-ins for `curl`, `uname`, `date`,
`sudo` and `shasum`. No request leaves the machine. The stand-in `curl` follows a redirect only with
`-L` and fails on an HTTP error only with `--fail`, so the tests can tell which one the script passed.

`shasum` is a stand-in because a default Fedora has none: it comes with Perl, where `sha256sum`
comes with coreutils. The tests asked every machine for both, and failed 198 of 201 on Fedora,
though the script needs only one (LUMN-156). The stand-in hands `shasum -a 256 <file>` to the real
`sha256sum`, and fails on any other form — `shasum` computes SHA-1 by default, and a script that
dropped `-a 256` must be caught. The fallback is thus tested on every machine, with nothing more
than coreutils.

Two tests keep it so. One runs the suite's own sandboxes from a machine it builds without
`shasum`, so the CI, on Ubuntu where `shasum` is installed, still fails the day the harness asks for
it again. The other holds the stand-in to its one form: a stand-in that took any form passed a
script that had dropped `-a 256`, all tests green. Mutated by hand: 7 mutations of the script's
hashing, 9 of the harness, none survived — two of the harness only show on a machine that has
`shasum`, and were run with one put on the `PATH`. The mechanical pass, 236 lines deleted in turn,
left eight unnoticed, the same eight as ever: six blank lines of output, a `;;` before `esac`, and
an `exit` that `set -u` makes redundant.

Mutated as [the doctrine](../testing/doctrine.md#a-test-is-trusted-once-it-has-bitten) asks, in
two passes.

**By hand: 97 mutations, none survived.** The first round left four alive, all on the check of the
release tag. Its tests passed for the wrong reason — the fixture changed the tag and left the
download address on another version, so the address check refused first and the tag check was
never reached.

**That was not enough.** [The mechanical pass](../testing/doctrine.md#the-mechanical-pass), run the
same day, deleted each of the script's 193 lines in turn, and 36 deletions went unnoticed — an
untested `exit` after "already up to date" among them, and an error message no run could reach.
Eight remain unnoticed, each for a reason: six blank lines of output, a `;;` before `esac`, and an
`exit` that `set -u` makes redundant. The line nobody tested was also wrong: "Bundled PHP" printed
FrankenPHP's own version, having matched the end of that word. It is fixed, and tested.

**LUMN-98, the choice among releases, the same way.** The 35 cases were written from what the
script must refuse or ignore — the 2023 candidates without the pre-release flag among them, and a
binary installed early that must not be replaced by an older one. Two holes showed before any
mutation ran: no case told the age of the release installed from the latest's, and none held the
order "up to date" before "dated".

**Here the mechanical pass proves less than it seems.** The choice is one `jq` program spread over
lines: deleting one breaks its syntax, and the deletion is noticed for that reason alone. The
mutations by hand are what test it, and a first list of 29, all killed, still had four blind
spots — found by reviewing the list, not by running it:

- the "sooner" release could have been an undated one, announced as installable on 1970-01-04;
- a `draft` or `prerelease` flag written as text, `null` or absent passed for "published" — a
  release is now published only when both flags read `false`;
- the filter that says "published" was written twice, and the two copies could drift apart — it is
  written once, and the choice reads it;
- an older release whose tag is not a string made `jq` fail, and the script exit 1 without a word.

Each now has its case, seen red first. In the end, 34 mutations by hand, none survived; the
mechanical pass, 233 lines deleted in turn, left the same eight as above unnoticed.

**LUMN-161, the PHP it bundles.** 28 cases, written from what must be refused — another minor, one
that merely starts the same (`8.50` for `8.5`), a binary that names no PHP, never answers or ignores
TERM, a `.php-version` missing, unreadable or malformed, and above all a download with a wrong
checksum, which must never be run. 24 mutations by hand, none survived, besides one equivalent:
`grep` reads `[0-9]` by code point, unlike bash's `=~`, measured. The mechanical pass, 279 lines,
left the same eight. `timeout` runs its command in a group of its own: a test cut off by the sandbox
leaves it behind, as one mutation did.

**The patterns list their characters instead of using ranges.** Run from a UTF-8 locale, which is
how this script is run, bash reads `0-9` and `a-f` by collation: they matched the digits of other
scripts, and `é`. A digest or a version written that way was let through by its shape and refused
further on, so nothing was ever installed — but "refused before any download" was not true there.
The tests run the script under `en_US.UTF-8`, and fail outright on a machine where that locale
changes nothing rather than pass for no reason.
