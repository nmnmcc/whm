---
title: Architecture
description: How wsctl is built, for developers, from a request to the database and back, and where each part is in the source.
order: 16
---

wsctl is one program in TypeScript, written with [Effect 4](https://effect.website) from the database to the browser. It
has one process, one database, and a place for files: a directory, or buckets of object stores. This page is the map. The rules for changing anything
are in [AGENTS.md](https://github.com/nmnmcc/wsctl/blob/main/AGENTS.md), for people as much as for agents, and [the
pages about the source](https://nmnmcc.github.io/wsctl/docs/modules/) describe each module.

## The parts

| Directory                        | What is in it                                                                                  |
| -------------------------------- | ---------------------------------------------------------------------------------------------- |
| `src/domain`                     | The shapes of everything that goes in or out, as schemas, and the rules that need nothing else |
| `src/domain/api`                 | The contract of the HTTP API                                                                   |
| `src/localization`               | Languages, formats and all texts                                                               |
| `src/server`                     | What wsctl does: one module per topic, such as `Invoices.ts` or `Provisioning.ts`              |
| `src/server/database`            | The tables, and how queries and transactions run                                               |
| `src/server/modules`             | What each kind of driver has to do, and how it reaches other systems                           |
| `src/server/plugins`             | How plugins are loaded, and the one registry of all drivers                                    |
| `src/plugin`, `plugins`          | What plugins are written with, and those that come with wsctl: every driver is in one          |
| `src/server/stores`              | Where files lie, on the machine, in buckets or on SFTP servers, and how they move              |
| `src/server/http`                | The handlers of the API, and the rendering of pages                                            |
| `src/customer`, `src/staff`      | The pages of the two sides                                                                     |
| `src/cli`                        | What the commands of the program say, and how they end                                         |
| `src/entrance`, `src/components` | Signing in for both sides, and parts of pages that both use                                    |
| `src/demo`                       | The whole of wsctl in a browser, with a sample                                                 |
| `src/website`                    | This site, made from the guides, the comments of the source and the contract of the API        |
| `bench`                          | The comparison with other systems                                                              |
| `drizzle`                        | Migrations                                                                                     |
| `test`                           | Tests, in the same folders                                                                     |

`src/domain` runs everywhere, in the browser as well. A schema there is written once. It checks the request at the server and
the form in the browser, describes the API, and gives the client its types.

## An operation

Everything that changes something is an operation, in `src/server/Operation.ts`:

```ts
operation(withAccount(customerId)(Invoices.sellCredit(amount)));
```

- `operation` opens one transaction and provides the `Office`: the settings of the operator, and the day, as they are when it
  begins.
- `withAccount` locks the row of the customer and provides the `Account`. Whatever belongs to a customer is changed under
  this lock, so that changes to one account happen one after the other. A function that needs the lock says so in its type,
  and does not compile without it.
- The `Actor` says who does it: a customer, an administrator, one who acts for a customer, a payment provider, a mail,
  or wsctl itself.
- It ends with an `Activity` in the log.

What the rules forbid fails with `Refused` and the name of the `Rule`, and what is not there with `NotFound`. Both are in the
types. Any other failure is a defect, and the transaction is rolled back.

What only reads is an `inquiry`. It has the `Office` too, but no transaction.

## Jobs

A mail, a call to a panel or a charge is never done within a transaction. The operation orders a job, in the same
transaction. If it is rolled back, the job was never there. So no mail is about something that did not happen.

Jobs are in a table of PostgreSQL. `Jobs.ts` has the queue and `Worker.ts` does them, in lanes, so that a slow panel or
plugin does not hold up the mails. The worker also decides what becomes of a failure: try again, give up, or nothing left
to do.

A call to another system has three steps:

1. An operation checks that the action is possible, and writes down what has to be known for it.
2. The driver asks the other system, outside of any transaction.
3. Another operation notes the answer. It looks at the state anew, since a payment or a cancellation may have come in
   between.

A lease in the database keeps two processes from working on the same service, domain or invoice. A driver only talks to its
system. It does not know invoices or rules, and it must cope with being asked twice, as an answer can get lost.

## Drivers

Every driver comes from a plugin, those of wsctl too. `plugins/Loader.ts` checks what the plugins say they bring, and
`plugins/Registry.ts` holds the drivers by kind and name. Nothing else knows which there are: what a panel or a registrar can
do is read from the driver, and its settings from its schema.

The database knows them as well. `wsctl migrate` writes the panels, registrars, payment providers and access points that the
plugins bring into a table for each kind (`plugins/Enrolment.ts`), and servers, products, extensions, domains and payment
methods refer to those. So no record that wsctl still has to act upon can name a driver that is not there. Nothing goes with
a driver by itself either: a plugin [cannot go](plugins.md#on-off-and-gone) before somebody has decided what becomes of all that
names one. What is history, such as a payment or a call, keeps the name alone.

## Rules in the database

The migration named `ledger` in `drizzle` has what must hold whatever the code above does: entries of money are never
changed, sums are what their entries say, and an invoice that was issued says the same for ever. `corrected` adds the rules of
credit and debit notes, which are the only way to change what there is to pay. They are triggers and constraints. A violation comes back as `Refused`, with the name of the constraint as its rule, where somebody can do something about it.

[Security](security.md#what-the-database-refuses) lists these rules.

## Records from another system

`Imports.ts` takes them over. `imports/Reading.ts` turns files into records, and one module for each kind judges all of them against what is
there and against each other, and writes nothing. Only when all of it is judged does `imports/Writing.ts` write, in one transaction. A
trial goes the same way to its end, has the database check what it would only check at the commit, and then fails on purpose.

The table `origins` knows for each record its system, its kind, its ID there and here, and a digest of what the file said. By it a second import
knows what it has brought. It names no record by a reference, as something may be deleted here that must not come back.

Invoices and payments of the past have a mark of their own, which `Books.ts` and the reports go by. The triggers let such an invoice in
finished, with a number that is in no sequence, and from then on guard it like any other.

Which registrars and payment providers there are, an import reads from the tables that records [refer to](#drivers). So a name that the
database would refuse is a fault of its line, and a trial finds it.

A reader for another system, such as `imports/Whmcs.ts`, only writes such files. So whatever it gets wrong can be seen and
corrected before anything is taken over.

## Accounts that are erased or merged

`Erasure.ts` forgets a customer, and `Merging.ts` makes one account of two. They have no list of tables, as a list would be
missing the next one. The database is asked which columns refer to `customers`, and the rows there are deleted or given to the other account. So a table with something
of a customer needs such a reference and nothing else, wherever it is. What the books keep is named, and nothing more.

The logs hold copies: an activity, a sent mail, a job, a failure. Each row is looked through as a whole for the IDs and the addresses
that are gone. So write down the ID of the customer, or of what the entry is about, in whatever you add there. What is sealed
cannot be looked through, so its names stand beside it, as `JobStore.ts` does it for jobs.

For some days a merger can be taken back. Until then `mergers` has what the row of the other account said, and
`merger_records` has whose each record was and what had to give way: a row of which an account can have only one is taken out
and kept there. When staff split the two, the database follows the references from one record to the next, so that what is new goes
to the account that it belongs to. That is why a table with something of a customer, or of a record of theirs, needs its
references. What names records of both cannot be split, and the database refuses it, whatever the code does.
`Finality.ts` makes a merger final.

Code that keeps something elsewhere, or something that an account can have only once, takes part as one of the `Holders`:

```ts
const points: Holder = {
  erase: (customerId) => forgetCard(customerId),
  merge: (merged, remaining) => addUp(merged, remaining),
};
```

It runs in the same transaction, while everything is still there. If it refuses, nothing has happened. `merge` is called
once the merger is final, as what it does elsewhere could not be taken back, and both accounts are there for that moment. So it is
not asked either when staff only want to know what a merger would bring. A
[plugin](plugins.md#what-it-keeps-of-customers) says in its definition what it `holds`, and the loader makes that one of them.

## Answers that are kept

What a `GET` answers is kept in memory and given again until something has changed that it was made from. Nobody declares
what that is:

- `database/Changes.ts` sees every query that runs while the answer is made, and so knows the tables that it read.
- Every statement that changes a table leaves a note in the table `changes`, by a trigger. It does not matter who runs it.
- Before a kept answer is given, wsctl asks whether there are notes about its tables.

What comes from elsewhere, such as from a panel, is marked with `beyond`, and such an answer is never kept. `http/Keeping.ts`
keeps answers by address and by the few headers that may decide about them. Whoever makes the answer cannot see the other
headers.

## Pages

A page is a component of Effect's `ui` modules, rendered at the server and continued in the browser. Both sides run the same
code.

- `src/staff/routes.ts` and `src/customer/routes.ts` have every address. Links are made from them, so that none leads
  nowhere.
- A page names the queries and commands of the API that it uses. At the server they are answered within the process, in the
  browser over HTTP.
- What can be known from the address or from a query is not kept in the state of the page.
- A form is made from the schema of what it sends, so it knows the rules without being told.

There is no other framework and no state on the client beyond the page. The browser loads only the language that it shows.

On a slow line a page is there before its scripts are. It can be read, filled in and left by its links at once, and a small
script, `src/components/Early.ts`, stands in for the others. It keeps what somebody presses, says at the edge of the window
that it will be done, and does it once `takeOver` in `src/components/Start.ts` has started the page. Whoever goes on filling
in a form after that sends it again when it is complete. What is filled in or unfolded stays, also in a part that is drawn
anew: one whose query or state has a secret never brings that along, and asks for it once it has started. The same script
shows at once what somebody wrote on an earlier visit and has not sent, which `src/components/Unsent.ts` keeps in the browser.
Otherwise they could write something else in its place without knowing of it.

If the scripts never come, or the browser runs none, the page says so. A form that the browser then sends by itself is
answered with nothing, so that it stays as it was filled in. Forms that change something are never sent as an address.

## Documents and mails

PDFs are set by `src/server/documents` with the fonts of the Noto family, in a thread of their own, so that a long invoice
does not hold up requests. Mails are rendered when they are sent and not when they are ordered, with what is true then.

## Tests

Most tests run against a real PostgreSQL. `test/support/world.ts` makes a small company with a panel, a registrar and a
payment provider that are played in memory, and a clock that stands still. Each driver is tested against answers that the
test plays. `test/browser` installs wsctl and follows every link in a real browser, as a visitor, a customer and an
administrator, and looks at some of the pages in Firefox and WebKit as well.
