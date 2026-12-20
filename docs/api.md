---
title: API
description: How a program works with wsctl over HTTP, with keys, calls to try with curl, errors, lists, amounts and limits.
order: 11
---

The pages of wsctl use an HTTP API that is open to your programs too. What you may do on the pages of the staff, a
program with your key can do as well. [The reference](https://nmnmcc.github.io/wsctl/docs/api/reference/) lists every
call.

Your own installation describes itself at `/api/openapi.json`, in OpenAPI 3.1. Tools that make clients from such a
description work with it.

There is no release of wsctl yet, so calls may still change without notice.

## A key

A key belongs to an administrator, and a program with it may do what its owner may do. So make an administrator for each
program, with a role that has only what the program needs. Then sign in as this one and make the key in **Your API keys**:

- **Where it may be used from** takes addresses or networks. Enter them if the program has a fixed place.
- The key is shown once. wsctl keeps only a digest of it.

A key has no end date. It is dead as soon as you remove it, or if its owner is marked as **Cannot sign in**. Two things a key
can never do: change how its owner signs in, and make other keys.

```bash
export WSCTL=https://my.example.com
export KEY=…

curl "$WSCTL/api/staff/self" --header "Authorization: Bearer $KEY"
```

The answer says who you are and what you may do.

## Calls

Below `WSCTL_URL`, everything for staff begins with `/api/staff`. Bodies are JSON and need the header
`Content-Type: application/json`, which curl sends with `--json`.

Make a customer. The answer is the ID of the new record, as a string in JSON. The customer gets a mail with a link to choose
a password.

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
  "gateway": "banktransfer", "reference": "2027-01-14/0042", "amount": 18000, "fee": 0, "note": ""
}'
```

Take a report as a table:

```bash
curl "$WSCTL/api/staff/reports/income/file?from=2026-12-01&until=2026-12-31" \
  --header "Authorization: Bearer $KEY" --output income.csv
```

Calls that have nothing to tell answer with status 204 and no body.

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

## Lists

Long lists come in pages of 50, the newest first:

```json
{ "entries": [], "isLast": true }
```

If `isLast` is `false`, ask for the next page with the ID of the last entry in `before`:

```bash
curl "$WSCTL/api/staff/customers?before=$LAST" --header "Authorization: Bearer $KEY"
```

Entries that are added meanwhile do not shift the pages. Most lists have filters, such as `?status=unpaid` for invoices and
`?search=` for customers.

`/api/staff/search?q=lovelace` looks in everything at once: customers, contacts, services, domains, invoices, orders, quotes,
tickets, payments and cards. It answers with the best of each kind, and only with kinds that the key may see. Every word has
to be in the record, capitals and accents do not matter, and one word must have at least three letters, or two in Chinese,
Japanese and Korean. `each` is how many of each kind are wanted, 20 if it is left out.

## Errors

| Status | Body                               | Meaning                                                                   |
| ------ | ---------------------------------- | ------------------------------------------------------------------------- |
| 400    | `{"detail": …, "errors": [ … ]}`   | The request does not fit its schema. Each error names its place in `path` |
| 401    | `{"_tag": "Unauthorized"}`         | There is no valid key, or it may not be used from this address            |
| 403    | `{"_tag": "Forbidden"}`            | The key may not do this                                                   |
| 404    | `{"_tag": "NotFound"}`             | There is no such record. Without a body, there is no such address         |
| 409    | `{"_tag": "Refused", "rule": "…"}` | A rule forbids it. `rule` names it, and the pages have a text for each    |
| 415    |                                    | The header `Content-Type: application/json` is missing                    |
| 500    |                                    | An error in wsctl. The log has it                                         |

## Trying again

If an answer gets lost, you do not know whether the call was done. There is no key for such a case that makes a second call
harmless. What helps:

- `GET` changes nothing, and can be repeated.
- A payment with the same `gateway` and `reference` is booked only once. The second call is refused with
  `transactions_reference_taken`, so take a reference that belongs to the payment and not to the call.
- An address of a customer belongs to one account. A second call to make it is refused.
- An invoice is a draft until it is issued, and it cannot be issued twice. Look for the draft before you write another one.

## Limits

There is no limit on calls as such. What is [limited on the pages](security.md#limits) is limited here too, and is refused
with the rule `too_many_attempts`. Try again after a minute or more. A body can have 2 MiB, apart from attachments.

To learn of changes, let wsctl [tell your program](notifications.md#for-programs) of them. Asking from time to time
works as well: an answer that has not changed costs wsctl very little.

## As a customer

Customers have no keys. What they do on their pages, such as placing an order, is another part of the API, below `/api`
without `staff`, and needs the session of a customer. A program of the staff with the permission for customers can begin one,
and then acts for that customer:

```bash
curl --silent --cookie-jar session --request POST "$WSCTL/api/staff/customers/$CUSTOMER/session" \
  --header "Authorization: Bearer $KEY"

curl --cookie session "$WSCTL/api/services"
```

Requests that change something with a session also need the header `Origin` with the scheme and host of `WSCTL_URL`, as
browsers send it. They are refused with 403 otherwise.

The session ends when it was not used for 12 hours, and after 7 days in any case. The log names the administrator whose key
it was.
