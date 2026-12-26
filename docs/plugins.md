---
title: Writing a plugin
description: How a plugin brings a panel, a registrar, a payment provider, a tax authority or an access point to wsctl or acts on what happens there, with tables of its own, how it is installed, switched off and removed, and how it is written and tested.
order: 6.5
---

A plugin is a package that brings [panels](#a-panel), [registrars](#a-registrar), [payment
providers](#a-payment-provider), [tax authorities](#a-tax-authority) and [access points](#an-access-point) to wsctl, or
[acts on what happens](#hearing-of-what-happens) there. Every one of them that wsctl has is a plugin, so that there is
one way for all: those that come with wsctl are plugins of its source, and others are installed beside them by whoever
runs the server. What one of them can do, all can. A plugin is a part of wsctl as much as they are: it keeps what it needs in tables of its own,
beside those of wsctl and through the same database, it takes part when a customer is
[forgotten](#what-it-keeps-of-customers), and what it does fails as what wsctl does.

A plugin runs in the process of wsctl, with all of its rights. It can read the database and every secret that wsctl can,
whatever it says it does. Install only plugins whose source you have read, or whose authors you trust as you trust wsctl.

## The plugins that come with wsctl

| Package                       | Brings                                        |
| ----------------------------- | --------------------------------------------- |
| `@nmnmcc/wsctl-bank-transfer` | Bank transfer                                 |
| `@nmnmcc/wsctl-stripe`        | Stripe                                        |
| `@nmnmcc/wsctl-paypal`        | PayPal                                        |
| `@nmnmcc/wsctl-gocardless`    | GoCardless                                    |
| `@nmnmcc/wsctl-mollie`        | Mollie                                        |
| `@nmnmcc/wsctl-authorize-net` | Authorize.net                                 |
| `@nmnmcc/wsctl-alipay`        | Alipay, for merchants in mainland China       |
| `@nmnmcc/wsctl-alipay-global` | Alipay through Antom, for merchants elsewhere |
| `@nmnmcc/wsctl-wechat-pay`    | WeChat Pay, in mainland China and outside it  |
| `@nmnmcc/wsctl-unionpay`      | UnionPay, for merchants in mainland China     |
| `@nmnmcc/wsctl-vies`          | VIES, for VAT numbers of the European Union   |
| `@nmnmcc/wsctl-hmrc`          | HMRC, for VAT numbers of the United Kingdom   |
| `@nmnmcc/wsctl-cpanel`        | cPanel & WHM                                  |
| `@nmnmcc/wsctl-directadmin`   | DirectAdmin                                   |
| `@nmnmcc/wsctl-enhance`       | Enhance                                       |
| `@nmnmcc/wsctl-hestiacp`      | HestiaCP                                      |
| `@nmnmcc/wsctl-interworx`     | InterWorx                                     |
| `@nmnmcc/wsctl-plesk`         | Plesk                                         |
| `@nmnmcc/wsctl-virtualmin`    | Virtualmin                                    |
| `@nmnmcc/wsctl-proxmox`       | Proxmox VE                                    |
| `@nmnmcc/wsctl-virtualizor`   | Virtualizor                                   |
| `@nmnmcc/wsctl-solusvm1`      | SolusVM 1                                     |
| `@nmnmcc/wsctl-solusvm2`      | SolusVM 2                                     |
| `@nmnmcc/wsctl-hetzner`       | Hetzner Cloud                                 |
| `@nmnmcc/wsctl-pterodactyl`   | Pterodactyl                                   |
| `@nmnmcc/wsctl-namecheap`     | Namecheap                                     |
| `@nmnmcc/wsctl-namesilo`      | NameSilo                                      |
| `@nmnmcc/wsctl-resellerclub`  | ResellerClub                                  |
| `@nmnmcc/wsctl-einvoicebe`    | e-invoice.be, an access point of Peppol       |

They are in the folder `plugins` of the source, each with its tests, and they load before any other. What each needs on
the other side is in [Panels, registrars and payments](integrations.md).

## Installing one

`WSCTL_PLUGINS` names the plugins to load besides those that come with wsctl, separated by commas: an npm package with
a version or a range, or the absolute path of a directory.

```sh
WSCTL_PLUGINS=@acme/wsctl-pay@1.4.0,/srv/wsctl/plugins/our-bank
```

`wsctl plugins install` installs the npm packages that it names into `plugins` in `WSCTL_DATA_DIR`, with a lockfile and
without running any script of theirs, and then says of each plugin whether it would load, and why not. `wsctl plugins`
says the same without installing anything. `wsctl migrate` brings the [tables](#tables) of the plugins up to date after
those of wsctl, and has the database know what the plugins bring. `wsctl serve` never downloads: it loads what is installed, once, when it starts. So adding, updating or
removing a plugin is what an [update](operating.md#updates) of wsctl is: install, migrate, restart.

With [Docker](installation.md#with-docker), `WSCTL_PLUGINS` stands in `.env`, and these are the three steps:

```bash
docker compose run --rm --no-deps wsctl plugins install
docker compose run --rm migrate
docker compose up --detach
```

A plugin is loaded whole, or wsctl does not start, as it would not with a part of its own missing. That is so when the
plugin is not installed, when its import fails, when its default export was not made by `Plugin.make`, when it is made
for another version of wsctl, when an English text is missing, when a setting is of no shape that a form can show, or
when a name that it uses was taken by a plugin that loaded before it. Every command that needs the plugins then names
each one that cannot be loaded, with the reasons, and so does [`doctor`](installation.md#check-it).

## On, off, and gone

**Settings → Plugins** lists every plugin with what it is, where it came from, its version, and a switch. Those of which a
call failed in the last 30 days come first. The name of one opens more below the list: its package, what it **Provides**
with links to where each is set up, the events that it [hears of](#hearing-of-what-happens), how many calls failed, and the
last one, with a link to **Operations → Records → Module calls**.

- **Off**: a plugin that is switched off is loaded but asked for nothing new. Customers cannot pay through its
  providers, its authorities are not asked, its registrars are not reached, and its panels take no new server. What began
  with it goes on: a payment under way is booked when its notification arrives, a payment can be refunded, and an account
  that a panel has is suspended, changed and deleted as before. It no longer hears of what happens. Its settings and
  tables stay.
- **Gone**: a plugin that is no longer installed leaves its settings and tables behind. They are listed under **Data of
  removed plugins**, where **Delete** drops them. What wsctl has booked stays as it is: a payment keeps the name of its
  provider for ever.

A plugin cannot go while something needs it, as a server without its panel or a domain without its registrar could only
fail. `wsctl migrate` then changes nothing, names what is in the way, and `wsctl serve` does not start: servers and
products of a panel, extensions and domains of a registrar, invoices on their way through an access point, and whatever is
still switched on. Install the plugin again, move them elsewhere or let them end, switch it off, and remove it after
that.

Other records can do without the plugin, but would lose what they say of it:

- the payment methods that customers keep at a provider, and how customers see it, as you have set it up,
- that a provider was chosen for a customer, a service, a domain or an invoice,
- at which registrar a domain was that has ended,
- to which access point a document was handed.

A plugin can also be gone by mistake, as when its name got lost from `WSCTL_PLUGINS`. So `wsctl migrate` changes nothing
here either, and says how many there are of each. If the plugin is to go for good, name each of its modules that the
message names:

```bash
wsctl migrate --forget our-bank
```

With Docker, that is `docker compose run --rm migrate migrate --forget our-bank`. The payment methods, and how
customers see the provider, are then deleted, and the other records name no module any more. Only [going
back](operating.md#go-back) to the moment before undoes that. The provider does not hear of it, as nobody can speak to it any
more. If it is to forget the payment methods as well, remove them on the page of each customer while the plugin is still
installed.

Each module of a plugin is set up and switched on by itself, under **Settings**: payment providers, tax authorities,
registrars and access points each have their page, and a panel is chosen with a new server.

## Beginning a plugin

`wsctl plugins new` writes a plugin to go on from into a new folder of its name:

```sh
node /srv/wsctl/src/main.ts plugins new our-bank --gateway
cd our-bank
pnpm test
```

`--gateway` gives one that brings a payment provider, `--authority` a tax authority, `--panel` a panel or a hypervisor,
and `--registrar` a registrar. Each speaks to an API that is made up, and its test plays that API. Change both to those
of the other system. `pnpm check` checks the types. Then name the folder in `WSCTL_PLUGINS`, and `wsctl plugins` says whether it loads.

The folder links to the checkout of wsctl that wrote it, and to the packages in there, so nothing is downloaded. The
checkout needs what wsctl is [developed](contributing.md) with. The peers in its `package.json` name the versions that it
was written with.

## The package

A plugin is an ES module whose default export is made by `Plugin.make`. Its `package.json` names wsctl, Effect and, if it
has tables, Drizzle as peers, which wsctl gives it: every plugin imports the same Effect, Drizzle and plugin API as
wsctl, wherever it lies.

```json
{
  "name": "@acme/wsctl-pay",
  "version": "1.0.0",
  "type": "module",
  "keywords": ["wsctl-plugin"],
  "exports": { ".": "./dist/index.js" },
  "files": ["dist", "drizzle"],
  "peerDependencies": { "@nmnmcc/wsctl": "~0.1.0", "drizzle-orm": "1.0.0-rc.6", "effect": "^4.2.1" }
}
```

A plugin without the peer `@nmnmcc/wsctl`, or whose range does not take the version of wsctl, is not loaded. The plugin
API promises nothing before wsctl 1.0.0, so a range takes no more than the minor version that the plugin was written for.

A package from npm ships JavaScript, as Node strips the types of no file below `node_modules`. A directory may hold
TypeScript, as wsctl does.

## The definition

```ts
import { Gateway, Plugin, Setting } from "@nmnmcc/wsctl/plugin";
import { Effect, Schema } from "effect";

import { texts } from "./texts.ts";

export const counter = Gateway.make({
  settings: Schema.Struct({ instructions: Setting.Translated }),
  means: "transfer",
  open: ({ instructions }) => Effect.succeed({ instructions: { payee: null, text: instructions } }),
});

export default Plugin.make({ name: "counter", texts, provides: { gateways: { counter } } });
```

The name of a plugin, and the name of each module that it brings, are of lower-case letters, digits and hyphens, begin
with a letter, and are taken by nothing that loaded before, of whatever kind. The name of a payment provider is part of
its addresses, and names are what payments, servers and domains keep, so they never change.

## Texts

A plugin says everything in English, and in each other language of wsctl as much as it has. Whatever a language lacks is
said in English, so a language that wsctl adds stops no plugin. English gives the shape: `Plugin.texts` does not compile
when another language has a text that English does not, or one of another kind. Each module has a `label`, one line
`about` it, and the words of each setting. Pages name things and advise nobody, so keep these texts short, without a
full stop. A payment provider has besides the button `pay` with which customers pay through it, and a panel the words of
its `access`, with which staff let wsctl in.
Translate what is meant, as a native technical writer would, with the [words that wsctl
uses](https://github.com/nmnmcc/wsctl/blob/main/GLOSSARY.md).

```ts
import { Plugin } from "@nmnmcc/wsctl/plugin";

const counter = {
  label: "Pay at the counter",
  about: "Cash and cards, entered by staff",
  pay: "Pay at the counter",
  settings: { instructions: { label: "Where and when", hint: "Address and opening hours" } },
};

export const texts = Plugin.texts({
  en: { about: "Payment in the shop", gateways: { counter } },
  de: {
    about: "Zahlung im Geschäft",
    gateways: { counter: { label: "Zahlung an der Kasse", pay: "An der Kasse zahlen" } },
  },
});
```

## Settings

Settings are a struct of shapes from `Setting`, which the forms of **Settings** know how to show: `Line`,
`OptionalLine`, `Text`, `Address`, `Secret`, `SecretText`, `Flag`, `Number`, `Choice` and `Translated`. A shape may be
narrowed with a check of its own, such as a pattern. When what staff entered does not fit, the settings are not saved,
and wsctl names the settings that are wrong.

Some settings are of use only with a certain value of another one, such as the bridge of a container, which a virtual
machine has from its template. `Setting.when` names that occasion, a value of a `Choice` or a `Flag`, and the form shows the
setting only then. If it has to be filled in then, the occasion says so with `isDemanded`, and `Setting.Struct` sees to it:

```ts
import { Setting } from "@nmnmcc/wsctl/plugin";

export const settings = Setting.Struct({
  guest: Setting.Choice(["qemu", "lxc"]),
  bridge: Setting.when({ setting: "guest", is: "lxc", isDemanded: true }, Setting.OptionalLine),
  backup: Setting.Flag,
  storage: Setting.when({ setting: "backup", is: true, isDemanded: true }, Setting.OptionalLine),
});
```

Secrets are sealed before they are stored and are never shown again; a form that leaves one empty keeps it. Whatever a
module says of a failure, wsctl takes them out of it before anyone reads it. If staff can choose the server that a module
speaks to, that setting is an `Address`: the secrets were entered for the server that stands there, so with another
address they have to be entered again, and nobody can have them sent elsewhere.

A module that is switched on is opened with its settings once before they are saved, and its `trial`, if it has one, is
run: settings that do not work are not saved. wsctl keeps a module open for as long as its settings stay the same, so
what it keeps, such as a token that serves for hours, lasts as long. A new version of a plugin has to read what its
older versions stored, as its tables do: stored settings that do not fit the schema are a defect.

## Tables

A plugin that has to remember something, such as the payments that it has begun, keeps it in tables of its own. They
are in a schema of PostgreSQL that has the name of the plugin, with underscores for hyphens, and are made as those of
wsctl are: Drizzle describes them, with the column types of wsctl such as `Tables.instant` for a moment, and drizzle-kit
makes their migrations. It makes the schema only if the module exports it.

```ts
import { Tables } from "@nmnmcc/wsctl/plugin";
import { text } from "drizzle-orm/pg-core";

export const schema = Tables.schema("counter");

/** The codes that were shown, by the payment that they are for. */
export const codes = schema.table("codes", {
  payable: text().primaryKey(),
  shownAt: Tables.instant("shown_at").notNull(),
});
```

```sh
drizzle-kit generate --dialect postgresql --schema src/tables.ts --out drizzle
```

`Plugin.make` names the folder of the migrations, beside the `package.json`, with `migrations: "drizzle"`. `wsctl migrate`
runs them after those of wsctl, in the order in which the plugins load, and keeps the record of each plugin's in
`drizzle.plugin_<schema>`, so that the plugin's schema holds its tables alone.

A module reads and writes them through `Tables.Database`, the database of wsctl: it reads with `read`, and changes in a
`transaction`, which must do nothing else, as it runs again when it loses a race. Their changes are noted as those of
wsctl's tables are, so that an answer that was made from them is made again once they change, and they are in every
backup. A plugin that is switched off keeps its tables; only **Delete** under **Data of removed plugins** drops them.

## What it keeps of customers

An account can be [erased](security.md#erasing-a-customer), and two can become one. A plugin takes part in both, or it
would remember people whom wsctl has forgotten. For most of what it keeps, a column that refers to `Tables.customers` is
enough: the rows are deleted with the account, or given to the account that takes it in, without a line of code.

What an account can have only once, or what is kept without such a column, is for `holds`:

```ts
import { type Customers, Plugin, Tables } from "@nmnmcc/wsctl/plugin";
import { eq, sql } from "drizzle-orm";
import { integer, uuid } from "drizzle-orm/pg-core";
import { Effect } from "effect";

export const schema = Tables.schema("loyalty");

/** The points of an account, in one sum. */
export const points = schema.table("points", {
  customer: uuid()
    .$type<Customers.CustomerId>()
    .primaryKey()
    .references(() => Tables.customers.id),
  sum: integer().notNull(),
});

export default Plugin.make({
  name: "loyalty",
  texts,
  provides: {},
  migrations: "drizzle",
  holds: {
    // The points go with the account by themselves.
    erase: () => Effect.void,
    // Both may have a sum, and only one can stay.
    merge: (merged, remaining) =>
      Effect.gen(function* () {
        const writer = yield* Tables.Writer;
        const gone = yield* writer.delete(points).where(eq(points.customer, merged)).returning();
        yield* Effect.forEach(gone, ({ sum }) =>
          writer
            .insert(points)
            .values({ customer: remaining, sum })
            .onConflictDoUpdate({ target: points.customer, set: { sum: sql`${points.sum} + ${sum}` } }),
        );
      }),
  },
});
```

Both run in the transaction in which the account is erased or joined, while everything is still there, and also if the
plugin is switched off. A plugin that must not let an account go fails with `Failure.refused`: then nothing has happened,
and staff read which plugin it was and what it says. What it keeps in another system has to wait, as a transaction must
not wait for others: the plugin hears of `CustomerErased` [afterwards](#hearing-of-what-happens).

Two accounts that have become one [can be split again](billing.md#two-accounts-of-one-customer) for seven days, so `merge` runs
only after that, and finds both accounts as they were. If it refuses, they stay as they are, and the daily work tries it
again the next day. In the meantime, rows with a column that refers to `Tables.customers` belong to the account that
remains, and one that has no room there is kept aside. What the plugin finds only by the number of the account that went is
still there under that number, which `CustomersMerged` tells it at once. If they are split, `CustomersSplit` comes for each of the two.

## A panel

`Panel.make` says what can be known of a panel before it is asked anything: the `settings` that a product has for it, with
which `access` it lets wsctl in (the name and secret of a `user`, a `key`, or either), on which `port` it answers unless
staff name another, how long the name of an account may be, which of the settings names the `plan`, which `languages` an
account can have there, and what `options` of a product may set besides. Staff who accept an order choose among these
languages, and `create` finds the choice in `account.owner.language`. Nobody has to choose, and then it is the language of
the customer, which can also be one that the panel does not have. If a customer is one user at the panel, who gets into all that is theirs, it says
`oneUser: true`, and wsctl gives no service there to another customer. If it makes machines that take an SSH key, `takesKey` says
with which settings: only then customers are asked for one, and `create` finds it in `account.sshKey`. `systems` names the
settings that say which operating system a machine gets: customers who [make one anew](integrations.md#a-machine-made-anew)
choose among the values that an option has for it, and `act.reinstall` finds the choice in `account.options`. Machines have an address of
their own. If other accounts get one too, `hasOwnAddress` says with which settings, and nobody is told the address of the server
before they order. The `driver` does the rest:

| Function                        | What it does                                                                                                                                                                                                            |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `test`                          | says whether the server is there and lets wsctl in                                                                                                                                                                      |
| `accounts`                      | lists the accounts of a server, if the panel can: staff then compare them with the services, and take over those that nobody has                                                                                        |
| `nameservers`                   | tells the name servers that domains of its accounts are led to, if the panel can: they stand in the form for a new server                                                                                               |
| `packages`                      | lists the packages or plans that the operator has set up there, with their limits, if the panel can: staff then make products of them. What it does not tell of a limit is left out, and `null` says that there is none |
| `signIn`                        | signs staff in to the panel itself, if it can                                                                                                                                                                           |
| `open`                          | gives, for a server and the settings of a product, what the rest of this table does with an account                                                                                                                     |
| `create`, `earlier`             | makes an account, or finds the one that an attempt made whose answer got lost                                                                                                                                           |
| `suspend`, `unsuspend`          | stops it, and lets it run again                                                                                                                                                                                         |
| `terminate`                     | deletes it. One that is gone already is deleted                                                                                                                                                                         |
| `change`                        | gives it what the product and the options say now                                                                                                                                                                       |
| `setPassword` or `newPassword`  | gives it a password, or has the panel choose one                                                                                                                                                                        |
| `usage`                         | tells how much disk space and traffic it uses, if the panel can. Products [can have a price for that](billing.md#paying-by-use), so traffic is what a counter shows, and never what came since the last call            |
| `machine`                       | tells what a machine does at the moment, if the panel can: whether it is on, its addresses, and what it uses of its processors, its memory and its disk. What it does not tell is `null`                                |
| `backups`                       | lists the backups of an account, restores parts of one, and has one made, if the panel can. All of it only begins there: `restored` says later what has become of it                                                    |
| `nameAddress`                   | has an address of a machine lead back to a name, or without one to that which it had at first, if the panel can. It refuses an address that is not one of the machine                                                   |
| `login`, `mail`, `links`, `act` | what only some panels can: wsctl offers it where the panel has it                                                                                                                                                       |

The [reference](#reference) says more of each. wsctl calls them again when an answer did not come, so what is done
already is no failure. Creating needs the most care: an account of the same name may be that of an earlier attempt, or somebody else's.
`create` returns what the panel calls the account, and wsctl keeps it and gives it back with every later call. If the account has
an address of its own and the panel knows it by then, `create` returns that as well, so that the customer reads it in the first mail. `Panel.once`,
`Panel.limitsOf` and `Panel.personFor` do what most panels need for that.

## A registrar

`Registrar.make` takes the settings, the `abilities` that the registrar has beyond what all have, what its registries ask
(`fields`), and `open`. Every registrar can `check`, `register`, `transfer`, `renew` and `find` a domain, and change its
name servers and its lock. An ability is a function of the same name besides these: the types ask for just those that
`abilities` names, and wsctl offers customers and staff nothing else.

What the registry of an extension wants to know besides the contacts is data, not code:

```ts
import { Registrar } from "@nmnmcc/wsctl/plugin";

export const membership = {
  key: Registrar.FieldKey.make("membership"),
  name: { en: "Membership number" },
  description: { en: "Only members of the cooperative can have a domain that ends in .coop." },
  shape: { _tag: "Line", most: 20, pattern: String.raw`\d+` },
  required: "always",
  isChangeable: false,
} as const satisfies Registrar.RegistryField;
```

With `fields: { ".coop": [membership] }`, wsctl asks for it in every form in which such a domain is ordered, checks what
is answered, keeps it with the domain, and gives it to `register` and `transfer`. A field can be a line of text, a choice,
a box to tick or a country, can be required only if another has a certain value, and says whether the registry takes a
change of it later. `Registrar.Fields` has the fields of the registries that wsctl knows, in all of its languages.

A second order costs its price again, so `Registrar.orderOnce` looks first whether the account has the domain already,
and `Registrar.isRenewed` whether it has its years.

## An access point

`AccessPoint.make` takes the settings and `open`, which gives what takes e-invoices to their recipients over Peppol:
`trial` tries the settings, `upload` hands in a document, `send` has it sent from one participant to another, and
`progress` tells later what became of it.

## A payment provider

`Gateway.make` takes the settings, how customers pay through it (`means`: `transfer`, `online`, `card` or `debit`,
which an invoice names, and an e-invoice as a transfer to the operator or as a payment through a service), what staff
switch on at the provider for its notifications, and `open`, which gives the provider for settings. It has either `checkout` or,
if customers pay by themselves and staff enter what arrives, `instructions`. What it can do besides, it says by having it:

| Function or value                            | What it does                                                                                                                                                                                                                                  |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `checkout`                                   | begins a payment: sends the customer to a page (`Redirect`), posts a form there (`Posted`), shows a form on the page (`Embedded`), shows a code that a telephone scans (`Scan`), or says that it cannot be paid in this browser (`Elsewhere`) |
| `instructions`                               | how to pay without the provider taking part: the account that a transfer goes to (`payee`), if it is one, and a text in several languages                                                                                                     |
| `notified`                                   | reads a notification, checks that it came from the provider, and answers what it tells                                                                                                                                                        |
| `returned`                                   | finds out, when the customer comes back, what became of the payment                                                                                                                                                                           |
| `refund`                                     | pays back a part or the whole of a payment                                                                                                                                                                                                    |
| `currencies`                                 | the currencies that the account takes, if not every one                                                                                                                                                                                       |
| `trial`                                      | tries the settings before they are saved                                                                                                                                                                                                      |
| `keep`, `kept`, `charge`, `change`, `forget` | keeps payment methods, and charges them later                                                                                                                                                                                                 |
| `paysFromKept`                               | says that it takes money only from what is kept for the customer. Somebody who pays with a link is then not offered it                                                                                                                        |
| `answer`, `accept`, `balance`                | answers disputes, and tells what the provider holds                                                                                                                                                                                           |
| `settlements`                                | tells what the provider has sent to the bank of the operator since a day: its name, the day, the amount, what the bank writes beside it, and which payments are in it. wsctl asks once a day, and shows it to staff alone                     |

Whoever pays is the `payer` of the payment. That can be somebody to whom the customer has sent a link, and then `holder`
is `null`: nothing of theirs is kept, neither here nor at the provider.

What the provider tells is a list of events: `Paid`, `Pending`, `Failed`, `Refunded`, `RefundFailed`, `Disputed`, and
those of kept payment methods. wsctl books them, each once, however often the provider tells them. Of a payment by
card, `Gateway.cardFrom` tells which country the card is from, as staff see at an order if it is not that of the customer.

If a payment fails, customers read why, but not in the words of the provider: these are for staff. `Failed` and
`Failure.refused` therefore take a `cause` beside the reason, one of `funds`, `expired`, `details`, `unconfirmed`,
`disallowed`, `closed`, `abandoned` and `declined`. Leave it out if the provider does not say. If it reports a card as lost or
stolen, say `declined`: whoever has the card in hand need not know.

The provider sends its notifications to `/api/gateways/<name>/notifications` and customers back to
`/api/payables/<id>/return/<name>`, or to `/api/orders/<id>/return/<name>` if they pay for what they have just ordered. All
are below `WSCTL_URL`, and wsctl gives the provider the right one with each payment. A return may be a form that the
provider posts. A provider that wants an answer to its notification other than an empty one says which, with `taken`.

## A tax authority

`Authority.make` takes the settings, the prefixes of the VAT numbers that it knows, such as `GB`, and `open`, which gives
`check`: what the authority says of a number, and of the number of whoever asks, if it keeps a record of who asked.

## Hearing of what happens

A plugin hears of what happens in wsctl: of the entries of the log of activities, under the names that
[web hooks](notifications.md) use. `listens` names the activities that the plugin hears of, and what it does with each:

```ts
import { Plugin, Tables } from "@nmnmcc/wsctl/plugin";
import { eq } from "drizzle-orm";
import { Effect } from "effect";

import { codes } from "./tables.ts";

export default Plugin.make({
  name: "counter",
  texts,
  provides: { gateways: { counter } },
  migrations: "drizzle",
  listens: {
    // A code is of no use once its invoice is paid.
    InvoicePaid: ({ activity }) =>
      Effect.gen(function* () {
        const { transaction } = yield* Tables.Database;
        yield* transaction(
          Tables.Writer.use((writer) => writer.delete(codes).where(eq(codes.payable, activity.invoiceId))),
        );
      }),
  },
});
```

It gets the entry as the log keeps it: its ID and its time, the activity with its data, the account and the person whom
it concerns, and who acted (`Activity.Heard`). `Activity.Activity` is the schema of all activities.

wsctl tells a plugin after the operation is done, in a job that was ordered in its transaction. So:

- A plugin cannot stop or change what happened. If it fails, the invoice is paid all the same.
- It hears of nothing that was undone, and of everything else at least once. After a failure or a restart it can hear of
  the same entry again, so it has to cope with that. The ID of the entry stays the same.
- It can ask other systems, as nothing waits for it. It has two minutes for each entry.
- Entries can arrive in another order than they were written, as one that failed comes later. Read what matters as it is
  now, and do not conclude it from the order.

A plugin that throws, fails with `Failure.unreachable` or takes longer than its two minutes is told again, up to eight
times within about three hours. After that, or at once if it fails with `Failure.refused`, the job stands in
**Operations → Status → Health** with what the plugin said, where staff have it done again or do without. Mails,
panels and payments do not wait for plugins, which have workers of their own. A plugin that is switched off hears
nothing, and is not told later either.

## What a plugin may use

A module is given what its `open` asks for, and a plugin that hears of something what that asks for, and nothing else:

- `Http`, with the clients through which wsctl speaks to others: `verifying` demands a valid certificate, and
  `pinned` takes only the one whose fingerprint staff trust, for a server whose certificate is not valid, such as one
  that it signed itself. Each goes only where wsctl lets addresses go that someone typed in: to the internet, with
  encryption, and to the networks that whoever runs wsctl opens with
  [`WSCTL_REACHABLE_NETWORKS`](configuration.md#where-notifications-and-plugins-may-go). A panel is besides let go to the very server that
  staff have set up, wherever it is, during the calls about it. A plugin runs with the rights of wsctl, and what it may
  reach is for wsctl to decide.
- `Database`, with the [tables](#tables) of its plugin.
- The services of `effect/crypto`: digests, MACs, ciphers, signatures and random numbers.

The plugin API has what the plugins of wsctl need besides: money in the units of a provider (`Money`), XML (`Xml`),
certificates (`Certificates`), tokens of OAuth (`Http.authorized`), whether a signature or another secret is the right one
(`Sameness`, as a comparison with `===` tells by its time how much of a guess was right), and the failures of a module
(`Failure`): `refused` for what the provider refuses, which is not tried again, and `unreachable` for what may work later.

A defect of a module, or a function of it that throws, is a defect of wsctl, as one in its own code is: what was asked
fails, and the cause is in the log of wsctl.

## Testing

`@nmnmcc/wsctl/plugin/testing` opens a module with settings and plays the provider with a function from a request to an
answer, without any network. `database` gives a test a database in memory with the tables of wsctl and those that the
migrations of the plugin make, and `customer` adds a customer to it. The plugins of wsctl are tested this way. Each of the providers of China comes with a fake of its channel,
which its tests use, and with which the demo plays Alipay through Antom and WeChat Pay outside mainland China.

```ts
import { assert, layer } from "@effect/vitest";
import { database, open, problemsOf } from "@nmnmcc/wsctl/plugin/testing";
import { Effect } from "effect";

import plugin, { counter } from "../src/index.ts";

layer(database(new URL("../drizzle", import.meta.url)))("Counter", (it) => {
  it("loads", () => {
    assert.deepStrictEqual(problemsOf(plugin), []);
  });

  it.effect("shows where to pay", () =>
    Effect.gen(function* () {
      const instructions = { en: "Main street 1, from 9 to 5" };
      const { opened } = yield* open(counter, { instructions });
      assert.deepStrictEqual(opened.instructions, { payee: null, text: instructions });
    }),
  );
});
```

`Panels` and `Registrars` play those: each has a server with an account, or a domain with its owner, and `play`, which
opens a driver whose system answers as the test says, and tells what it was asked. A test of a panel makes an account
twice, as an answer can get lost, and one of a registrar orders and renews twice.

`problemsOf` says what would keep the plugin from loading, as `wsctl plugins` does, and `hear` tells a plugin of an
activity as wsctl does.

## The license

wsctl is under the GNU AGPL, version 3, and grants no exception for plugins. A plugin runs in wsctl's process, calls it
and shares its data, so the two form one program, as the Free Software Foundation [reads
it](https://www.gnu.org/licenses/gpl-faq.html#GPLPlugins). A plugin is therefore under the AGPL, version 3, or under a
license that is compatible with it, such as the GPL, version 3, Apache 2.0 or MIT. One under a permissive license keeps
it, and the whole that it forms with wsctl is under the AGPL. The plugins that come with wsctl are under the AGPL, as
their `package.json` says.

Software under another license works with wsctl as a separate program, through the [API](api.md) and [web
hooks](notifications.md).

## Reference

The modules of the plugin API, with what each exports and examples that are checked with each build, are under `plugin`
in the [pages about the source](https://nmnmcc.github.io/wsctl/docs/modules/).
