---
title: Notifications
description: How programs, chat channels and people are told of what happens in wsctl, with signed web hooks, and what is never sent.
order: 12
---

Everything that wsctl does ends with a line in its activity log: an order is placed, an invoice is paid, a service is
suspended, a ticket is opened. A notification says which of these events go where, and under which conditions.

**New destination** in **Settings → Event notifications** sets one up. It leads to one of these:

| Where to                       | What you enter                                                                                                    |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| A program                      | The address to which wsctl sends each event as JSON, [with a signature](#for-programs)                            |
| Slack, Mattermost, Rocket.Chat | The address of an incoming webhook                                                                                |
| Discord                        | The address of a webhook, from the settings of the channel                                                        |
| Microsoft Teams                | The address of a workflow that posts to a channel when a webhook request is received                              |
| Telegram                       | The token of a bot, and the ID of a chat that it is in or the name of a public channel                            |
| E-mail                         | Up to 20 addresses. [The text](mail.md#change-a-text) is the template **To chosen addresses: something happened** |

Beside each event stands how often it has happened within the last 30 days, and below the form what a message about the one
that you chose last says, by the last time that it happened.

**Send test** sends an event that says only that this is a test. **Duplicate** makes one like it, turned off, with a
secret of its own.

## Who is told of what

**Settings → Event notifications** is a table of the events, with a column for each destination and one for each administrator.
Tick a box to have an event told there. All boxes that you change take effect together when you press **Save**, for whatever happens
from then on.

- **Usual events** are those of which somebody should hear nearly everywhere, **All events** has the rest as well.
- **30 days** says how often an event has happened within that time, so that you see what a channel of your chat is in for.
- **Destinations** says how many are told of it. A red 0 stands beside a usual event of which nobody hears. A destination
  that is off is not counted.
- Below a box stands what its [conditions](#conditions) let through, such as a department.

**Administrators** get [mails](mail.md#what-is-sent-and-to-whom), and those are about topics. A topic can cover several events, whose
boxes then change together: whoever wants to hear of new tickets hears of replies in them too. There is no box where wsctl
has no mail about an event, or where their role does not let them see it. **Digest** below a box means that they get it once
a day. Everybody can change their own column here or in their profile. Whoever may change administrators can change those of
others as well, except of somebody who may do more than they do.

**Work failed** tells of [work](operating.md#work-in-the-background) that wsctl has given up, such as an account that a server
did not create. That a notification has not arrived is not among it, as that could not be told in the same way.

## Conditions

A condition holds back the events that it can apply to. If you choose the department Sales and the priority high, tickets of
other departments stay away, and payments still come, as they have no department. The condition on groups holds back everything
that belongs to no customer.

A condition on products holds back the services that staff entered by hand without one. An add-on is a service of its own,
with the service that it belongs to as `parentId`.

Customer groups, departments and products that a condition names cannot be deleted as long as it does. A status of tickets
that you remove is replaced by the one that you choose to take its place. Events about tickets have the status with its name
and with what it means, also for statuses that you added.

An amount is in the currency of your company. Amounts in other currencies are converted with the rates in **Settings →
Currencies**.

What counts is how things are when the operation is done. If a payment pays an invoice, the event about the payment already
says that the invoice is paid.

## Who may do this

Whoever may see the settings sees the notifications, and whoever may change the settings can make and change them.
Besides that, nobody can have something sent elsewhere that they may not see themselves: whoever wants to be told of
payments needs the permission for billing too, of disputes the one for disputes, and to include how to reach a customer the one for
customers. A notification that tells more than you may see can only be changed by somebody who may see all of it. If you
have one tell less, what it does not tell any more disappears from its list as well, even if it has not arrived yet.

**Where they can lead.** An address that somebody types in must not become a way into your network. So wsctl goes to
addresses of the internet only, and with encryption only. It looks at the very address that it connects to, so a name
that stands for something inside does not help, and it does not follow redirects. If a program of yours listens inside,
whoever runs wsctl can open its network with [`WSCTL_REACHABLE_NETWORKS`](configuration.md#where-notifications-and-plugins-may-go).
Nobody can do that on the pages.

## What is sent, and what never is

An event says what happened, when, who did it, the name and group of the customer, and the records that it is about:
their numbers, names, statuses, amounts and dates. [The
reference](https://nmnmcc.github.io/wsctl/docs/api/reference/staff/events/) has every event with all its fields.

These are never in it: passwords and keys, transfer codes, what people write in tickets and what staff note there, notes
about customers, and IP addresses.

How to reach the customer is in it only if you switch on **Include e-mail address, language, country and consent**: the
e-mail address, the language, the country, and whether the customer wants news and offers. With it a program can keep a
list of addresses outside of wsctl, such as at a service for newsletters. Choose **Account created**, **Account details
changed**, **E-mail address changed** and **Account closed** for that. The event about a changed address holds the new
one in any case.

**Customer erased** tells such a program to forget someone too. It has the number of the customer and nothing else about them, as nothing else
is there any more. **Accounts merged** has the number of the account that is gone, beside the one that remains. If
the two are split again, **Accounts split again** comes for each of them, with the number of the other one.

## If nothing arrives

The page of a notification says when something last arrived, how much has not, and when the next attempt is. **Undelivered**
lists what waits or was given up, with how often it was tried, and **All** has the rest as well. Each event has a page with
every attempt: when it was, what came back, and how long that took. They are kept for as many days as **Keep the module log
for** says.

If a program cannot be reached or answers with an error, wsctl tries again after 10 seconds, 30 seconds, 90 seconds and
so on, 8 times in all within about three hours. Then it gives up, and the staff get a mail. They get one for the first
event that is given up and no more until something arrives again. New events are still sent meanwhile.

Once the cause is gone, press **Send … again** on the page of the notification. It sends everything that has not arrived, also
what still waits for its next attempt, and begins with what happened first. A single event is sent again on its page.
**Copy as curl** there copies a command that sends the same event to your program from a terminal. It has no signature, as
nobody can read the secret again.

A channel of a chat that says no, such as one that was deleted, is not asked again.

## For programs

wsctl sends a `POST` with the event as JSON. Answer with any status from 200 to 299 within 15 seconds, and do what takes
longer afterwards. With 410 you say that you do not want this event any more, and wsctl does not try again.

```json
{
  "version": 1,
  "id": "01a2944f-f30e-7946-9a85-4e8ee6dc0fe2",
  "at": "2027-01-14T09:31:07.260Z",
  "by": { "kind": "gateway", "name": null },
  "activity": { "_tag": "InvoicePaid", "invoiceId": "01a2944f-e1b0-7c6f-a2b3-0d4e5f6a7b8c", "invoice": "1024" },
  "customer": {
    "id": "01a2944f-d7a1-7b3e-9c4d-1e2f3a4b5c6d",
    "name": "Kim Lee",
    "company": "",
    "group": null
  },
  "invoice": {
    "id": "01a2944f-e1b0-7c6f-a2b3-0d4e5f6a7b8c",
    "number": "1024",
    "status": "paid",
    "dueOn": "2027-01-28",
    "total": { "amount": 1200, "currency": { "code": "EUR", "decimals": 2 } },
    "balance": { "amount": 0, "currency": { "code": "EUR", "decimals": 2 } }
  },
  "link": "https://my.example.com/admin/invoices/01a2944f-e1b0-7c6f-a2b3-0d4e5f6a7b8c"
}
```

Amounts are in the smallest unit of their currency, as everywhere in [the API](api.md). `version` changes when a field goes
away or changes its meaning. New fields and new events may come without that, so leave alone what you do not know.

**The same event can come twice**, if your answer got lost or somebody sends it again. It has the same `id` then, so keep the
ones that you have seen.

**The order is not certain.** An event that had to be tried again comes after younger ones. `at` says when it happened, and
the records in it are as they were at that moment. Ask the API if you need to know how they are now.

### Check the signature

Anybody can send something to your address, so check that it comes from wsctl. Requests are signed as
[Standard Webhooks](https://www.standardwebhooks.com/) says, and there are libraries for that in most languages. The secret
begins with `whsec_`. You see it once, when you make the notification.

| Header              | What it is                                                                   |
| ------------------- | ---------------------------------------------------------------------------- |
| `webhook-id`        | The `id` of the event                                                        |
| `webhook-timestamp` | When it was sent, in seconds since 1970. Refuse what is older than 5 minutes |
| `webhook-signature` | One or more signatures with spaces between them. One of them has to be right |

Without a library: join the ID, the timestamp and the body as it came, with dots between them. Make the HMAC-SHA256 of that,
with what follows `whsec_` in the secret, read as Base64, as its key. Write it in Base64 with `v1,` in front.

```js
import { createHmac, timingSafeEqual } from "node:crypto";

const isFromWsctl = (secret, headers, body) => {
  const key = Buffer.from(secret.slice("whsec_".length), "base64");
  const content = `${headers["webhook-id"]}.${headers["webhook-timestamp"]}.${body}`;
  const expected = Buffer.from(`v1,${createHmac("sha256", key).update(content).digest("base64")}`);
  const isRecent = Math.abs(Date.now() / 1000 - Number(headers["webhook-timestamp"])) < 300;
  return (
    isRecent &&
    headers["webhook-signature"].split(" ").some((each) => {
      const given = Buffer.from(each);
      return given.length === expected.length && timingSafeEqual(given, expected);
    })
  );
};
```

### Change the secret

Press **Replace** beside the signing secret, choose for how long the former one is used as well, and give the new one to
your program. Until then, wsctl signs each event with both, so nothing is refused in between. Once your program knows the
new one, **End now** ends the former one before its time.
