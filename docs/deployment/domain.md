# Deployment — The domain

Part of [Deployment](README.md).

## The switch

**Only the address of the site changes.** The nameservers stay one.com's, and no record of the mail moves: the way back is
then a few minutes long (decided on 2026-12-26). Planned for Sunday 2027-01-03, in the morning (LUMN-96).

Where things stand before it: `cardascia-it.org` resolves to one.com, whose two « web relays », one for the bare domain and
one for `www`, redirect to the previous site. A deep link loses its path on the way.

### The day before

- [ ] The version to open with is in production, its probes are green, and the whole site has been looked at:
  [Cutting a version](versions.md).
- [ ] Note the records to put back, and lower how long they are kept (3600 seconds) to 600, if the panel of one.com allows it:

```bash
for name in cardascia-it.org www.cardascia-it.org; do dig +noall +answer A "$name"; dig +noall +answer AAAA "$name"; done
```

- [ ] Nothing more is merged into `main` until the switch is over.

### The morning

**1. The registry holds no `DS`.** With one, no certificate would be issued. It was withdrawn on 2026-12-19; the answer must
be empty:

```bash
dig +short DS cardascia-it.org
```

**2. Keep the records of the mail**, as each server of one.com gives them, to compare afterwards:

```bash
mail_records() { for server in ns01.one.com ns02.one.com; do for record in "MX @" "TXT @" "TXT alwaysdata._domainkey" "TXT _dmarc"; do
  set -- $record; name=${2/@/}; dig +short "@$server" "$1" "${name:+$name.}cardascia-it.org" | sort | sed "s/^/$server $1 $2 /"; done; done; }
mail_records > before.txt; wc -l before.txt      # not empty, and as many lines for each server
```

**3. alwaysdata**, *Web → Sites*: add `cardascia-it.org` and `www.cardascia-it.org` to the addresses of the production site.
Before the domain points there: an address the host does not know would answer with the page of somebody else.

**4. one.com**: remove the two web relays, then set an `A` and an `AAAA` for the bare domain and for `www`. Their values are
those of the server, in the panel of alwaysdata. Never press « Reset the DNS records »: it would take the mail with it.

**5. Wait for both servers to agree**, then for the certificate. The two have been seen to differ for seven minutes. alwaysdata
issues it by itself once the name leads to it; it cannot exist earlier.

```bash
for server in ns01.one.com ns02.one.com 1.1.1.1; do dig +short "@$server" A cardascia-it.org; done
curl -sSI https://cardascia-it.org | head -1     # an error of certificate until it is issued
```

**6. Force HTTPS** in the panel, once the certificate is there and not before.

**7. The site learns its address**, in `~/lumina/prod/shared/.env`:

```dotenv
APP_URL=https://cardascia-it.org
SESSION_DOMAIN=cardascia-it.org
```

```bash
# On the server: the file is frozen in the release in service until this
cd ~/lumina/prod/current; and php artisan config:cache
```

**8. Remove the password**: the two `<Location>` blocks of the production site, in its *Apache directives*. Preprod keeps its own.

**9. Ask from the outside**, with the commit of the version:

```bash
php artisan deploy:smoke --url=https://cardascia-it.org --expect-release="$(git rev-parse '2027.01.0^{commit}')"
```

**10. The mail has not moved**: `mail_records | diff before.txt - && echo unchanged`. Then a message to `contact@`, and one from
it: what leaves passes SPF, DKIM and DMARC.

**11. The probes of GitHub** take the address, and lose the password: [the day the domain moves](production.md#setting-it-up).

### The way back

Put the noted records back at one.com, and the two relays. Nothing else: the previous site is still there until it is
withdrawn. It takes as long as the records are kept — up to an hour if their duration could not be lowered.

**When to go back**: the certificate is still not there two hours after both servers agree, or a probe is red and its cause
is not understood. The switch is then done again another evening. What does not come back from a mistake is the mail: stop at
step 10 if it differs.

### After the switch

- **The previous site is withdrawn before 2027-01-07**: the host charges for the old PHP it runs on after that day. Its files
  go, and the default address only redirects to the domain. If the domain could not move, it is stopped all the same.
- **The provisional address goes**: the record of `prod.cardascia-it.org` is removed at one.com, then the address is taken off the
  site. Left there, it would serve the same site a second time, without a password, and nobody could sign in on it.
- **The preview of a shared link** is looked at: `https://cardascia-it.org/fr` in LinkedIn's Post Inspector, without
  publishing. No network could read it behind the password.
- **The duration of HSTS** stays one day, until every subdomain is known to answer over HTTPS:
  [Security headers](server.md#security-headers-set-by-the-application).

## The domain and its mail

`cardascia-it.org` is registered at one.com (reseller of Ascio Technologies) until **2027-02-26**,
and its nameservers are still one.com's. Its **mail lives at alwaysdata** since 2026-11-07
(LUMN-95): the site and the mail at one provider, simpler to hold — and an outage or a suspension
of the account takes both at once, which is accepted.

| Mailbox | Notes |
|---|---|
| `contact@cardascia-it.org` | The site's public address, and `MAIL_FROM_ADDRESS` |
| one personal mailbox | Not named here: this repository is public |

Both were imported from one.com by IMAP (*Emails → Addresses → Modify*, server `imap.one.com:993`).
The catch-all one.com delivered to `noreply@` was **not** recreated: the application sends no mail
(`MAIL_MAILER=log`), and a catch-all mostly collects spam. No mail reached one.com after the MX
moved — checked by hand once the old MX's two-hour TTL had run out.

**The records the zone carries**, in one.com's zone. The switch of the site touches none of them. They are to be carried into
alwaysdata's **before** the nameservers move (LUMN-107), checked with `dig` against the new servers:

| Type | Name | Value |
|---|---|---|
| `MX` | `@` | `10 mx1.alwaysdata.com`, `20 mx2.alwaysdata.com` |
| `TXT` | `@` | `v=spf1 include:_spf.alwaysdata.com ~all` |
| `TXT` | `alwaysdata._domainkey` | `v=DKIM1; k=rsa; p=…` — the key from the alwaysdata panel |
| `TXT` | `_dmarc` | `v=DMARC1; p=none; rua=mailto:<an address outside the domain>` |

A message sent from `contact@` passed SPF, DKIM and DMARC at Gmail on 2026-11-07. Three traps met
on the way:

- **The DKIM key is not published as the panel shows it.** The panel gives a PEM block; the record
  wants its base64 alone, after `v=DKIM1; k=rsa; p=`, under the name `<selector>._domainkey`. The
  selector is `alwaysdata` — it is the `s=` of the `DKIM-Signature` header on a sent message.
- **one.com's two nameservers disagreed for seven and a half minutes** after a change, while
  announcing the same SOA serial: the zone's refresh time says nothing about how long that lasts.
  Query both before concluding.
- **The webmail (Roundcube) writes the sender's own IP address** into every message it sends. A mail
  client sending through alwaysdata's SMTP does not.

**Two rules that outlive the move:**

- **Every account's contact address lives outside the domain** — alwaysdata, one.com, the domain's
  registrant. An address on `cardascia-it.org` cannot receive the warning that the domain or the
  account is about to be lost. They were moved on 2026-11-07; alwaysdata's invoices used to arrive
  on the domain it hosts.
- **The domain is transferred before one.com is cancelled.** At one.com the domain is part of the
  package: ending the package ends the registration. The transfer takes six to eight days and must
  land before 2027-02-26; it moves the nameservers too: LUMN-107, after the opening.
