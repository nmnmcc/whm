---
title: Writing a plugin
description: How a plugin brings a payment provider or a tax authority to wsctl, how it is installed, switched off and removed, and how it is written and tested.
order: 6.5
---

A plugin is a package that brings payment providers and tax authorities to wsctl. Every payment provider and every tax
authority of wsctl is one, so that there is one way for all of them: those that come with wsctl are plugins of its source,
and others are installed beside them by whoever runs the server.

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

They are in the folder `plugins` of the source, each with its tests, and they load before any other. What each needs on
the side of its provider is in [Panels, registrars and payments](integrations.md#payment-providers).

## Installing one

`WSCTL_PLUGINS` names the plugins to load besides those that come with wsctl, separated by commas: an npm package with
a version or a range, or the absolute path of a directory.

```sh
WSCTL_PLUGINS=@acme/wsctl-pay@1.4.0,/srv/wsctl/plugins/our-bank
```

`wsctl plugins install` installs the npm packages that it names into `plugins` in `WSCTL_DATA_DIR`, with a lockfile and
without running any script of theirs, and then says of each plugin whether it would load, and why not. `wsctl plugins`
says the same without installing anything. `wsctl serve` never downloads: it loads what is installed, once, when it
starts. So adding, updating or removing a plugin is a restart, as an update of wsctl is.

A plugin is loaded whole or not at all. One is left out, and wsctl starts without it, when it is not installed, when its
import fails, when its default export was not made by `Plugin.make`, when it is made for another version of wsctl, when an
English text is missing, when a setting is of no shape that a form can show, or when a name that it uses was taken by a
plugin that loaded before it. **Setup → Plugins** lists it with the reasons.

## On, off, and gone

**Setup → Plugins** lists every plugin, where it came from, what it brings with links to where each is set up, and when
a call of one of its modules last failed, with a link to those calls in **Reports → Module calls**.

- **Off**: a plugin that is switched off is loaded but asked for nothing new. Customers cannot pay through its
  providers, and its authorities are not asked. What began with it goes on: a payment under way is booked when its
  notification arrives, and a payment can be refunded. Its settings and records stay.
- **Gone**: a plugin that is no longer installed leaves its settings and records behind. They are listed under **Left by
  plugins that are gone**, with **Forget**, which deletes them. What wsctl has booked stays as it is: a payment keeps the
  name of its provider for ever.

Each payment provider and tax authority of a plugin is set up and switched on by itself, in **Setup → Payment
providers** and **Setup → Tax authorities**.

## The package

A plugin is an ES module whose default export is made by `Plugin.make`. Its `package.json` names wsctl and Effect as
peers, which wsctl gives it: every plugin imports the same Effect and the same plugin API as wsctl, wherever it lies.

```json
{
  "name": "@acme/wsctl-pay",
  "version": "1.0.0",
  "type": "module",
  "keywords": ["wsctl-plugin"],
  "exports": { ".": "./dist/index.js" },
  "peerDependencies": { "@nmnmcc/wsctl": "~0.1.0", "effect": "^4.2.1" }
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
  open: ({ instructions }) =>
    Effect.succeed({ checkout: () => Effect.succeed({ _tag: "Instructions", text: instructions }) }),
});

export default Plugin.make({ name: "counter", texts, provides: { gateways: { counter } } });
```

The name of a plugin, and the name of each module that it brings, are of lower-case letters, digits and hyphens, begin
with a letter, and are taken by nothing that loaded before. The name of a payment provider is part of its addresses, and
it is what a payment keeps, so it never changes.

## Texts

A plugin says everything in English, and in each other language of wsctl as much as it has. Whatever a language lacks is
said in English, so a language that wsctl adds stops no plugin. English gives the shape: `Plugin.texts` does not compile
when another language has a text that English does not, or one of another kind. Each module has a `label`, one line
`about` it, the words of each setting, and for a payment provider the button `pay` with which customers pay through it.
Translate what is meant, as a native technical writer would, with the [words that wsctl
uses](https://github.com/nmnmcc/wsctl/blob/main/GLOSSARY.md).

```ts
import { Plugin } from "@nmnmcc/wsctl/plugin";

const counter = {
  label: "Pay at the counter",
  about: "Customers pay in the shop. Staff enter what they paid.",
  pay: "Pay at the counter",
  settings: { instructions: { label: "Where and when", hint: "The address and the opening hours of the shop." } },
};

export const texts = Plugin.texts({
  en: { about: "Payment in the shop.", gateways: { counter } },
  de: {
    about: "Zahlung im Geschäft.",
    gateways: { counter: { label: "Zahlung an der Kasse", pay: "An der Kasse zahlen" } },
  },
});
```

## Settings

Settings are a struct of shapes from `Setting`, which the forms of **Setup** know how to show: `Line`, `OptionalLine`,
`Text`, `Secret`, `SecretText`, `Flag`, `Number`, `Choice` and `Translated`. A shape may be narrowed with a check of its
own, such as a pattern. Secrets are sealed before they are stored and are never shown again; a form that leaves one
empty keeps it. When what staff entered does not fit, the settings are not saved, and wsctl names the settings that are
wrong.

A module that is switched on is opened with its settings once before they are saved, and its `trial`, if it has one, is
run: settings that do not work are not saved. wsctl keeps a module open for as long as its settings stay the same, so
what it keeps, such as a token that serves for hours, lasts as long.

## A payment provider

`Gateway.make` takes the settings, how customers pay through it (`means`: `transfer`, `online`, `card` or `debit`, which
an invoice names), what staff switch on at the provider for its notifications, and `open`, which gives the provider for
settings. Of the provider, only `checkout` is required. What it can do besides, it says by having it:

| Function or value                            | What it does                                                                                                                                                                                                          |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `checkout`                                   | begins a payment: sends the customer to a page (`Redirect`), posts a form there (`Posted`), shows a form on the page (`Embedded`), shows how to pay (`Instructions`), or shows a code that a telephone scans (`Scan`) |
| `notified`                                   | reads a notification, checks that it came from the provider, and answers what it tells                                                                                                                                |
| `returned`                                   | finds out, when the customer comes back, what became of the payment                                                                                                                                                   |
| `refund`                                     | pays back a part or the whole of a payment                                                                                                                                                                            |
| `currencies`                                 | the currencies that the account takes, if not every one                                                                                                                                                               |
| `trial`                                      | tries the settings before they are saved                                                                                                                                                                              |
| `keep`, `kept`, `charge`, `change`, `forget` | keeps payment methods, and charges them later                                                                                                                                                                         |
| `answer`, `accept`, `balance`                | answers disputes, and tells what the provider holds                                                                                                                                                                   |

What the provider tells is a list of events: `Paid`, `Pending`, `Failed`, `Refunded`, `RefundFailed`, `Disputed`, and
those of kept payment methods. wsctl books them, each once, however often the provider tells them.

The provider sends its notifications to `/api/gateways/<name>/notifications` and customers back to
`/api/payables/<id>/return/<name>`, both below `WSCTL_URL`, which wsctl gives the provider with each payment. A return
may be a form that the provider posts. A provider that wants an answer to its notification other than an empty one says
which, with `taken`.

## A tax authority

`Authority.make` takes the settings, the prefixes of the VAT numbers that it knows, such as `GB`, and `open`, which gives
`check`: what the authority says of a number, and of the number of whoever asks, if it keeps a record of who asked.

## What a module may use

A module is given what its `open` asks for, and nothing else:

- `Http`, with the clients through which wsctl speaks to others: `verifying` demands a valid certificate, and
  `trusting` does not, for servers that the operator has marked so.
- The services of `effect/crypto`: digests, MACs, ciphers, signatures and random numbers.
- A `KeyValueStore` of its plugin, whose records stay when the plugin is switched off and go when it is forgotten.

The plugin API has what the plugins of wsctl need besides: money in the units of a provider (`Money`), XML (`Xml`),
certificates (`Certificates`), tokens of OAuth (`Http.authorized`), and the failures of a module (`Failure`):
`refused` for what the provider refuses, which is not tried again, and `unreachable` for what may work later.

When a module dies of a defect or throws, wsctl writes the cause into the log of module calls, and the call fails as if
the provider could not be reached: a payment is offered another way, and a notification is answered with an error, so
that the provider sends it again. What no border can stop, a loop that never ends or memory that grows, stops wsctl.

## Testing

`@nmnmcc/wsctl/plugin/testing` opens a module with settings and plays the provider with a function from a request to an
answer, without any network. The plugins of wsctl are tested this way. Each of the providers of China comes with a fake of
its channel, which its tests use, and with which the demo plays Alipay through Antom and WeChat Pay outside mainland
China.

```ts
import { assert, describe, it } from "@effect/vitest";
import { computer, open, payable, problemsOf } from "@nmnmcc/wsctl/plugin/testing";
import { Effect } from "effect";

import plugin, { counter } from "../src/index.ts";

describe("Counter", () => {
  it("loads", () => {
    assert.deepStrictEqual(problemsOf(plugin), []);
  });

  it.effect("shows where to pay", () =>
    Effect.gen(function* () {
      const instructions = { en: "Main street 1, from 9 to 5" };
      const { opened } = yield* open(counter, { instructions });
      assert.deepStrictEqual(yield* opened.checkout(payable, computer), { _tag: "Instructions", text: instructions });
    }),
  );
});
```

`problemsOf` says what would keep the plugin from loading, as `wsctl plugins` does.

## The licence

wsctl is under the GNU AGPL, version 3, and so are the plugins that come with it. Whether a plugin that wsctl loads has to
be under the AGPL as well is not settled here.

## Reference

The modules of the plugin API, with what each exports and examples that are checked with each build, are under `plugin`
in the [pages about the source](https://nmnmcc.github.io/wsctl/docs/modules/).
