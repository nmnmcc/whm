# whm

Billing, provisioning and support for web hosting providers: one static Go
binary and one PostgreSQL database. Free software under the GNU AGPL v3.

whm is a clean-room implementation of the feature set hosting providers expect
from a billing panel (WHMCS-class), written from public documentation of
behaviour, not from anyone's code.

> **Status: complete in scope, young in use.** Everything below is implemented
> and tested, the integrations against simulated servers rather than live
> accounts. No provider has run it in production yet: try your own panel,
> registrar and payment accounts in their sandboxes first.

## What it does

- **Catalogue and orders**: products and groups, configurable options, add-ons,
  domains (register, transfer, renew), promotions, multi-currency pricing,
  cart pricing with tax, fraud review.
- **Billing**: exact integer money, gap-free invoice numbers, recurring
  invoices with proration, inclusive and exclusive tax (simple or compound),
  credit balance, late fees, refunds, upgrades and downgrades.
- **Payments**: Stripe, PayPal and bank transfer; idempotent webhooks;
  automatic charging of stored payment methods.
- **Automation**: provisioning through cPanel/WHM, DirectAdmin, Plesk and
  Proxmox VE; domains through Namecheap, NameSilo and ResellerClub;
  suspension, unsuspension and termination of overdue services; a transactional
  job queue, so nothing is sent or provisioned unless the change that caused it
  committed.
- **Support**: tickets with departments and attachments, predefined replies,
  announcements, knowledge base, network status.
- **Accounts**: clients and contacts, affiliates and commissions, staff roles
  and permissions, TOTP two-factor login, API keys, audit log, e-mail templates.
- **Interfaces**: admin area and client area in English and Simplified Chinese,
  and a JSON API that describes itself at `/api/v1`. The e-mail templates come
  in English and can be rewritten in the admin area.

## Design

- **Correctness first.** Money is `int64` minor units, and dates are civil
  dates. Every path that moves money takes the same locks in the same order.
  Payments are deduplicated by the gateway's own reference, so a retried
  webhook cannot pay twice.
- **Few moving parts.** PostgreSQL holds the data and the job
  queue ([River](https://riverqueue.com)). There is no Redis, no PHP and no
  cron file: the daily billing pass is a scheduled job.
- **Secrets stay sealed.** Gateway and server credentials are encrypted with
  AES-256-GCM under `WHM_SECRET_KEY`. Passwords are hashed with argon2id, and
  tokens are stored only as digests.
- **Plain web pages.** The interface is rendered on the server with
  [templ](https://templ.guide), works without JavaScript and runs under a
  content security policy that allows nothing from elsewhere.

## Development

The development environment is [devenv](https://devenv.sh). It provides the Go
toolchain, linters, PostgreSQL, Mailpit, and Playwright with its browsers and
fonts, pinned in `devenv.lock`.

1. Install [Nix](https://nixos.org/download) and devenv, plus
   [direnv](https://direnv.net) if you want the shell to load itself:

   ```bash
   nix profile add nixpkgs#devenv nixpkgs#direnv
   ```

2. Enter the environment, either with direnv:

   ```bash
   direnv allow
   ```

   or without it:

   ```bash
   devenv shell
   ```

3. Start PostgreSQL, Mailpit and whm. Mailpit's web UI shows every e-mail the
   application sends.

   ```bash
   devenv up
   ```

4. Run what CI runs: the git hooks (gofmt, golangci-lint, templ) and the
   race-enabled test suite against a real database and real browsers.

   ```bash
   devenv test
   ```

Inside the shell, `go`, `golangci-lint`, `govulncheck` and `goreleaser` work as
usual; `goreleaser build --snapshot --clean` builds the release binaries into
`dist/`.

Pages live in `internal/web/*.templ`. After changing one, regenerate the Go
code next to it, which is committed:

```bash
go tool templ generate -path internal/web
```

Every phrase of the interface is written in English in the source; a file in
`internal/web/locales` translates them. To add a language, copy `zh-CN.json`
under the new language's code and translate the values. The tests name every
phrase a translation lacks.

Without Nix you need Go ≥ 1.26.10 and PostgreSQL ≥ 14. Set
`WHM_TEST_DATABASE_URL` to an empty database to run the integration tests; the
browser tests run when `playwright` is on the `PATH`.

## Running

```bash
whm keygen                               # once; keep it safe, it seals stored credentials
export WHM_SECRET_KEY=...                # from keygen
export WHM_DATABASE_URL=postgres://whm@localhost/whm
export WHM_BASE_URL=https://billing.example.com
whm migrate
whm bootstrap -email admin@example.com   # prompts for the password
whm serve
```

| Variable           | Meaning                                                     |
| ------------------ | ----------------------------------------------------------- |
| `WHM_DATABASE_URL` | PostgreSQL connection string (required)                     |
| `WHM_SECRET_KEY`   | base64 32-byte key from `whm keygen` (required)             |
| `WHM_BASE_URL`     | public URL, used in links and e-mails (required)            |
| `WHM_LISTEN`       | listen address, default `:8080`                             |
| `WHM_DATA_DIR`     | ticket attachments, default `./data`                        |
| `WHM_SMTP_URL`     | `smtp://user:pass@host:587`, `smtps://...:465`; unset logs mail |
| `WHM_MAIL_FROM`    | sender address                                              |
| `WHM_TRUST_PROXY`  | `1` to honour `X-Forwarded-For` from a reverse proxy        |
| `WHM_SOURCE_URL`   | where users get the source of what you run; set it if you changed whm |
| `WHM_WORKERS`      | background job workers in this process, default 10; `0` for none |

To open tickets from e-mail, have the mail server pipe every message for a
support department to `whm receive`, for example with this line in
`/etc/aliases`:

```
support: "|/usr/local/bin/whm receive"
```

The command needs the same environment variables as `whm serve`.

Everything else (company details, currencies, taxes, gateways, servers,
registrars, e-mail templates) is configured in the admin area and stored in
the database.

## Releases

Pushing a `v*` tag runs the test suite; [GoReleaser](https://goreleaser.com)
then builds static binaries for linux/amd64, linux/arm64, freebsd/amd64 and
darwin/arm64 and publishes them with checksums as a GitHub release, with build
provenance attested.

## License

Copyright © the whm contributors.

whm is free software: you can redistribute it and/or modify it under the terms
of the GNU Affero General Public License, version 3, as published by the Free
Software Foundation. See [LICENSE](LICENSE).

Invoices in other than Western European letters use Droid Sans Fallback, which
is part of the program under the Apache License 2.0. See
[internal/pdf/font/LICENSE](internal/pdf/font/LICENSE).

If you run a modified version for users over a network, section 13 of the
license requires you to offer them its source code. The web interface links
to the source for this reason; point that link at your modified source with
`WHM_SOURCE_URL`.
