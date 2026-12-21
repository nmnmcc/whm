---
title: Operating wsctl
description: What wsctl does each day, how to watch, update, back up and restore it, and what to do when something has failed.
order: 11
---

## The daily work

Once a day, from the **Hour of the daily tasks** on, wsctl does this, in this order:

1. follows the [tax rates](billing.md#rates-of-the-european-union) that are published,
2. issues the invoices for renewals,
3. charges stored cards,
4. sends reminders and overdue notices,
5. adds late fees,
6. ends the services whose cancellation is due,
7. suspends services,
8. deletes services, if you have set that,
9. cancels unpaid orders, if you have set that,
10. marks domains as in their grace period, in redemption or expired, and ends their extras that were cancelled,
11. sends the notices about domains that expire or have expired,
12. orders renewals of domains again that were paid and did not happen,
13. tells staff where registrars knew something else of domains,
14. has the [tax authorities](billing.md#reverse-charge) asked about the numbers whose last answer is old,
15. has the hosted domains looked at: where their names lead, and which certificates their websites show,
16. deletes old entries of the log of calls, old sessions, and files that belong to nothing.

There is no cron job to set up. Every process looks once a minute whether the hour has come, and the work is still done
only once. In the same way it orders the questions to registrars about domains whose turn it is, at any hour. If wsctl
was not running at that hour, it begins as soon as it runs again on that day. After several days without it, the first
daily work does what is left.

The records decide and not the calendar. So it does no harm to have it done twice: **Reports → Failed work** has the button **Do
it now** under **Daily work**. When it ends, it writes a line into the **Activity log**, with the number of failures. The
trouble of one customer does not stop the others. The whole is tried again then, and does only what is missing.

[Billing](billing.md) has the rules for each step.

## What is done every minute

Tickets do not wait for the daily work. Once a minute wsctl follows your [rules for
tickets](support.md#tickets-left-waiting), does what [was planned](support.md#planning-something), and
[closes](support.md#silent-tickets) those in which nobody answers any more.

## Work in the background

Mails, calls to panels and registrars, and charges are jobs in the database. Each process of wsctl does them beside the
requests. A job that fails is tried 8 times within about three hours. Then it is in **Reports → Failed work**, and the first
page of the staff shows how many there are.

Each entry says why it failed and what to look at, and leads there. **Reports → Module calls** has the question and the
answer. Then

- press **Try again** once the cause is gone, such as a full server or a wrong password, or **Try all again** after a system was
  away for a while,
- or press **Dismiss** if you did it by hand or it is not needed any more.

An entry that is not touched stays for as many days as **Keep the module log for** says.

## Watching it

**`/healthz`** answers 200 when the database can be reached and the tables are there, and 503 otherwise. It does not tell
whether mails leave or panels answer.

**The log** goes to the standard output, so that systemd keeps it: `journalctl -u wsctl`. Outside of a terminal each
event is one line of names and values:

```text
timestamp=2026-12-20T13:43:49.553Z level=INFO fiber=#190 message="Sent HTTP response" http.span=6ms http.method=GET http.url=/healthz http.status=200
```

Addresses are there without what is behind the question mark. `--log-level` after `serve` changes how much is written.

**The pages** under **Reports** say what people and wsctl did (**Activity log**), what other systems were asked
(**Module calls**), which mails were sent (**Sent mails**), and [which came in](mail.md#what-became-of-a-mail)
(**Received mails**).

**OpenTelemetry**: with the [variables for it](configuration.md#watching-it), wsctl sends traces, metrics and its log to
a collector, over HTTP and in protobuf. These metrics are its own:

| Metric                         | What it tells                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------ |
| `http.server.request.duration` | How long requests take, by method and status                                               |
| `wsctl.job.duration`           | How long jobs take, by kind and by whether they were done, will be tried again or given up |
| `wsctl.call.duration`          | How long panels, registrars and payment providers take, by host and whether they answered  |
| `wsctl.answers`                | How many answers were made, and how many could be given again                              |
| `wsctl.change.checks`          | How often the database was asked what has changed                                          |

Queries are sent without their values. The addresses of visitors and the IDs of records are sent, so the collector holds
personal data.

An alarm is worth having for three things: `/healthz`, jobs that were given up, and a day without the line of the daily work.

## Backups

Three things belong together:

1. **The database.** It has everything but the files.
2. **The directory in `WSCTL_DATA_DIR`**, with the attachments of tickets, the files that customers can download, and
   pictures.
3. **The secret key.** Keep it somewhere else than the other two, since with all three one can read the passwords of your
   panels.

```bash
sudo -u postgres pg_dump --format=custom --file=/var/backups/wsctl.dump wsctl
tar --create --gzip --file=/var/backups/wsctl-files.tar.gz --directory=/var/lib/wsctl attachments
```

Save the database first and the files after it. Then no attachment is missing that the database knows. A dump is as old as
the last time you made one. If you cannot lose a day of payments, let PostgreSQL archive its log as well, for recovery to a
point in time.

### Restore

1. Stop wsctl, so that it does not work on an old state.
2. Restore the database into an empty one, and the files:

   ```bash
   sudo -u postgres createdb --owner=wsctl wsctl
   sudo -u postgres pg_restore --dbname=wsctl /var/backups/wsctl.dump
   tar --extract --gzip --file=/var/backups/wsctl-files.tar.gz --directory=/var/lib/wsctl
   ```

3. Before you start wsctl, think of what happened after the backup. wsctl does not know it any more:
   - Invoices that were issued since then are gone, and their numbers would be given again. Choose higher ones on **Setup →
     Numbers of documents** as soon as wsctl runs. PayPal refuses numbers that it has seen before anyway.
   - Payments that Stripe or PayPal took since then are missing. Enter them by hand, with the same provider and its
     reference: if the provider tells wsctl as well, the payment is booked only once.
   - Accounts and domains that were made since then exist at the panel and the registrar, but not in wsctl.
4. Start wsctl. Jobs that were waiting when the backup was made are done now, so a mail may go out a second time.

**Try a restore** before you need one, on another machine. Give that copy no way to the world: it would send mails, call your
panels, registrars and payment providers, and take the messages out of your mailboxes. Cut it off from the network, or only
look at the database.

## Updates

There are no releases yet, so an update is the newest state of the source. Read what has changed since yours, make a backup,
and then:

```bash
systemctl stop wsctl
cd /opt/wsctl
git pull
pnpm install --frozen-lockfile
pnpm build
sudo -u wsctl bash -c 'set -a; . /etc/wsctl/wsctl.env; exec node src/main.ts migrate'
systemctl start wsctl
```

`migrate` brings the tables up to date, and does nothing if they are. `serve` does not do that by itself. There is no way
back from a migration but the backup.

Until the first release nothing is promised to stay as it is, neither the API nor the database. A migration that is already
there may be changed as well.

## Several processes

One process uses one core. [Installation](installation.md#several-processes) shows how to start more and how to share the
requests among them. What they must agree on is in the database:

- Each job is done by one of them, and the daily work once.
- A change that one of them makes is seen by the others at once.

Three things are for each process itself. It counts [attempts to sign in](security.md#limits) for itself, so the same visitor
should always come to the same one. It opens up to `WSCTL_DATABASE_CONNECTIONS` connections. And on several machines,
`WSCTL_DATA_DIR` has to be one directory that all of them share.

For an update, stop all of them, and migrate once.

## Locked out

If nobody can sign in any more, because the password or the authenticator is lost:

```bash
sudo -u wsctl bash -c 'set -a; . /etc/wsctl/wsctl.env; cd /opt/wsctl; exec node src/main.ts recover ada@example.com'
```

This removes two-step sign-in from the administrator with that address and prints a link to choose a new password, which
works for an hour. Other administrators can be helped on the pages, in **Setup → Administrators**.

## When something is wrong

| What you see                                          | Where to look                                                                                                   |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| wsctl does not start                                  | The last lines of the log name the variable or the font that is missing                                         |
| `/healthz` answers 503                                | Is PostgreSQL running, and was `migrate` run after the update?                                                  |
| Links in mails lead nowhere, or every page is missing | Is `WSCTL_URL` the address in the browser, with its path? Does the web server pass on the path?                 |
| Sign-in is refused for everybody after a few errors   | `WSCTL_TRUSTED_PROXIES` does not name the web server, so all visitors count as one                              |
| No mail arrives                                       | **Reports → Sent mails**, then the log of the mail server. Is **Send mails** on, and the mail account in order? |
| Messages to the support address make no tickets       | **Setup → Mail accounts** says whether the mailbox can be read. **Reports → Received mails** has what came in   |
| A paid service is not set up                          | **Reports → Failed work**. Is the product set up **When paid**?                                                 |
| A payment is at the provider and not in wsctl         | **Reports → Module calls**, and [the notifications](integrations.md#if-notifications-do-not-arrive)             |
| A customer was not invoiced                           | Is the day within the days of **Invoice renewals**? Is there an open cancellation? Did the daily work run?      |
