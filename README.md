# whm

Billing, provisioning and support for web hosting providers: one program and one PostgreSQL database. Free software under
the GNU AGPL, version 3.

whm is a clean-room implementation of what hosting providers expect from a billing panel of the class of WHMCS. It was
written from public documentation of behaviour, not from anyone's code.

> **Status: complete in scope, young in use.** What is described here is implemented and tested, the connections to other
> systems against simulated ones rather than live accounts. No provider runs it in production yet. Try your own panel,
> registrar and payment accounts in their sandboxes first. There is no release so far.

## What it does

- **Catalogue and orders.** Products with options and add-ons, domains to register, transfer and renew, promotions, prices
  in as many currencies as you like, orders that are accepted by rule or by hand.
- **Billing.** Invoices without gaps in their numbers, recurring and prorated, with taxes that are added or included;
  credit, late fees, refunds, quotes, upgrades and downgrades, documents as PDF in every script.
- **Payments.** Stripe, PayPal and bank transfer. Stored cards are charged when an invoice is due.
- **Automation.** Accounts at cPanel & WHM, DirectAdmin, Plesk and Proxmox VE; domains at Namecheap, NameSilo and
  ResellerClub; suspension, reactivation and termination by your rules.
- **Support.** Tickets on the web and by mail, with attachments, departments, internal notes and canned replies; news,
  knowledge base and network status.
- **People.** Customers and the contacts that they let in, affiliates, staff with roles, sign-in in two steps, API keys, and
  a log of who did what.
- **API.** Whatever the pages can do, a program can do with the same typed HTTP API.

### Languages and places

Pages, mails and documents speak English, German, French, Brazilian Portuguese, Japanese, and Chinese in simplified and
traditional characters. Operators write their own texts, such as names of products, in as many of them as they want.

No country is the measure of the others. An address has the parts that its country uses, a name is one field that everyone
fills in as they write it, numbers and dates follow the reader, money keeps the decimals of its currency, and moments have a
time zone. [GLOSSARY.md](GLOSSARY.md) has the words that the translations share.

## How it is made

