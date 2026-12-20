---
title: Configuration
description: Every environment variable of whm with its default, and how to replace the key that seals your credentials.
order: 3
---

Only what whm needs to start is in environment variables. Everything else, from taxes to payment providers, is set up on the
pages at `/admin`. A change of a variable counts after the next start.

## Variables that are required

| Variable           | Meaning                                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------------------------- |
| `WHM_DATABASE_URL` | The database, such as `postgres://whm:secret@db.example.com/whm`                                              |
| `WHM_SECRET_KEY`   | Seals the credentials that whm stores. One key or several, separated by commas. [More below](#the-secret-key) |
| `WHM_URL`          | The public address, such as `https://my.example.com` or `https://example.com/billing`                         |
| `WHM_DATA_DIR`     | The directory for the attachments of tickets. whm makes `attachments` in it, which only its own user can read |

For a socket, the address of the database names the directory of the socket and the user:
`postgres:///whm?host=/var/run/postgresql&user=whm`.

`WHM_URL` has to begin with `https://`, as passwords and sessions would cross the network in the open otherwise. Only
`localhost`, `127.0.0.1` and `[::1]` may go without. All links in mails begin with this address, and a browser may only send
forms from it.

## Where it listens

| Variable              | Without it  | Meaning                                                                                                      |
| --------------------- | ----------- | ------------------------------------------------------------------------------------------------------------ |
| `WHM_HOST`            | `127.0.0.1` | The address to listen on                                                                                     |
| `WHM_PORT`            | `8080`      | The port to listen on                                                                                        |
| `WHM_TRUSTED_PROXIES` | none        | The networks of the web servers in front, such as `127.0.0.1/32,10.0.0.0/8`. Only they say for whom they ask |

Each network needs its length: `127.0.0.1/32`, not `127.0.0.1`. From a web server that is listed here, whm takes the address
of the visitor from the header `X-Forwarded-For`.

## The database

| Variable                   | Without it | Meaning                                                                |
| -------------------------- | ---------- | ---------------------------------------------------------------------- |
| `WHM_DATABASE_CONNECTIONS` | `20`       | The most connections to the database that one process opens for itself |

`max_connections` of PostgreSQL has to be enough for all processes together.

## Mail

| Variable            | Without it                                               | Meaning                                                          |
| ------------------- | -------------------------------------------------------- | ---------------------------------------------------------------- |
| `WHM_SMTP_HOST`     | mails are written to the log and not sent                | The mail server                                                  |
| `WHM_SMTP_TLS`      | `starttls`                                               | `starttls`, `implicit` (encrypted from the first byte) or `none` |
| `WHM_SMTP_PORT`     | 587 with `starttls`, 465 with `implicit`, 25 with `none` | The port of the mail server                                      |
| `WHM_SMTP_USER`     | no sign-in                                               | The user at the mail server                                      |
| `WHM_SMTP_PASSWORD` | no sign-in                                               | Its password. whm signs in only if both are there                |
| `WHM_MAIL_FROM`     |                                                          | The address that mails come from. Required with `WHM_SMTP_HOST`  |

With `starttls`, whm does not send over a connection that the server cannot encrypt.

You need none of these if whm sends through a [mail account](mail.md#mail-accounts) that is entered on the pages. Such an
account takes precedence.

## Where notifications may lead

| Variable            | Without it | Meaning                                                                                              |
| ------------------- | ---------- | ---------------------------------------------------------------------------------------------------- |
| `WHM_HOOK_NETWORKS` | none       | Networks of your own that [notifications](notifications.md) may go to as well, such as `10.0.5.0/24` |

Whoever may edit notifications chooses where they go. Without this variable they go to the internet only, and only with
`https://`. For the networks that you list here, `http://` is allowed too. List no more than the machine that has to be reached,
as `10.0.5.17/32`: whatever answers there can be asked by everybody who may edit notifications.

## Documents and the source

| Variable         | Without it            | Meaning                                                                                    |
| ---------------- | --------------------- | ------------------------------------------------------------------------------------------ |
| `WHM_FONTS`      | `/usr/share/fonts`    | The directory with Noto Sans and Noto Sans CJK. whm also looks in the directories below it |
| `WHM_SOURCE_URL` | the repository of whm | Where the source of your whm is. Every page links to it                                    |

If you change whm and let people use it over a network, the license asks you to offer them your source. Point
`WHM_SOURCE_URL` at it.

For documents whm needs `NotoSans-Regular.ttf` and `NotoSansCJK-Regular.ttc`. The edition of Noto Sans CJK with variable
weights does not do. The other fonts of the family are used if they are there, for names in scripts such as Arabic or Thai.

## Watching it

whm sends traces, metrics and logs to a collector of [OpenTelemetry](https://opentelemetry.io) if you ask for them:

| Variable                      | Meaning                                        |
| ----------------------------- | ---------------------------------------------- |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | The collector, such as `http://localhost:4318` |
| `OTEL_TRACES_EXPORTER`        | `otlp` sends traces                            |
| `OTEL_METRICS_EXPORTER`       | `otlp` sends metrics                           |
| `OTEL_LOGS_EXPORTER`          | `otlp` sends the log                           |

[Operating whm](operating.md#watching-it) says what is in them.

## Only for the installation

`WHM_ADMIN_PASSWORD` gives `whm install` the password of the first administrator, so that it does not ask. Nothing else reads
it.

## The secret key

`WHM_SECRET_KEY` seals, with AES-256-GCM, what whm has to be able to read again:

- what whm signs in with at panels, registrars, payment providers and mail accounts,
- where notifications lead, and the secrets that they are signed with,
- the passwords of services at their panels,
- transfer codes of domains,
- the secrets of authenticators for two-step sign-in,
- the customer in the links to unsubscribe, at the end of mails with news.

It also makes the marks by which whm knows that an administrator [answers a mail](mail.md#staff-answer-by-mail) it has sent.

The passwords of people are not among them. Of those whm only keeps a hash, for which it needs no key.

A key is 32 random bytes in Base64. Make one with:

```bash
node src/main.ts keygen
```

**If the key is lost**, what it sealed is lost. You would enter the credentials of panels, registrars, payment providers and
mail accounts and the destinations of notifications anew, set new passwords for services, and remove two-step sign-in from
everyone who uses it. Invoices and everything else are not affected. Keep the key apart from the backups of the database: whoever
has both has everything.

### Replace the key

Make a new key and put it **before** the old one:

```ini
WHM_SECRET_KEY="new key,old key"
```

After a restart, whm seals with the first key and opens with all of them. What was sealed before stays as it is until it is
saved anew: the secret of a server or a mail account when you enter it again in its form, the settings of a registrar or a
payment provider when you save them, a notification when you send it elsewhere and make a new secret, the password of a service
when it is changed, two-step sign-in when someone sets it up again. No command does this for everything at once.

So keep the old key in the list for as long as anything is sealed with it. Without it, links to unsubscribe in old mails stop
working too. This query counts what each key has sealed, apart from the settings of registrars and payment providers:

```sql
select left(encode(sealed, 'hex'), 8) as key, count(*)
from (
  select secret from servers
  union all select secret from mail_accounts
  union all select "grant" from mail_accounts
  union all select password from services
  union all select destination from hooks
  union all select secret from hooks
  union all select auth_code from domains
  union all select totp_secret from admins
  union all select totp_secret from customers
  union all select totp_secret from contacts
) as secrets (sealed)
where sealed is not null
group by 1;
```

The name of a key is the beginning of its SHA-256 digest:

```bash
printf %s "$KEY" | base64 -d | sha256sum | cut -c1-8
```

If the old key got into the wrong hands, replacing it is not enough, as whoever has it may have read your credentials. Change
the credentials themselves at each panel, registrar and payment provider.
