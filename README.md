# WebSystem Control

**The night shift of your hosting company.** WebSystem Control, in short `wsctl`, writes the invoices, charges the cards,
sets up the servers, renews the domains, and reminds whoever forgot. Billing, provisioning and support for web hosting
providers, as one program with one PostgreSQL database. Free software under the GNU AGPL, version 3.

**[Try it in your browser](https://nmnmcc.github.io/wsctl/demo/)** ·
[Website](https://nmnmcc.github.io/wsctl/) ·
[Manual](https://nmnmcc.github.io/wsctl/docs/) ·
[API](https://nmnmcc.github.io/wsctl/docs/api/reference/)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://nmnmcc.github.io/wsctl/pictures/en/office-dark.png">
  <img alt="What waits for the staff" src="https://nmnmcc.github.io/wsctl/pictures/en/office-light.png">
</picture>

The demo is no video and no shared server: it is all of wsctl, with PostgreSQL in WebAssembly, in your browser. Press
“30 days later” and see a month go by.

> **Complete in scope, young in use.** What is described here is implemented and tested, the connections to other systems
> against simulated ones rather than live accounts. No provider runs it in production yet. Try your own panel, registrar and
> payment accounts in their sandboxes first. Until version 0.1.0 is out, it runs only from its source.

## What it does

- **Catalog and orders.** Products with options and add-ons, domains to register, transfer and renew, promotions, prices in as
  many currencies as you like, orders that are accepted by rule or by hand.
- **Billing.** Invoices without gaps in their numbers, recurring and prorated, with taxes that are added or included;
  credit, late fees, refunds, quotes, upgrades and downgrades, documents as PDF in every script.
- **Payments.** Stripe, PayPal, Mollie, Authorize.Net, GoCardless, Alipay, WeChat Pay, UnionPay and bank transfer. Kept
  payment methods, such as cards and mandates for direct debit, are
  charged when an invoice is due.
- **Automation.** Hosting accounts at cPanel & WHM, DirectAdmin, Enhance, HestiaCP, InterWorx, Plesk and Virtualmin;
  machines at Proxmox VE, Virtualizor, SolusVM 1 and 2 and Hetzner Cloud; game servers at Pterodactyl; domains at
  Namecheap, NameSilo and ResellerClub; suspension, reactivation and termination by your rules.
- **Plugins.** Every panel, registrar and payment provider is a plugin, and others can be installed beside them, with tables
  of their own.
- **Support.** Tickets on the web and by mail, with attachments, departments, internal notes and canned replies; help
  articles, files to download, news and network status.
- **People.** Customers and the contacts that they let in, affiliates, staff with roles, two-step sign-in, API keys, and a log
  of who did what.
- **API.** What staff can do on the pages, a program can do with the same typed HTTP API.
- **Languages.** English, German, French, Brazilian Portuguese, Japanese, and Chinese in simplified and traditional
  characters. No country is the measure of the others: addresses, names, numbers and dates follow whoever reads them.

## How it is made

- **[Effect](https://effect.website) from end to end.** The server, the typed contract of the API, the pages and the browser's
  part of them are one Effect program. Failures, dependencies and the shapes of data are in the types, so that most mistakes do
  not compile.
- **The database has the last word.** What must never happen, such as an invoice that changes after it was issued or a payment
  that is booked twice, is refused by constraints and triggers in PostgreSQL, not only by the code above it.
- **Nothing is worked out twice.** An answer is given again for as long as it would come out the same. wsctl finds out
  by itself which tables it was made from, and the database says when they change, whoever changes them. [How fast that
  is](https://nmnmcc.github.io/wsctl/docs/performance/), you can measure yourself with `pnpm bench`.
- **Few moving parts.** PostgreSQL holds the data and the queue of jobs. There is no Redis and no cron.

## Running it

From version 0.1.0 on, a machine with Docker needs one file and one command. The log then has a link, which opens the page
that sets wsctl up:

```bash
curl --location --remote-name https://github.com/nmnmcc/wsctl/releases/latest/download/compose.yaml
echo WSCTL_URL=https://my.example.com > .env
docker compose up --detach
docker compose logs wsctl
```

From the source, you need Node.js 26, pnpm, PostgreSQL 18 or later, and the fonts Noto Sans and Noto Sans CJK.

```bash
git clone https://github.com/nmnmcc/wsctl && cd wsctl
pnpm install --frozen-lockfile
pnpm build

export WSCTL_SECRET_KEY=$(pnpm --silent wsctl keygen)   # keep it: without it, stored credentials are lost
export WSCTL_DATABASE_URL=postgres://wsctl@localhost/wsctl
export WSCTL_URL=http://localhost:8080                  # anywhere else it has to be https
export WSCTL_DATA_DIR=$HOME/wsctl-data
pnpm wsctl install                                      # asks for the company and the first administrator
pnpm wsctl serve                                        # staff sign in at /admin
```

[Installation](https://nmnmcc.github.io/wsctl/docs/installation/) has the rest: the service, the web server in front and
several processes. [Operating wsctl](https://nmnmcc.github.io/wsctl/docs/operating/) is about backups, updates and
watching it.

## Working on it

The development environment is [devenv](https://devenv.sh). It has Node.js, pnpm, PostgreSQL, a mailbox for tests, the fonts
and a browser, all pinned.

```bash
devenv shell        # or `direnv allow`, once
devenv up           # PostgreSQL, the mailbox, Vite, and wsctl, which starts anew whenever its source changes
devenv test         # what CI runs: format, lint, types, and the tests with a real database and a real browser
pnpm run site       # the website with its manual and its demo, in dist/site
```

[AGENTS.md](AGENTS.md) explains how the source is laid out and by which rules it is written, for people as much as for agents.

wsctl was written from public documentation of behaviour, not from anyone's code.

## License

Copyright © the wsctl contributors.

wsctl is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public
License, version 3, as published by the Free Software Foundation. See [LICENSE](LICENSE).

A plugin runs in wsctl and forms one program with it, so it is under the same license or one compatible with it, as
[Writing a plugin](docs/plugins.md#the-license) says.

If you let people use a changed wsctl over a network, section 13 of the license asks you to offer them its source. Every
page links to the source for this reason: point that link at yours with `WSCTL_SOURCE_URL`.
