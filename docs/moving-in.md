---
title: From another system
description: How to bring customers, services, domains, invoices, payments, tickets and passwords from another billing system, from CSV files or from a WHMCS.
order: 4.5
---

An import brings what another system knows: customers with their contacts, their services and domains, the invoices of the
past with their numbers, what was paid, the tickets, and the passwords with which people sign in. The IDs of the other
system stay known, so an import can be done again later and brings only what is new since.

It works from a CSV file for each kind of record. You write these files yourself, from what the other system exports, or
wsctl writes them for you from [the API of a WHMCS](#from-a-whmcs). They are taken over [on a page](#on-the-page) or [at the
command line](#at-the-command-line), which do the same.

An import

- is **checked as a whole** first. As long as something is wrong with one line, nothing is taken over,
- can be **tried** as often as you like. A trial does all of the work and then takes it back, so it finds everything that the
  database would refuse as well,
- is done **at once or not at all**, in one transaction,
- **never changes what is there**. A record that came before stays as it is here, whatever the files say of it now,
- **tells nobody**. It sends no mail and no notification, writes no invoice, and calls no panel and no registrar,
- says of **every record** what became of it.

## The way

1. **Set wsctl up** as if it were new: the [company, the taxes and the numbers](first-steps.md), the products, the servers with
   their panels, the registrars, the domain extensions, the departments and the administrators. An import brings
   none of these. It only looks for them by their names.
2. **Write the files.** `wsctl import sample moving` makes a folder `moving` with a file of each kind, with every column that it
   can have and a line or two that show what belongs there.
3. **Try it**, correct what is refused, and try it again until nothing is.
4. Make a [backup](operating.md#backups), and **take it over**. That takes less than a minute for a hundred thousand records, as
   a trial does.
5. Look at what the next daily work would do with it, before it does. `wsctl work --dry-run` [lists all of
   it](operating.md#the-daily-work-by-hand) and does nothing.
6. When you leave the other system for good, stop its daily work, export once more and run the import again. What came
   before is known, and what is new since comes too, also a payment for an invoice that was still unpaid.

Do not let both systems work on the same customers. Both would write invoices and suspend services.

### On the page

**Settings → Imports → New import** takes the files, and says what is in each by its name. For one with another name you choose
its **Contents**. If there is a [plan](#the-plan), add it with them. Then say how the files are written:

- **Source** is a name for the other system. Keep it when you import again.
- **Dates**, **Amounts** and **Time zone** are how the files write days and numbers, and where the clock was that their times are
  of.

**Try** does all of the work and takes it back. Below it stands what would come: how many records of each kind are new, as before,
different there now, or refused, then what is wrong with its file, line and column, what is worth knowing, and the sums of both
sides. What nobody here knows gets a line above it, and you choose what it means:

- under **Columns** each column of the files that has no meaning here, such as “VAT number” for `taxId`,
- under **Values** each product, server, status, country or the like that is not here by that name. “Basic 5 GB” there may be the
  product “Starter” here.

Try it again until nothing is refused. **Import** then does what was tried last. **Import the rest** leaves out [what is
refused](#what-it-says). Only an administrator who may do everything sees these pages, as an import brings passwords and money.

All files together can have 256 MiB, if the [web server in front](installation.md#nginx) lets as much through. The command line
has no such limit.

### At the command line

The files lie in a folder, with the plan beside them:

```bash
wsctl import try moving --report tried
wsctl import run moving
```

## The files

They are called `customers.csv`, `contacts.csv`, `services.csv`, `domains.csv`, `invoices.csv`, `lines.csv`, `payments.csv`,
`tickets.csv` and `messages.csv`. One that you do not have is left out. The first line has the names of the columns, in any order.
Fields are separated by commas, semicolons or tabs, and the text is UTF-8. A column that is empty everywhere can be left out,
and one that wsctl does not know is not read, and the report says so.

`id` is the ID of the record in the other system. It can be a number or any other text, and is only compared within one
file. With it other files refer to the record: `customer` in `services.csv` is an `id` in `customers.csv`, or one that came
with an import before.

Days are written as 2026-12-31, times as 2026-12-31 13:45, amounts as 1234.50 in the currency of the customer, and what is or
is not as `yes` or `no`. The [plan](#the-plan) can say otherwise.

### Customers

| Column                                                                                                                            | What it is                                                                                                    |
| --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **`id`**, **`email`**, **`name`**                                                                                                 | Every customer has them. A name is one field, with the given name and the family name in their order          |
| `company`, `taxId`, `phone`                                                                                                       | A telephone number without the code of its country is read as one of the country of the address               |
| `address1` to `address3`, `district`, `city`, `area`, `postcode`, `country`                                                       | The country is a code of ISO 3166 such as `DE`. The area is a code or a name                                  |
| `currency`                                                                                                                        | A currency that you have here. Without it, the one of the company                                             |
| `language`                                                                                                                        | `en`, `de`, `fr`, `ja`, `pt-BR`, `zh-Hans` or `zh-Hant`                                                       |
| `group`                                                                                                                           | A [customer group](billing.md#customer-groups) here, by its name                                              |
| `status`                                                                                                                          | `active`, `inactive` or `closed`                                                                              |
| `registeredOn`                                                                                                                    | Since when they are a customer                                                                                |
| `ownerEmail`, `ownerName`                                                                                                         | Who signs in, if that is another address than `email`. Lines with the same address are accounts of one person |
| `passwordHash`                                                                                                                    | [What the other system made of the password](#passwords)                                                      |
| `verified`                                                                                                                        | Whether they have shown that the address is theirs                                                            |
| `credit`                                                                                                                          | What they have paid in advance. It becomes their [credit](billing.md#credit) here                             |
| `gateway`                                                                                                                         | The payment provider that they like, by its name here                                                         |
| `taxExempt`, `chargeExempt`, `noticeExempt`, `lateFeeExempt`, `overdueExempt`, `separateInvoices`, `separateLines`, `staysActive` | Their [terms](billing.md#terms-for-one-customer)                                                              |
| `marketing`                                                                                                                       | Whether they want news by mail                                                                                |
| `notes`                                                                                                                           | For the staff                                                                                                 |

`contacts.csv` has **`id`**, **`customer`**, **`email`** and **`name`**, the columns of an address, `company`, `phone`, `language`,
and `copies` with the kinds of mail that are copied to the contact, separated by spaces: `general`, `invoice`, `product`,
`domain` and `support`. A contact cannot sign in until you invite them.

### Services and domains

| Column of `services.csv`                                  | What it is                                                                                                            |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **`id`**, **`customer`**, **`cycle`**, **`registeredOn`** | The cycle is `free`, `onetime`, `monthly`, `quarterly`, `semiannually`, `annually`, `biennially` or `triennially`     |
| **`status`**                                              | `pending`, `active`, `completed`, `suspended`, `terminated`, `cancelled` or `fraud`                                   |
| `product` or `name`                                       | The product here, by its name or the last part of its address, or a name of its own for what is none of your products |
| `taxed`                                                   | Whether taxes are charged on what has a name of its own                                                               |
| `parent`                                                  | The service that this is an add-on for                                                                                |
| `quantity`, `firstAmount`, `recurringAmount`              | What was agreed. The amounts are for all pieces, and before the taxes that are added                                  |
| `paidUntil`                                               | The first day that is not paid for                                                                                    |
| `domain`, `username`, `password`, `server`, `ip`          | The account at the panel. The server is one that you have here, by its name or its host                               |
| `suspendedFor`, `endedOn`                                 | Why it is suspended, for its customer to read, and when it ended                                                      |
| `overdueExempt`, `gateway`, `subscription`, `notes`       | Whether it stays when nobody pays, with what it is paid, its number at the payment provider, and notes for the staff  |

`domains.csv` has **`id`**, **`customer`**, **`name`**, **`registeredOn`**, **`recurringAmount`** and **`status`**: `pending`,
`pending_registration`, `pending_transfer`, `active`, `grace`, `redemption`, `expired`, `cancelled`, `transferred_away` or `fraud`.
It can have `registrar`, `years`, `firstAmount`, `expiresOn`, `paidUntil`, `endedOn`, `autoRenew`, `nameservers` separated by spaces,
`gateway` and `notes`. A domain is registered for its customer, who therefore needs an address and a telephone number.

A `registrar` and a `gateway` go by the names that their [plugins](plugins.md) give them, such as `namesilo` and `stripe`. A
plugin that does not come with wsctl has to be installed before the import.

What is paid until a day that has passed, and is on no unpaid invoice of the files, is invoiced by the next daily work for all of
the time since. The report says so beside each.

### Invoices and payments

| Column of `invoices.csv`                                       | What it is                                                                             |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| **`id`**, **`customer`**, **`issuedOn`**                       |                                                                                        |
| **`status`**                                                   | `unpaid`, `paid`, `cancelled` or `refunded`. A draft was never issued, so leave it out |
| **`total`**                                                    | With all taxes, and before anything is paid                                            |
| `number`                                                       | The number by which your books know it. What is paid or refunded must have one         |
| `proforma`                                                     | The number of a request for payment that is no invoice yet                             |
| `dueOn`, `paidOn`                                              |                                                                                        |
| `tax1Name`, `tax1Rate`, `tax1`, `tax2Name`, `tax2Rate`, `tax2` | The name, the rate in percent and the amount of each tax                               |
| `credit`                                                       | What of it was paid from what the customer had in advance                              |
| `gateway`, `notes`                                             |                                                                                        |

`lines.csv` has the lines of all invoices: **`invoice`**, **`description`**, **`amount`**, and whether each is `taxed`. If an unpaid
invoice renews a service or a domain, `service` or `domain` names it, and the day until which it is paid moves on as soon as
the invoice is paid here. The lines have to come to the total without the taxes, or with them if your prices contain them. An
invoice without lines gets one with its total.

`payments.csv` has **`id`**, **`customer`**, **`paidOn`** and **`amount`**, which is negative if money was paid back. `invoice` says for
which invoice it was, `gateway` and `reference` who took it and under which number, `fee` what they kept of it, `refundOf` which
payment was paid back, and `note` whatever else there is to say.

An invoice that is marked as paid without payments that explain it is taken over as paid, and the report names what nobody
explains.

### Tickets

`tickets.csv` has **`id`**, **`department`**, **`subject`**, **`status`**, and `customer`, or `guestName` and `guestEmail` for somebody without
an account. It can have `number`, `priority` (`low`, `medium`, `high`), `service` and `language`. The department and the status
are those that you have here, by their names.

`messages.csv` has the messages of all tickets: **`id`**, **`ticket`**, **`writtenAt`**, **`message`** and **`author`**: `customer`,
`guest` or `staff`. `admin` names the administrator here who wrote it. `internal` is `yes` for a note that only staff see, and
`markdown` for a text whose marks are those of Markdown. Every ticket needs a message that its customer sees. Files that were
attached do not come along.

## The plan

The page keeps in its form where the files come from and how they are written. At the command line, `import.json` in the folder
says it, and the page reads that as well:

```json
{
  "source": "old-system",
  "days": "dmy",
  "decimal": ",",
  "timeZone": "Europe/Berlin",
  "columns": { "customers": { "taxId": "VAT number" } },
  "values": { "services": { "product": { "Basic 5 GB": "Starter" } } }
}
```

- `source` is a name for the other system. Its IDs are only told apart within one source, so keep the name when you
  import again. Nothing else has to be there.
- `days` is `ymd`, `dmy` or `mdy`, for days such as 31.12.2026 or 12/31/2026. A day that begins with its year is always understood.
- `decimal` is the decimal sign, `.` or `,`.
- `timeZone` is that of the times. Without it, it is that of the company.
- `columns` says what a column is called in your file, if not as here.
- `values` says what stands here for what stands in a column: that “Basic 5 GB” there is the product “Starter” here.

## What it says

`import try` and `import run` list what is wrong with its file, line and column, then what is worth knowing, then how many
records of each kind are new, known, different there now, or refused. Below that are the sums of the invoices, the payments, what
is still to be paid and the credit, each **there and here**. If they differ, something was left out.

With `--report tried` the folder `tried` gets a file `report.csv` with a line for each record. What was refused is in `tried/refused` as
files of their own, with what is wrong in a last column. Correct them there and take that folder over later: what belongs to a
record that came before finds it. Both folders hold personal data, and only whoever runs the command can read them.

With `--json` both commands answer in JSON. They end with the [code](operating.md#how-commands-end) 1 if something is refused.

**`import run --leave-out`** takes over all the rest if something is refused. What belongs to a refused record is refused with it:
the services, invoices and tickets of a customer, the payments of an invoice, and the invoice of a payment, so that no
invoice stands there half paid.

These are refused most often:

- **An address that is there already.** Somebody has an account here with the e-mail address of a customer of the
  files. As anybody could have signed up with it, the customer is only given to that person if they have [shown that the
  address is theirs](security.md#whose-an-address-is) or came with an import from the same system.
- **A name that nothing has here**: a product, a server, a group, a department, a registrar. Set it up, or say in the plan what stands for it.
- **A number that is there already**, or twice in the files.
- **Amounts that do not come to the total.**

What cannot be used but does no harm is left out, and the report says so: a telephone number that is none, an area that its
country does not have, a payment provider that you do not use, a hash that wsctl cannot check.

## Passwords

A customer goes on with the password that they had, if `passwordHash` has what bcrypt, argon2id or PBKDF2 made of it. bcrypt
begins with `$2y$`, `$2a$` or `$2b$`, and most systems written in PHP use it. wsctl hashes the password anew as soon as its
owner signs in with it. Nobody ever sees it.

Whoever has another hash, or none, chooses a new password with **Forgot your password?**. The password of somebody who
has an account here already stays theirs.

## Invoices of the past

An invoice from another system keeps its number, its day, its lines and its taxes, and [never changes](billing.md#what-an-invoice-is)
from then on. Its customer finds it among their invoices, and it is on their statement of account. The PDF is a **copy**, which says so: it
shows your address and that of the customer as they are now, not as they were then. Keep the originals for as long as your
country asks for them.

It is in **no sequence of wsctl**. If its number has the format of your invoices here, the sequence goes on behind it, so that no
number is given twice.

**Your books here begin with wsctl.** The invoices, payments and credit that an import brings are in no report, in no journal and in no
batch for DATEV, as your accountant has them from the other system. [Exports](operating.md#exports) leave them out too, unless a
filter asks for what is **From an earlier system**.

- What customers still owe on unpaid invoices, and the credit that they have, are the opening balances of your books.
- An unpaid invoice is reminded, charged and suspended for like any other from then on. The reminders whose day has passed are not
  sent again. When it is paid here, the payment and its tax are among those of wsctl.

## From a WHMCS

wsctl reads a WHMCS through its [API](https://developers.whmcs.com/api/) and writes the files and the plan for you. It only
asks, and changes nothing there.

1. Make a pair of API credentials there, for a role that may use every action whose name begins with `Get`, and allow the
   address of the machine on which you run wsctl.
2. Read it into a new folder:

   ```bash
   export WSCTL_IMPORT_IDENTIFIER='the identifier'
   export WSCTL_IMPORT_SECRET='the secret'
   wsctl import whmcs moving --address https://billing.example.com
   ```

   `WSCTL_IMPORT_ACCESS_KEY` is for an access key, if you use one there. The address has to begin with `https://`, and nothing
   of this is kept. It asks one question for each account, invoice and ticket, so it takes a while.

3. Go on as [above](#the-way) with `wsctl import try moving`. The names of products, servers, groups and departments are those from
   there. Say in the plan what they are called here.

These come: customers with their terms, the owner of each account and their password, contacts, services, add-ons, domains, invoices
with their lines, transactions, and tickets with all replies and notes. Add-ons become services with a name of their own. An invoice
without a number of its own goes by its ID, unless others have numbers: then it is only a request for payment, and
becomes an invoice here when it is paid.

These do not come, and wsctl counts them for you: drafts of invoices, files attached to tickets, custom fields, configurable
options, extras of domains such as ID protection, and further people who sign in to an account. Products, prices, promotions,
quotes, orders, affiliates, payment methods that are kept there, and the logs do not come either.

> **This was never tried with a real WHMCS.** It is written from the public reference of its API alone, and tested against a
> system that answers as the reference says. So look closely at the first trial. These are the points on which the reference says
> little or nothing: how nested lists are written, in which time zone times are, whether the total of an invoice is before
> or after credit, for what a line of an invoice is unless it is for hosting, what the price of a service is when there are several of it,
> whether the next due date moves when an invoice is written or when it is paid, and whether special characters in
> passwords were changed before they were hashed. If something is not as wsctl expects it, [tell
> us](https://github.com/nmnmcc/wsctl/issues), without the data of your customers.

If you cannot use the API, or have another system, export what you can as CSV, say in the plan what the columns are called,
and leave out what you do not have.

## By a program

`POST /api/staff/imports` takes the same files as a form, and answers with the same report. `input` says how the files are read
and whether it is only a trial, and each file is in a field with the name of its kind:

```bash
curl "$WSCTL/api/staff/imports" --header "Authorization: Bearer $KEY" \
  --form 'input={"plan": {"source": "old-system"}, "isTrial": true, "isPartial": false}' \
  --form 'customers=@moving/customers.csv' --form 'services=@moving/services.csv'
```

`GET /api/staff/imports` lists the imports that were done, `GET /api/staff/imports/names` what the files can name here, and
`GET /api/staff/imports/origins` says which record of the other system each one here was. The [key](api.md#a-key) needs all
permissions, as an import can bring anything.

## What it does not do

- It brings no payment methods. Ask Stripe or your other provider whether they move cards and mandates to your new account, or
  ask your customers to enter them again.
- It brings no custom fields and no files.
- Credit and debit notes come as what they left of their invoice, not as documents of their own.
- When somebody agreed to get news, and how, does not come along: only whether they did.
- Addresses of the other system, such as those in bookmarks and old mails, lead nowhere here.
- An import cannot be taken back at once after it was done. That is what the trial and the backup are for.
