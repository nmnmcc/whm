# Working on wsctl

WebSystem Control, in short wsctl, is billing, provisioning and support for web hosting providers, written in TypeScript
with [Effect 4](https://effect.website), unstable modules included. Effect is the language here, not a library among
others: if it has something for a purpose, that is what we use. Read the source of the installed version before you call
something you do not know, `node_modules/effect/src` and the examples in `node_modules/effect/ai-docs`. Version 4 differs
from what you may remember.

## Where things are

| Directory                   | What is in it                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------------- |
| `src/domain`                | Schemas of everything that goes in or out, and the rules that need nothing else. Runs everywhere  |
| `src/domain/api`            | The contract of the HTTP API. One half is for customers and visitors, the other for staff         |
| `src/localization`          | Languages, formats, and all texts in `catalogs/<language>`                                        |
| `src/server`                | What wsctl does: one module per topic, the database, mails, documents, drivers for other systems  |
| `src/server/http`           | The handlers of the API, the rendering of pages, and what protects both                           |
| `src/components`            | Parts of pages that both sides share: forms, tables, lists, addresses                             |
| `src/customer`, `src/staff` | The pages of each side. `routes.ts` has every address, `pages/<area>/<Route>.ts` one page each    |
| `src/cli`                   | What the commands of the program say, and how they end                                            |
| `src/entrance`              | Signing in, passwords and two-step sign-in, for both sides                                        |
| `src/client`                | The client of the API for other programs. `packages/client` makes the package of it               |
| `src/demo`                  | A whole wsctl in a browser: the sample, some months that it lives through, and the page around it |
| `src/website`               | The website: the first page, the manual, and the reference made from the API and the comments     |
| `docs`                      | The guides of the manual. They say what is true in the same commit                                |
| `bench`                     | The comparison with other systems: `pnpm bench`. It is no test, and runs only when asked to       |
| `drizzle`                   | Migrations. The one named `ledger` holds the rules that drizzle cannot express                    |
| `test`                      | Tests, with the same folders. `test/support/world.ts` makes a small company to play with          |

Import from the same top-level folder with a relative path, from elsewhere with `#`, such as `#domain/Amount`.

## Correctness

- It comes from mechanisms, not from care: types that cannot hold a wrong state, schemas, constraints in the database, code that
  follows from a description. Before you add a check, ask which change of the model makes it needless. Before you fix a mistake,
  ask what let it in, and close that.
- An operation that changes something is `operation(...)`: one transaction, with the rules of the operator (`Office`), whoever
  acts (`Actor`), and, for what belongs to a customer, the locked account (`withAccount`). It ends with an `Activity` in the log.
  Jobs and mails are ordered in the same transaction.
- What the rules forbid is `Refused` with a `Rule`, what is not there is `NotFound`, and what was tried too often is `TooMany`.
  These and the other members of `Denial` have texts in every language. Everything else that fails is a defect.
- The records of other customers are `NotFound` to a customer. Views hold what their reader may see and nothing more.
- Money is `Amount`, a day is `CalendarDate`, a moment is `DateTime.Utc`, a secret is `Redacted`, an ID has the brand of its record.
- What a `GET` answers is kept and given again until the database changes (`database/Changes.ts`, `http/Keeping.ts`). Nobody
  declares what it depends on, as every query is seen. What an answer takes from elsewhere runs `beyond`, and is never kept.
- Text from outside is never markup, and names from outside never become paths.

## Languages and places

Every text that a person reads is in a catalog. English gives the shape, and a language that lacks a text does not compile.
Translate what is meant, as a native technical writer would: German says "Sie" and is neutral about gender, French says
"vous", Brazilian Portuguese "você", Japanese です・ます, Chinese 您 with full-width punctuation, and traditional Chinese
takes no side among its regions. [GLOSSARY.md](GLOSSARY.md) has the words that must be the same everywhere. Never glue sentences together in code.

No place is the usual one. A name is one field. An address follows its country (`src/server/Places.ts`). Numbers, money, dates,
lists and names of countries are written by `words.format`. Styles use logical properties (`margin-inline`, not `margin-left`).

## Pages

A page is a component with the name of its route. What can be known from the address, the queries or the props is not in its
state. Forms are made from the schema of what they send (`components/Form.ts`, `components/Fields.ts`), so the rules are never written
twice. Every command makes everything on the page fresh (`Everything`).

The pages wear wsctl's own design: black on white with one red, square corners, and grounds instead of frames and
shadows (`style/index.css`, `style/grounds.css`). No component library is used: menus, dialogs, selects, dates and
checkboxes are those of the browser. The floor is Baseline 2025, and what a later browser adds is used only where a page
does as well without it. `components/Record.ts`, `Editing.ts`, `Front.ts`, `More.ts` and `Filter.ts` are how pages about
one thing, short lists, forms in front of a page, menus and filters are made; `Table.ts`, `Menu.ts` and `Dialog.ts` have
lists and what opens over a page. Use what is there before you draw something new. `style/Colors.ts` makes the colours of
the pages for customers, of mails and of documents from the one of the operator; the pages for staff always look like
wsctl. Icons are drawn in `components/Icon.ts`.

Start from a page that is like yours:
`customer/pages/account/{Mails,Mail,Account,Contacts}.ts`, `staff/pages/content/Announcements.ts`.

`test/browser/pages` follows every link as a visitor, a customer and staff, and fails on errors in the console, on what
is not accessible, and on pages that do not fit a small screen or that no link leads to. `test/browser/person.ts` holds
what every page has to keep to: one main button, the sizes of type, and nothing cut off on a narrow screen.
`Browsers.test.ts` looks at some pages in Firefox and in WebKit, which is what Safari is made of.

## The website

`pnpm run site` makes it in `dist/site`: the guides in `docs`, the reference from the contract of the API, the modules from
their comments with `@effect/docgen`, and the demo. The comment beside a call, a schema or a field in `src/domain` is what the
reference and `/api/openapi.json` say of it: write it for whoever reads only that. A call without one stops the tests, and so
does one for which `src/server/http/Examples.ts` finds no example. A link that leads nowhere, or an example in a comment that is wrong, stops
it. An example imports what it shows as any other code does, and checks with `deepStrictEqual` what comes out.

The first page (`Landing.ts`, with a style of its own in `landing.css`) is for a provider who has been let down before. Each
of its screens answers one doubt, and every claim is tied to what proves it: the refusals to a test that tries them, the names
of the connections to the plugins, the speed to the newest file in `bench/results`, the command to the program. A claim that
nothing proves does not get onto the page, and what was never tried is said to be so. Its grounds are the same by day and by
night. The pictures and fonts that it needs lie in `src/website/public`, and `arrivals.ts` draws the ten thousand customers,
without whom nothing is missing. The manual and the demo lead back to it by the same name.

## Style

Code reads like prose. Names say what things are; comments say why, in short and plain sentences. The obvious solution,
completely: no dead code, no options that nobody asked for, no abstraction with one user, no copies. No `as`, no `any`, no `!`, no
`throw`. The linter enforces most of it; a rule is only silenced with a reason beside it. Change what is wrong instead of
working around it. Nothing has to stay compatible until 1.0.0 is announced: no shims, no old names beside new ones, no
redirects of old addresses, no deprecations. A migration need not carry data over, and one that is there may be changed.

## Commands

```bash
devenv up              # everything, with changes shown as they are saved
pnpm check             # format, types, lint
pnpm test [files]      # needs PostgreSQL, the fonts and a browser, which devenv provides
pnpm migration --name <what>   # after a change of src/server/database/schema
pnpm run site          # the website with its demo, in dist/site
```
