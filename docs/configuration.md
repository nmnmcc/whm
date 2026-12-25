---
title: Configuration
description: Every environment variable of wsctl with its default, and how to replace the key that seals your credentials.
order: 3
---

Only what wsctl needs to start is in environment variables. Everything else, from taxes to payment providers, is set up
on the pages at `/admin`. A change of a variable counts after the next start. [`doctor`](installation.md#check-it) says at
once which of them are missing or cannot be used, and never shows what is in them.

## Variables that are required

| Variable             | Meaning                                                                                                                                                                                                |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `WSCTL_DATABASE_URL` | The database, such as `postgres://wsctl:secret@db.example.com/wsctl`                                                                                                                                   |
| `WSCTL_SECRET_KEY`   | Seals the credentials that wsctl stores. One key or several, separated by commas. [More below](#the-secret-key)                                                                                        |
| `WSCTL_URL`          | The public address, such as `https://my.example.com` or `https://example.com/billing`                                                                                                                  |
| `WSCTL_DATA_DIR`     | The directory for attachments, downloads and pictures that are not in [buckets](operating.md#where-files-are-kept). wsctl makes [more in it](#the-directory-of-data), which only its own user can read |

For a socket, the address of the database names the directory of the socket and the user:
`postgres:///wsctl?host=/var/run/postgresql&user=wsctl`.

`WSCTL_URL` has to begin with `https://`, as passwords and sessions would cross the network in the open otherwise. Only
`localhost`, `127.0.0.1` and `[::1]` may go without. All links in mails begin with this address, and a browser may only send
forms from it.

### The directory of data

| In `WSCTL_DATA_DIR` | What it is                                                                                                                             |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `attachments`       | The files, each under a name that says nothing                                                                                         |
| `backups`           | What was there before each of the last [updates](operating.md#go-back)                                                                 |
| `builds`            | The scripts and styles of the last versions, for pages that are still open                                                             |
| `plugins`           | The [plugins](#plugins) from npm                                                                                                       |
| `secret-key`        | Only with [Docker](installation.md#where-everything-is): the key, unless `WSCTL_SECRET_KEY` is set. It belongs apart from every backup |

A backup needs `attachments` and nothing else of it.

## Where it listens

| Variable                | Without it  | Meaning                                                                                                      |
| ----------------------- | ----------- | ------------------------------------------------------------------------------------------------------------ |
| `WSCTL_HOST`            | `127.0.0.1` | The address to listen on                                                                                     |
| `WSCTL_PORT`            | `8080`      | The port to listen on                                                                                        |
| `WSCTL_TRUSTED_PROXIES` | none        | The networks of the web servers in front, such as `127.0.0.1/32,10.0.0.0/8`. Only they say for whom they ask |

Each network needs its length: `127.0.0.1/32`, not `127.0.0.1`. From a web server that is listed here, wsctl takes the
address of the visitor from the header `X-Forwarded-For`.

## The database

| Variable                     | Without it | Meaning                                                                              |
| ---------------------------- | ---------- | ------------------------------------------------------------------------------------ |
| `WSCTL_DATABASE_CONNECTIONS` | `20`       | The most connections to the database that one process opens for itself, two at least |

One of them hears of what others change. Each process opens up to two more, with which it counts [attempts to sign in](security.md#limits) and what else has a limit.
`max_connections` of PostgreSQL has to be enough for all processes together.

## Mail

| Variable              | Without it                                               | Meaning                                                           |
| --------------------- | -------------------------------------------------------- | ----------------------------------------------------------------- |
| `WSCTL_SMTP_HOST`     | mails are written to the log and not sent                | The mail server                                                   |
| `WSCTL_SMTP_TLS`      | `starttls`                                               | `starttls`, `implicit` (encrypted from the first byte) or `none`  |
| `WSCTL_SMTP_PORT`     | 587 with `starttls`, 465 with `implicit`, 25 with `none` | The port of the mail server                                       |
| `WSCTL_SMTP_USER`     | no sign-in                                               | The user at the mail server                                       |
| `WSCTL_SMTP_PASSWORD` | no sign-in                                               | Its password. wsctl signs in only if both are there               |
| `WSCTL_MAIL_FROM`     |                                                          | The address that mails come from. Required with `WSCTL_SMTP_HOST` |

With `starttls`, wsctl does not send over a connection that the server cannot encrypt.

You need none of these if wsctl sends through a [mail account](mail.md#mail-accounts) that is entered on the pages. Such
an account takes precedence.

## Where notifications and plugins may go

| Variable                   | Without it | Meaning                                                                                                          |
| -------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------- |
| `WSCTL_REACHABLE_NETWORKS` | none       | Networks of your own that [notifications](notifications.md) and plugins may go to as well, such as `10.0.5.0/24` |

Whoever may edit notifications chooses where they go. Without this variable they go to the internet only, and only with
`https://`. For the networks that you list here, `http://` is allowed too. List no more than the machine that has to be reached,
as `10.0.5.17/32`: whatever answers there can be asked by everybody who may edit notifications. The
[plugins](plugins.md#what-a-plugin-may-use) go to the same places, and no further.

## Documents and the source

| Variable           | Without it              | Meaning                                                                                      |
| ------------------ | ----------------------- | -------------------------------------------------------------------------------------------- |
| `WSCTL_FONTS`      | `/usr/share/fonts`      | The directory with Noto Sans and Noto Sans CJK. wsctl also looks in the directories below it |
| `WSCTL_SOURCE_URL` | the repository of wsctl | Where the source of your wsctl is. Every page links to it                                    |

If you change wsctl and let people use it over a network, the license asks you to offer them your source. Point
`WSCTL_SOURCE_URL` at it.

For documents wsctl needs `NotoSans-Regular.ttf` and `NotoSansCJK-Regular.ttc`. The edition of Noto Sans CJK with
variable weights does not do. The other fonts of the family are used if they are there, for names in scripts such as
Arabic or Thai.

## Plugins

| Variable        | Without it                    | Meaning                                                                                                              |
| --------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `WSCTL_PLUGINS` | the plugins that come with it | Other plugins to load, separated by commas: npm packages with a version or a range, or absolute paths of directories |

`wsctl plugins install` installs the npm packages into `plugins` in `WSCTL_DATA_DIR`. [Writing a
plugin](plugins.md#installing-one) says how plugins are installed, and what to trust.

## Watching it

wsctl sends traces, metrics and logs to a collector of [OpenTelemetry](https://opentelemetry.io) if you ask for them:

| Variable                      | Meaning                                        |
| ----------------------------- | ---------------------------------------------- |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | The collector, such as `http://localhost:4318` |
| `OTEL_TRACES_EXPORTER`        | `otlp` sends traces                            |
| `OTEL_METRICS_EXPORTER`       | `otlp` sends metrics                           |
| `OTEL_LOGS_EXPORTER`          | `otlp` sends the log                           |

[Operating wsctl](operating.md#watching-it) says what is in them.

## Only for the installation

`WSCTL_ADMIN_PASSWORD` gives `wsctl install` the password of the first administrator, so that it does not ask. Nothing
else reads it.

`WSCTL_IMPORT_IDENTIFIER`, `WSCTL_IMPORT_SECRET` and `WSCTL_IMPORT_ACCESS_KEY` let `wsctl import whmcs` into [the system that it
reads](moving-in.md#from-a-whmcs). Nothing else reads them.

## The secret key

`WSCTL_SECRET_KEY` seals, with AES-256-GCM, what wsctl has to be able to read again:

- what wsctl signs in with at panels, registrars, payment providers, mail accounts and buckets, and its key for the SFTP
  server of the [backups](operating.md#backups-by-wsctl),
- where notifications lead, and the secrets that they are signed with,
- the passwords of services at their panels,
- transfer codes of domains,
- the tokens of kept payment methods,
- the keys in the links with which guests read their tickets,
- jobs that wait or have failed, as the mails among them may have a link that lets someone in,
- the secrets of authenticators for two-step sign-in, and the PINs that people say on the phone,
- what wsctl shows the services with which customers sign in, and the key with which it signs for your own applications,
- the customer and the address in the links to unsubscribe, at the end of mails with news.

It also makes the marks by which wsctl knows that an administrator [answers a mail](mail.md#staff-answer-by-mail) it has
sent, and the [link](installation.md#with-docker) with which it is set up.

The passwords of people are not among them. Of those wsctl only keeps a hash, for which it needs no key.

A key is 32 random bytes in Base64. Make one with:

```bash
node src/main.ts keygen
```

**If the key is lost**, what it sealed is lost. You would enter the credentials of panels, registrars, payment providers,
mail accounts and buckets and the destinations of notifications anew, make a new key for the backups, set new passwords
for services, and remove two-step sign-in from everyone who has an authenticator. Invoices and everything else, passkeys
too, are not affected. Keep the key apart from the backups of the database: whoever has both has everything.

### Replace the key

Make a new key and put it **before** the old one:

```ini
WSCTL_SECRET_KEY="new key,old key"
```

After a restart, wsctl seals with the first key and opens with all of them. What was sealed before stays as it is until
it is saved anew: the secret of a server or a mail account when you enter it again in its form, the settings of a
registrar or a payment provider when you save them, the secret key of a bucket when you enter it again, the key for the
backups when you make a new one, a notification when you send it elsewhere and make a new secret, the password of a
service when it is changed, an authenticator when someone sets it up again. No command does this for everything at once.

So keep the old key in the list for as long as anything is sealed with it. Without it, a job that waits cannot be done, one
that has failed can be dismissed but not tried again, and guests can neither read their tickets nor get mails about them.
The links to unsubscribe in old mails stop working too. This query counts what each key has sealed, apart from the
settings of registrars and payment providers, the key for your own applications, and the jobs that wait:

```sql
select left(encode(sealed, 'hex'), 8) as key, count(*)
from (
  select secret from servers
  union all select secret from mail_accounts
  union all select "grant" from mail_accounts
  union all select password from services
  union all select destination from hooks
  union all select secret from hooks
  union all select former_secret from hooks
  union all select secret from identity_providers
  union all select auth_code from domains
  union all select totp_secret from admins
  union all select totp_secret from users
  union all select phone_pin from users
  union all select access_key from tickets
  union all select access_key from ticket_aliases
  union all select secret_key from stores
  union all select private_key from backup_plan
  union all select token from pay_methods
  union all select job from failures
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
