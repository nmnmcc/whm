---
title: API
description: How a program works with wsctl over HTTP, with keys, calls to try with curl, errors, lists, amounts and limits.
order: 13
---

The pages of wsctl use an HTTP API that is open to your programs too. What you may do on the pages of the staff, a
program with your key can do as well. [The reference](https://nmnmcc.github.io/wsctl/docs/api/reference/) lists every
call: what it does, who may make it, an example of what it takes and answers, and the rules that can forbid it.

Your own installation describes itself at `/api/openapi.json`, in OpenAPI 3.1. Tools that make clients from such a
description work with it: every call has a name, a summary and an example there, and every schema the name that it has in the
source of wsctl.

The description itself is free of any conditions, under [CC0](https://creativecommons.org/publicdomain/zero/1.0/): a
program that is made from it may have any license, also a closed one. wsctl and its own client stay under the AGPL. Without
an installation, take [the description of the website](https://nmnmcc.github.io/wsctl/docs/api/openapi.json).

Until version 1.0.0, calls may still change without notice.

## A key

A key belongs to an administrator. Sign in as the one for whom the program works, open **Personal API keys** in the menu of your
account, and press **New key**:

- **Validity** is 30, 90 or 365 days, or until you delete it. A program that is told `expired` needs a new one.
- **Permissions** takes [the same permissions as a role](security.md#roles), in the same table: a row for each part of wsctl, with
  boxes for **See**, **Change** and **Delete**, and beside them those for what goes further, such as **Refunds**. **Template** fills it in
  for what keys are often made for, such as **Accounting export** or **Prices for a website**, and you can change every box after that.
  **All permissions of the owner** follows your role. Choose only what the program needs: one that shows your products
  on a website needs **See** for the catalog, and no more. A key never may more than its owner may at the time.
- **Allowed networks** takes addresses or networks. Enter them if the program has a fixed place.

The key is shown once, with a call for curl that tries it, and the page tells when the first call has come, from where, and how
it was answered. wsctl keeps only a digest of the key, and its last four characters, by which you find it in the list.

A key that may only see changes nothing at all, not even what everybody may do for themselves, such as write a to-do.

The page of a key says when, from where and with which result it was last used, and how many calls came on each of the last 14 days,
with those that were refused and the time that an answer took on average. Its menu leads to what the program changed, as the log
names the key with all of that. Whoever manages the staff finds the keys of everybody under **Settings → API keys**, and can delete
them there.

A key is dead as soon as its time is over, you delete it, or its owner is **Locked**. A week before the time is over, its owner
gets a mail, and **Operations → Status → Health** says so until the key is replaced or deleted. A key cannot be changed or extended.
**Replace** on its page makes a new one with the same permissions, networks and validity, and the old one works on for 7 days, or as
long as you choose, but never beyond its own end. So the program does not stop while you give it the new key. If somebody else has
seen the old one, let it end at once. Two things a key can never do: change how its owner signs in, and make other keys.

```bash
export WSCTL=https://my.example.com
export KEY=…

curl "$WSCTL/api/staff/self" --header "Authorization: Bearer $KEY"
```

The answer says who you are and what you may do.

### What a key looks like

`wsctl_`, then 32 random bytes in Base64 for addresses, which are 43 characters, then six digits of a checksum. So a program
that looks for secrets in source code and logs knows a key for one:

```text
wsctl_[A-Za-z0-9_-]{43}[A-Za-z0-9]{6}
```

The checksum is the CRC-32 of the 43 characters, written in base 62 with the digits `0` to `9`, `A` to `Z` and `a` to `z`, and with
zeros in front. It tells a key from a text that only looks like one, without asking anybody. The keys in the reference
have a wrong one. Neither GitHub nor anybody else looks for keys of wsctl by itself yet: enter the pattern where yours takes some of
your own, such as under **Custom patterns** in the secret scanning of GitHub, or as a rule of Gitleaks. If a key was seen
where it does not belong, remove it at once.

## Calls

Below `WSCTL_URL`, everything for staff begins with `/api/staff`. Bodies are JSON and need the header
`Content-Type: application/json`, which curl sends with `--json`.

Make a customer. The answer is the ID of the new record, as a string in JSON. The account belongs to the person with that
address. Somebody new gets a mail with a link to choose a password.

```bash
curl "$WSCTL/api/staff/customers" --header "Authorization: Bearer $KEY" --json '{
  "name": "Kim Lee", "company": "", "email": "kim@example.com",
  "address": null, "phone": null, "taxId": "",
  "language": "en", "timeZone": null, "currency": "EUR", "marketing": false
}'
```

Write an invoice for this customer, and issue it:

```bash
CUSTOMER=…

INVOICE=$(curl --silent "$WSCTL/api/staff/customers/$CUSTOMER/invoices" --header "Authorization: Bearer $KEY" --json '{
  "due": "2027-01-31", "notes": "",
  "lines": [{ "description": "Consulting, 2 hours", "amount": 18000, "taxable": true }]
}' | jq --raw-output .)

curl "$WSCTL/api/staff/invoices/$INVOICE/issue" --header "Authorization: Bearer $KEY" --json '{ "announce": true }'
```

Read it, and save it as PDF:

```bash
curl "$WSCTL/api/staff/invoices/$INVOICE" --header "Authorization: Bearer $KEY"
curl "$WSCTL/api/staff/invoices/$INVOICE/document" --header "Authorization: Bearer $KEY" --output invoice.pdf
```

Enter a bank transfer that has arrived:

```bash
curl "$WSCTL/api/staff/invoices/$INVOICE/payments" --header "Authorization: Bearer $KEY" --json '{
  "gateway": "banktransfer", "reference": "2027-01-14/0042", "paidOn": "2027-01-14",
  "amount": 18000, "fee": 0, "note": "", "notify": true
}'
```

With `notify`, the customer gets a mail about it. The answer is the ID of the payment. The same call at
`/payments/consequences` books nothing, and says what would come of it: whether the invoice is paid, which charge is
called off, and what becomes credit.

Or read what your bank tells, as CAMT.052, CAMT.053, CAMT.054 or MT940. A payment that is in several files is entered
once, and what your bank paid out is not kept. With `isAutomatic`, a payment whose text names unpaid invoices, whose payer
is their customer and whose amount is what is left of them pays them at once. All others wait at `/api/staff/bank-entries`:

```bash
curl "$WSCTL/api/staff/bank-statements" --header "Authorization: Bearer $KEY" \
  --form 'input={ "gateway": "banktransfer", "isAutomatic": true }' --form "file=@statement.xml"
```

Take a report as a table:

```bash
curl "$WSCTL/api/staff/reports/income/file?from=2026-12-01&until=2026-12-31" \
  --header "Authorization: Bearer $KEY" --output income.csv
```

Calls that have nothing to tell answer with status 204 and no body. Every answer says `Cache-Control: no-store`, so that no
browser and no proxy on the way keeps what was meant for one reader. Only documents and files say something else.

## Values

- **Amounts** are whole numbers of the smallest unit of the currency: `18000` is 180.00 in euros and 18000 in yen. Where an
  answer has an amount by itself, it names the currency and its decimals too:

  ```json
  { "amount": 18000, "currency": { "code": "EUR", "decimals": 2 } }
  ```

- **Percentages** are thousandths of a percent: `19000` is 19 %.
- **Days** are written `2026-12-20` and are days in the time zone of the company. **Moments** are written in UTC, such as
  `2026-12-20T13:43:49.553Z`.
- **Texts in several languages** are objects with a field for each language, such as
  `{ "en": "Web hosting", "de": "Webhosting" }`.
- A field that can be empty has to be there all the same, as `""` or `null`.
- **Custom fields** are in `answers`, by their key: `{ "tax_office": "Berlin", "newsletter": true }`. Those that you leave out
  stay as they are. `GET /api/staff/customer-fields/asked` tells which there are.

## Lists

Long lists come in pages of 50, the newest first:

```json
{ "entries": [], "isLast": true }
```

If `isLast` is `false`, ask for the next page with the ID of the last entry in `before`:

```bash
curl "$WSCTL/api/staff/transactions?before=$LAST" --header "Authorization: Bearer $KEY"
```

The list of customers can be put in order: `?order=name` begins with A, and `?order=-name` with Z. The same goes for `owed`,
`lastSignIn` and `nextDue`, and in the list of invoices for `number`, `issuedOn`, `dueOn`, `total` and `balance`. These lists
answer `next` in place of `isLast`, which is `null` at the end, and otherwise the text to put into `before` for the next page.
That text names the order as well.

Entries that are added meanwhile do not shift the pages. Most lists have filters, such as `?status=unpaid` for invoices and
`?search=` for customers.

`/api/staff/search?q=lovelace` looks in everything at once: customers, contacts, services, domains, invoices, orders, quotes,
tickets, projects, servers, payments, disputes, cards and errors of wsctl. It answers with the best of each kind, and only with kinds that the key may see. Every word has
to be in the record, capitals and accents do not matter, and one word must have at least three letters, or two in Chinese,
Japanese and Korean. `each` is how many of each kind are wanted, 20 if it is left out. A key that may see customers also finds what
they have by them. `/api/staff/search/list?q=lovelace` has the same in one list, in parts like any other, with the number of
results of each kind, and `kind=Invoice` takes one kind out of it.

## Errors

An error has a status, and a body in JSON that says what is wrong and what helps:

```json
{ "_tag": "Refused", "rule": "account_closed", "message": "Account closed" }
```

`message` is for people. It is what the pages say in the same case, in the language that the header `Accept-Language` asks for.
Everything else is for your program, and is the same in every language.

| Status | Body                                              | Meaning                                                                                   |
| ------ | ------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 400    | `{"detail": …, "errors": [ … ]}`                  | The request does not fit its schema. `errors` has all that is wrong, each with its `path` |
| 401    | `{"_tag": "Unauthorized", "why": …}`              | There is no valid key. `why` says [what is wrong with it](#no-valid-key)                  |
| 403    | `{"_tag": "Forbidden", "why": …, "needs": [ … ]}` | You may not do this. `why` says [what is in the way](#not-allowed)                        |
| 404    | `{"_tag": "NotFound"}`                            | There is no such record                                                                   |
| 404    | `{"title": …, "detail": …}`                       | There is no such call                                                                     |
| 405    | `{"title": …, "detail": …}`                       | The address is right, but the method is not. The header `Allow` has those that are        |
| 409    | `{"_tag": "Refused", "rule": …}`                  | A rule forbids it. `rule` names it, and the reference has those of each call              |
| 413    | `{"title": …}`                                    | The body has more than 2 MiB                                                              |
| 415    | `{"title": …, "detail": …}`                       | The body has another format than the call reads. The header `Accept` names the right one  |
| 428    | `{"_tag": "Unproven", "puzzle": { … }}`           | You have no key, and wsctl asks for [the solution of a puzzle](#a-puzzle)                 |
| 429    | `{"_tag": "TooMany", "until": …}`                 | You have tried this too often. See [Limits](#limits)                                      |
| 500    | `{"detail": …, "instance": …}`                    | wsctl has made a mistake. `instance` is the [code](#find-a-call-in-the-log) for the log   |

Bodies with a `title` are problem details after RFC 9457, with the type `application/problem+json`.

### No valid key

| `why`       | What is wrong                                                                             |
| ----------- | ----------------------------------------------------------------------------------------- |
| `unknown`   | The header `Authorization` is missing, or the key was removed or belongs to another wsctl |
| `malformed` | It is no key of wsctl, or a part of it is missing or wrong. Copy it again as a whole      |
| `expired`   | The time of the key is over. Make a new one                                               |

### Not allowed

| `why`         | What is in the way                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------- |
| `permission`  | You do not have a permission. `needs` names it as [the roles](security.md#roles) do, such as `catalog.change` |
| `network`     | The key works in other networks only                                                                          |
| `read_only`   | The key may only see, and the call changes something. It takes a key with one permission that goes further    |
| `blocked`     | [Nobody](security.md#block-list) in your network gets an answer                                               |
| `in_person`   | Only a person can do this for themselves, never a program                                                     |
| `owner`       | Only the owner of the account can do this                                                                     |
| `second_step` | The person has to set up a second step for signing in first                                                   |
| `other_site`  | The header `Origin` [is missing](#as-a-customer), or names another website                                    |

### Find a call in the log

Every answer has the header `traceparent`, as the W3C describes it:

```http
traceparent: 00-4f2a1b3c5d6e7f8091a2b3c4d5e6f708-00f067aa0ba902b7-01
```

If something goes wrong in wsctl itself, the first eight characters of the long number are the code that people see and that a
program finds in `instance`. The search of the staff finds the call by it, and the [log](operating.md#watching-it) has the cause
in a line with `code=4f2a1b3c`.

A call that sends the header `traceparent` itself becomes a part of the trace that it names. So whoever collects traces sees what
your program and wsctl did for each other in one place.

## Trying again

If an answer gets lost, you do not know whether the call was done. So give every call that makes something, which are those with
`POST`, a key of its own in the header `Idempotency-Key`. If there is no answer, send the same call with the same key again. wsctl
does it once and answers both alike:

```bash
curl "$WSCTL/api/staff/invoices/$INVOICE/issue" --header "Authorization: Bearer $KEY" \
  --header 'Idempotency-Key: "8e03978e-40d5-43e8-bc93-6894a57f9324"' --json '{ "announce": true }'
```

- A key has up to 255 characters without spaces. Take something random such as a UUID, or something that belongs to what you do,
  such as the number of the order in your shop.
- wsctl keeps the answer for a day at least. One that comes again has the header `Idempotent-Replayed: true`.
- What came first may still be running. The second call waits up to ten seconds for its answer, and then is refused with the rule
  `in_progress`. If that stays so for longer than the call can take, wsctl was stopped in the middle of it. Look whether it was
  done before you take another key.
- A call that was refused before it changed anything is not kept. Mend what was wrong and send it with the same key.
- A key that comes with another address or another body is a mistake of your program, and gets status 422. The files of a form are
  not compared.
- Keys are your own: nobody else sees your answers with them. So they need a key of the API or a session. Whoever has neither
  gets status 400.

`GET`, `PUT`, `PATCH` and `DELETE` need no such key, as doing them twice changes no more than doing them once.

## Limits

There is no limit on calls as such. What is [limited on the pages](security.md#limits) is limited here too. Whoever tries it too
often gets an answer with status 429, which says when it goes on:

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 87
RateLimit-Policy: "order";q=30;w=3600
RateLimit: "order";a=0;w=87
Content-Type: application/json

{
  "_tag": "TooMany", "policy": "order", "limit": 30, "seconds": 3600, "until": "2026-12-20T13:45:16.553Z",
  "message": "Too many attempts; possible again at 14:46"
}
```

Wait for as many seconds as `Retry-After` has. The other two headers are those of
[a draft of the IETF](https://datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/): this may be done 30 times in 3600
seconds, and there is another try in 87. Tries come back one by one, not all at once.

A body can have 2 MiB, apart from attachments and the files of [an import](moving-in.md#by-a-program).

To learn of changes, let wsctl [tell your program](notifications.md#for-programs) of them. Asking from time to time
works as well: an answer that has not changed costs wsctl very little.

## TypeScript

The package `@nmnmcc/wsctl-client` has every call with its types, and is made with [Effect](https://effect.website) as wsctl
itself is. What stands above about trying again and about limits, it does by itself. A call is named after its group and
itself in the reference, such as **Add invoice** under **Billing**:

```ts
import { Client } from "@nmnmcc/wsctl-client";
import { Amount } from "@nmnmcc/wsctl-client/domain/Amount";
import { CalendarDate } from "@nmnmcc/wsctl-client/domain/CalendarDate";
import type { CustomerId } from "@nmnmcc/wsctl-client/domain/Ids";
import { Config, Effect } from "effect";

/** Writes the invoice for an order in your shop. */
export const bill = Effect.fn(function* (customer: CustomerId, order: number) {
  const wsctl = yield* Client.make({ url: yield* Config.URL("WSCTL_URL"), key: yield* Config.Redacted("WSCTL_KEY") });
  const lines = [{ description: "Consulting, 2 hours", amount: Amount.make(18000), taxable: true }];
  return yield* wsctl.staffBilling
    .addInvoice({ params: { id: customer }, payload: { due: CalendarDate.make("2027-01-31"), notes: "", lines } })
    .pipe(Client.once(`order-${order}`));
});
```

`Client.once` gives the call [a key](#trying-again) that you can tell again. So if your program is stopped before it has the
answer, it can begin from the start, and there is one invoice for the order.

Each release of wsctl has the package as a file that npm takes:

```bash
npm install https://github.com/nmnmcc/wsctl/releases/download/v0.1.0/nmnmcc-wsctl-client-0.1.0.tgz
```

Until version 0.1.0 is released, `pnpm --dir packages/client pack` makes that file in a copy of the source.

## A puzzle

A few calls are open to everybody and still make something, such as a ticket of somebody without an account. wsctl
[asks strangers for some work](security.md#people-and-programs) first, so that nobody makes them by the thousand:

```json
{ "_tag": "Unproven", "puzzle": { "_tag": "Work", "challenge": "…", "bits": 16 } }
```

Find a number for which the digest of the challenge, a dot and the number begins with so many zero bits. Then make the same call
again, with what you have found in the header `wsctl-captcha`. It is good for one call, for ten minutes.

```ts
import { createHash } from "node:crypto";

export const solve = ({ bits, challenge }: { bits: number; challenge: string }): string => {
  for (let number = 0; ; number += 1) {
    const solution = `${challenge}.${number}`;
    if (createHash("sha256").update(solution).digest().readUInt32BE() >>> (32 - bits) === 0) return solution;
  }
};
```

The package for TypeScript does that by itself. If the operator has another service check who is a person, the puzzle has the `_tag`
`Widget`, and only a person can solve it.

## As a customer

Customers have no keys. What they do on their pages, such as placing an order, is another part of the API, below `/api`
without `staff`, and needs the session of a customer. A program of the staff whose key may act as a
customer can begin one, and is then [in the account](security.md#staff-in-the-account-of-a-customer) for as many `minutes` as it
says, at most 480. With `mayChange` it needs a `reason`, which the customer reads. `as` is the ID of a member to be there as that one, or
`null` for the owner:

```bash
curl --silent --cookie-jar session --request POST "$WSCTL/api/staff/customers/$CUSTOMER/session" \
  --header "Authorization: Bearer $KEY" \
  --json '{ "as": null, "mayChange": true, "minutes": 60, "reason": "Orders from the shop" }'

curl --cookie session "$WSCTL/api/services"
```

Requests that change something with a session also need the header `Origin` with the scheme and host of `WSCTL_URL`, as
browsers send it. They are refused with 403 otherwise.

What is for the customer alone, such as a new member and all that a person has to [confirm
first](security.md#before-what-weighs-much), answers such a session with 403 and `{"_tag": "Forbidden", "why": "in_person"}`. The
calls for staff do much of that with the key alone.

The session ends once the minutes are over, and when the key does. It works only in the networks of the key, and only as long
as the key may act as a customer. The log names the administrator whose key it was.

## Lead someone in from a portal

If people sign in at a portal of yours already, it can bring them to a page of wsctl without a second password. Switch
on **Links that sign customers in** under **Sign-in and security** in the settings. A key with the permission
**Sign-in and contacts** then asks for a link when somebody wants to go on:

```bash
curl --request POST "$WSCTL/api/staff/customers/$CUSTOMER/entry-links" \
  --header "Authorization: Bearer $KEY" --json '{ "to": "/invoices" }'
```

The answer has the `url` to which the portal redirects the browser. It signs in the owner of the account, or whoever of its
contacts `userId` names, and leads to the page in `to`, which can be any page for customers, such as `/checkout` or
`/services/…`. It works once, for five minutes. After that it leads to a page that says when and with what it was used, and
back to the portal.

Whoever has the link is in, without a password or a second step. So make it only when it is used, and never send it in a mail.
Only for [what weighs much](security.md#before-what-weighs-much), and to change how they sign in, do they have to show first who
they are.
The [links in cPanel](integrations.md#links-back-to-wsctl) ask for such links by themselves.
Customers can refuse such links on the page of their account, and for an account that is closed there are none.