- **[Effect](https://effect.website) from end to end.** The server, the typed contract of the API, the pages and the browser's
  part of them are one Effect program. Failures, dependencies and the shapes of data are in the types, so that most mistakes do
  not compile.
- **One description of everything.** The schema that checks a request at the server also checks the form in the browser,
  describes the API and gives the client its types.
- **The database has the last word.** What must never happen, such as an invoice that changes after it was issued or a payment
  that is booked twice, is refused by constraints and triggers in PostgreSQL, not only by the code above it.
- **Exact money.** Amounts are whole numbers of the smallest unit of a currency. Each tax is rounded once.
- **Few moving parts.** PostgreSQL holds the data and the queue of jobs. There is no Redis and no cron. A mail is sent and a
  server is called only if the change that asks for it was committed.
- **Secrets stay sealed.** Credentials are encrypted with AES-256-GCM, passwords are hashed with argon2id, and of tokens only
  digests are stored.
- **Nothing is worked out twice.** An answer is given again for as long as it would come out the same. whm finds out by itself
  which tables it was made from, and the database says when they change, whoever changes them.
- **Pages that are there at once.** They are rendered at the server and continued in the browser, under a content security
  policy that allows nothing from elsewhere.

## Running it

You need Node.js 26, pnpm, PostgreSQL 18 or later (IDs are UUIDs of version 7, which older versions do not make), and the
fonts Noto Sans and Noto Sans CJK for documents, which distributions have as `fonts-noto-core` and `fonts-noto-cjk` or under
similar names.

```bash
git clone https://github.com/nmnmcc/whm && cd whm
pnpm install --frozen-lockfile
pnpm build

export WHM_SECRET_KEY=$(pnpm --silent whm keygen)   # once; without it the stored credentials are lost, so keep it safe
export WHM_DATABASE_URL=postgres://whm@localhost/whm
export WHM_URL=https://my.example.com
export WHM_DATA_DIR=/var/lib/whm
pnpm whm install                                    # asks for the company and the first administrator
pnpm whm serve
```

whm listens on `127.0.0.1:8080`. Put a web server with a certificate in front of it: it refuses a `WHM_URL` without HTTPS,
except on the same machine, as passwords and sessions would cross the network in the open. Staff sign in at `/admin`.

| Variable                             | Meaning                                                                                       |
| ------------------------------------ | --------------------------------------------------------------------------------------------- |
| `WHM_DATABASE_URL`                   | The database. Required                                                                        |
| `WHM_SECRET_KEY`                     | Seals credentials. Required. Several, separated by commas, replace a key: the first one seals |
| `WHM_URL`                            | The public address, such as `https://example.com/billing`. Required                           |
| `WHM_DATA_DIR`                       | Where attachments are stored. Required                                                        |
| `WHM_HOST`, `WHM_PORT`               | Where to listen. `127.0.0.1` and `8080` without them                                          |
| `WHM_TRUSTED_PROXIES`                | Networks of the proxies in front, such as `10.0.0.0/8`. Only they say for whom they ask       |
| `WHM_DATABASE_CONNECTIONS`           | The most connections to the database, 20 without it                                           |
| `WHM_SMTP_HOST`                      | The mail server. Without it mails are written to the log instead                              |
| `WHM_SMTP_PORT`                      | Its port, if it is not the usual one                                                          |
| `WHM_SMTP_TLS`                       | `starttls` (without it), `implicit` or `none`                                                 |
| `WHM_SMTP_USER`, `WHM_SMTP_PASSWORD` | How to sign in there                                                                          |
| `WHM_MAIL_FROM`                      | The sender. Required with `WHM_SMTP_HOST`                                                     |
| `WHM_FONTS`                          | Where the fonts are, `/usr/share/fonts` without it                                            |
| `WHM_SOURCE_URL`                     | Where the source of your whm is, if you changed it                                            |

Everything else, from taxes to payment providers, is set up at `/admin`.

**More than one core.** A process of whm uses one. Start as many as you need, each with a `WHM_PORT` of its own and otherwise the
same variables, and let the web server share the requests among them, always the same process for the same visitor. What they
must agree on is in the database, and each takes its part of the work in the background. Only the limits on how often someone
may try something are counted by each for itself. Each also opens up to `WHM_DATABASE_CONNECTIONS` connections, and on several
machines they need one common `WHM_DATA_DIR`.

**Watching it.** The log has one line for each event. With the usual variables of [OpenTelemetry](https://opentelemetry.io) whm
also sends traces, metrics and logs to a collector, over HTTP and in protobuf:

```bash
export OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
export OTEL_TRACES_EXPORTER=otlp OTEL_METRICS_EXPORTER=otlp OTEL_LOGS_EXPORTER=otlp   # or only some of them
```

A trace follows a request through pages, operations and queries, and a job to the panel or registrar that it calls. The metrics:

| Metric                         | What it tells                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------ |
| `http.server.request.duration` | How long requests take, by method and status                                               |
| `whm.job.duration`             | How long jobs take, by kind and by whether they were done, will be tried again or given up |
| `whm.call.duration`            | How long panels, registrars and payment providers take, by host and whether they answered  |
| `whm.answers`                  | How many answers were made, and how many could be given again                              |
| `whm.change.checks`            | How often the database was asked what has changed                                          |

Queries are sent without their values, addresses without what is behind the question mark, and no cookies or keys at all. The
addresses of visitors and the IDs in paths are sent, so the collector holds personal data.

**Updates.** Stop whm, fetch the new source, then `pnpm install --frozen-lockfile && pnpm build && pnpm whm migrate`, and start
it again. **Backups** are a dump of the database, the directory `WHM_DATA_DIR`, and the key.

**Tickets by mail.** Let the mail server hand every message for a support department to `whm receive`, with the same variables as
`whm serve` has. With Postfix, for example, a script that sets them and calls it can stand in `/etc/aliases`:

```
support: "|/usr/local/bin/whm-receive"
```

The exit code tells the mail server whether to give a message back to its sender or to try again later.

**Locked out?** `pnpm whm recover ada@example.com` lets an administrator back in who has lost the password or the authenticator.

### Other systems

- **Stripe** and **PayPal** tell whm what happened to a payment at `<WHM_URL>/api/gateways/stripe/notifications` and
  `<WHM_URL>/api/gateways/paypal/notifications`. The form of each provider at `/admin/gateways` lists the events to switch on.
- **PayPal** refuses an invoice number that it has seen before. Two installations on one account need different prefixes for
  their invoices.
- **Proxmox VE** has no names for accounts, so whm marks its guests with the tag `whm-<ID of the service>`. Leave it there. If
  making a guest fails for good, look for one that was left behind.
- **Namecheap** gives out no codes for transfers through its API, and **NameSilo** sends them to the registrant by mail.
- **ResellerClub** needs more about the registrant for some countries than whm asks for. Those domains are registered by hand.

## Working on it

The development environment is [devenv](https://devenv.sh). It has Node.js, pnpm, PostgreSQL, a mailbox for tests, the fonts
and a browser, all pinned.

```bash
nix profile add nixpkgs#devenv
devenv shell        # or `direnv allow`, once
devenv up           # PostgreSQL, the mailbox, Vite, and whm, which starts anew whenever its source changes
devenv test         # what CI runs: format, lint, types, and the tests with a real database and a real browser
```

`pnpm check` and `pnpm test` run the two halves of the latter by themselves. `node test/browser/sample.ts http://localhost:8080`
fills an installation with something to look at. [AGENTS.md](AGENTS.md) explains how the source is laid out and by which rules it
is written, for people as much as for agents.

## License

Copyright © the whm contributors.

whm is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License,
version 3, as published by the Free Software Foundation. See [LICENSE](LICENSE).

If you let people use a changed whm over a network, section 13 of the license asks you to offer them its source. Every page
links to the source for this reason: point that link at yours with `WHM_SOURCE_URL`.
