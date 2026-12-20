---
title: Operating wsctl
description: What wsctl does each day, how to watch, update, back up and restore it, and what to do when something has failed.
order: 9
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
10. marks domains as in grace or expired,
11. orders renewals of domains again that were paid and did not happen,
12. compares domains with their registrars,
13. has the [tax authorities](billing.md#reverse-charge) asked about the numbers whose last answer is old,
14. closes tickets that were answered long ago,
15. sends the [follow-ups](mail.md#follow-ups) that are due,
16. deletes old entries of the log of calls, old deliveries of notifications, old sessions, the mails that came in long ago,
    what you have set an age for, and files that belong to nothing.

There is no cron job to set up. Every process looks once a minute whether the hour has come, and the work is still done
only once. If wsctl was not running at that hour, it begins as soon as it runs again on that day. After several days
without it, the first daily work does what is left.

The records decide and not the calendar. So it does no harm to have it done twice: **Reports → Daily work** has the button
**Do it now**. The trouble of one customer does not stop the others. The whole is tried again then, and does only what is
missing.

**Reports → Daily work** also keeps what was done on each day. A day opens beside the list: which invoices were issued and
reminded of, which cards were charged, which services were suspended or deleted, and what could not be done and why, with
links to all of them. The days stay for as long as **Keep the module log for** says. Who chooses **A summary of the daily
work** in their profile gets the numbers by mail every day.

If the work has not been done two hours after its time, the first page of the staff says so. Nothing is invoiced then, so look
whether wsctl was running.

[Billing](billing.md) has the rules for each step.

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

## The first page

**Overview** shows what waits for someone, your own to-dos, orders and income by days, months or years, the last daily
work, whether wsctl is well, the latest activity, who is online, and how full the servers are. Everyone sees only the
parts that their role allows. A click on the name of a part folds it, and **Arrange this page** puts the parts in
another order or hides them. That holds for you alone.

Someone is online if they asked for a page in the last 15 minutes. wsctl writes down when a session was last used, to
about five minutes, and nothing about what they looked at. Income in several currencies is added up at the exchange
rates of now. wsctl does not show what your payment providers owe you, as each of them does that on pages of its own.

## Finding things

The field **Search everything** stands in the bar at the top of every page of the staff, and in a narrow window it is the
magnifying glass there. The key `/` opens it, and so does Ctrl+K, or ⌘K on a Mac. It shows what it finds while you type,
the arrows choose, and Enter opens. It knows

- customers and their contacts by name, company, e-mail address, phone or tax number,
- services by domain, user name or IP address, and domains by name,
- invoices, orders, quotes and tickets by number, quotes and tickets also by subject and by the name of who has no account,
- payments by the number that the payment provider gave them, and stored cards by their last four digits,
- and the pages of the staff by their names.

Parts of words are enough, and capitals and accents do not matter. Everyone finds only what their role may see, and tickets
only of their departments. If you press Enter before something is chosen, or have no scripts, a page with more results comes.

## What the staff plan

The tabs of **Overview** after the first page are for the staff themselves. Everyone who can sign in as staff has them:

- **Calendar** shows a month, a week or a day: the events that you write down, the to-dos with a day, and the services, add-ons
  and domains whose next period begins then. Whoever may not see services does not see these. An event takes a day or several,
  with times or without, and can come again from every day to every year. What begins on the 31st begins on the last day of a
  shorter month. The times are on the clocks of the operator, and all staff see and change the same events.
- **To-do** is what has to be done, until when and by whom. Whoever is given something gets a mail. wsctl adds what it
  cannot do about a domain, and takes it off the list once the domain says that it is done.
- **Board** has notes for everyone, or for the roles that you choose.
- **Notebook** belongs to one person. Those who may do everything can read it too, in **Setup → Administrators**.

## Watching it

**Reports → Health** is the page to open first. It says what is not well, with the way to where you see more: the daily
work did not run, jobs wait, no mail server is set up or mails did not leave, work was given up, a panel, registrar or
payment provider does not answer, a notification does not arrive, something is in test mode, or somebody who may do
everything signs in with a password alone. It also has the versions of wsctl and PostgreSQL, and how large the database
and the attachments are. wsctl cannot know whether your [backups](#backups) are made, nor does it ask anybody whether
there is a newer version.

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

**[Notifications](notifications.md)** tell a program, a chat or an address of failed payments and whatever else you want to
know of at once.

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
2. **The directory in `WSCTL_DATA_DIR`**, with the attachments of tickets.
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
   sudo -u postgres createdb --owner=wsctl --encoding=UTF8 --template=template0 wsctl
   sudo -u postgres pg_restore --dbname=wsctl /var/backups/wsctl.dump
   tar --extract --gzip --file=/var/backups/wsctl-files.tar.gz --directory=/var/lib/wsctl
   ```

3. Before you start wsctl, think of what happened after the backup. wsctl does not know it any more:
   - Invoices that were issued since then are gone, and their numbers would be given again. Choose another **Invoice number
     prefix** as soon as wsctl runs. PayPal refuses numbers that it has seen before anyway.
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
