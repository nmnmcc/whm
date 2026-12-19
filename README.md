# whm

Billing, provisioning and support for web hosting providers: one static Go
binary and one PostgreSQL database. Free software under the GNU AGPL v3.

whm is a clean-room implementation of the feature set hosting providers expect
from a billing panel (WHMCS-class), written from public documentation of
behaviour, not from anyone's code.

> **Status: under construction, developed in public.** The billing kernel,
> the database schema and the integrations are in place and tested; the web
> interface (admin area, client area, REST API) is being written now. It is
> not ready for production use.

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

## Development

The development environment is [devenv](https://devenv.sh). It provides the Go
toolchain, linters, PostgreSQL and Mailpit, pinned in `devenv.lock`.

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

3. Start PostgreSQL, Mailpit and whm. Ports are printed on start; Mailpit's web
   UI shows every e-mail the application sends.

   ```bash
   devenv up
   ```

4. Run what CI runs: git hooks, `go vet`, golangci-lint and the race-enabled
   test suite against a real database.

   ```bash
   devenv test
   ```

Other commands inside the shell:

| Command                | Does                                                 |
| ---------------------- | ---------------------------------------------------- |
| `go test ./...`        | unit and integration tests (`WHM_TEST_DATABASE_URL`) |
| `lint`                 | `go vet`, golangci-lint, govulncheck                 |
| `dist v1.2.3`          | reproducible static release archives in `dist/`      |
| `go run ./cmd/whm ...` | the program itself                                   |

Without Nix you need Go ≥ 1.26.10 and PostgreSQL ≥ 14. Set
`WHM_TEST_DATABASE_URL` to an empty database to run the integration tests.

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
| `WHM_WORKERS`      | background job workers in this process, default 10; `0` for none |

Everything else (company details, currencies, taxes, gateways, servers,
registrars, e-mail templates) is configured in the admin area and stored in
the database.

## Releases

Pushing a `v*` tag runs the test suite, builds static binaries for
linux/amd64, linux/arm64, freebsd/amd64 and darwin/arm64, attests their build
provenance and publishes them with checksums as a GitHub release.

## License

Copyright © the whm contributors.

whm is free software: you can redistribute it and/or modify it under the terms
of the GNU Affero General Public License, version 3, as published by the Free
Software Foundation. See [LICENSE](LICENSE).

If you run a modified version for users over a network, section 13 of the
license requires you to offer them its source code. The web interface links
to the source for this reason; point that link at your modified source.
