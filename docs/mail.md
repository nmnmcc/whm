---
title: Mail
description: Which mails whm sends and to whom, how to change their texts, and how mails to your support address become tickets.
order: 7
---

whm hands its mails to the mail server in `WHM_SMTP_HOST`. Without that variable it writes them to the log and sends nothing.
What was sent, and what was not and why, is in **Logs → Sent mails**. A mail that the server did not take is tried again for
about three hours, and then is in **Logs → Failed work**.

So that your mails arrive, the domain of `WHM_MAIL_FROM` needs the records for SPF, DKIM and DMARC that your mail server asks
for. whm does not sign mails itself.

## What is sent, and to whom

| Mail                                                                      | When                                                             |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Welcome to a new customer                                                 | Somebody has registered                                          |
| Invitation to an account                                                  | Staff made an account, or somebody lets a contact sign in        |
| Confirm the e-mail address, Reset the password, E-mail address changed    | As the names say                                                 |
| Order confirmation                                                        | An order was placed                                              |
| New invoice                                                               | An invoice was issued on which something is left to pay          |
| Payment reminder, Overdue notice                                          | [By your rules](billing.md#a-renewal-from-invoice-to-suspension) |
| Payment received, Automatic payment failed                                | An invoice was paid, or a stored card was declined               |
| Service ready, Service suspended, Service active again                    | The panel has done it                                            |
| Domain registered, Domain transferred, Domain renewed                     | The registrar has done it                                        |
| Request received, Reply to a ticket                                       | A ticket was opened, staff answered                              |
| Quote                                                                     | Staff sent it                                                    |
| Commission paid out                                                       | A commission became credit                                       |
| To staff: new order, To staff: message in a ticket, To staff: failed task | Somebody should look                                             |
| To staff: cancellation requested, To staff: account details changed       | A customer did that. Staff who do it themselves cause no mail    |
| To staff: summary of the daily work                                       | The first daily work of a day has ended                          |
| To staff: ticket given to someone                                         | A colleague has chosen who looks after a ticket                  |

**Customers** get mails in their language. **Contacts** get copies of the kinds that are chosen for them: general, invoices,
services, domains and support. Mails with a link to a password go to the person alone.

**Staff** choose in their profile what they get mails about: messages in tickets, new orders, cancellations and
changed details of customers, failed tasks, and a summary of the daily work. Everybody reads
them in their own language, and only hears of what their [role](first-steps.md#9-colleagues) lets them see.

- A message in a ticket goes to all who work for its department, and to whoever works for all departments. Once someone has the
  ticket, it goes to them alone.
- The address of the department is told of each message too, for teams that share a mailbox.
- What nobody among the staff would get goes to the **Company e-mail address**, so that nothing is missed.

The mails about invoices and quotes have the document with them, as PDF. Every mail ends with the name and the address of
your company and the links of your pages. Mails have no pictures, and whm does not track who opens them.

A mail is written at the moment when it goes out. What is no longer true by then is not sent, such as the reminder of an
invoice that was paid a minute ago.

## Change a text

**Setup → Mail templates** lists every mail. Each has a text for each language. Until you change one, it has the text that
comes with whm, and **Back to the text of whm** leads back to it. **Send me a test** sends what is in the form to your own
address. **Switch it off** stops a mail for everyone, so think twice about the one that resets passwords.

Texts are plain, without HTML. Words in double braces are replaced. This is the whole of it:

```text
{{greeting}}

Your service {{product}}{{#domain}} for {{domain}}{{/domain}} is ready.

{{signature}}
```

- `{{product}}` becomes the name of the product. The page lists what each mail knows.
- What stands between `{{#domain}}` and `{{/domain}}` is only sent if there is a domain, and between `{{^domain}}` and
  `{{/domain}}` only if there is none.
- Every mail knows `{{greeting}}`, `{{name}}`, `{{company}}` and `{{signature}}`.

A text with a word that the mail does not know is refused, so a typing error never reaches a customer.

A product can have a welcome of its own: write it in **Setup → Welcome mails** and choose it at the product.

## Write to customers

- **Write a mail** on the page of a customer is for one of them.
- **Customers → Mailing** is for all, for a group, for those with a product, or for those on a server, at once. Use it for
  news of works on one server. **Check who gets it** counts before you send.
- **Customers → Campaigns** is for many, chosen by conditions, sent in portions that you can stop.
- **Customers → Follow-ups** go out by themselves, some days before or after something.

Mark the mail with **This is news or an offer** if it is one. Then only those get it who have said that they want such mails,
and each has a link to unsubscribe. The law of many countries demands both. Closed accounts never get any of these mails.

Each customer gets the text in their language, and where that is missing, the first one. **Send it to me** sends you the text
of one language with your own name in it.

### Conditions

Campaigns and follow-ups say whom they mean in the same way. What you leave empty makes no difference, and of several ticks in
one list one has to apply:

- the status of the account, its group, the country of its address, its language, and the days between which it was
  registered,
- services: of which products, with which running add-ons, on which servers, in which billing cycles and statuses, and how
  many of them, at least and at most; zero for both means those who have none,
- domains: with which extensions, in which statuses, and how many.

Every condition must apply. To mean those who have Starter and no Business, add two conditions on services. Below the
conditions stands how many customers they mean at the moment.

A group, a product, an add-on or a server that a condition names cannot be deleted while a follow-up or a campaign that has not
begun names it.

### Campaigns

A campaign is a draft until you press **Begin**, now or at a time that you enter. Until then you can change everything. When it
begins, whm settles who gets it: those whom the conditions mean at that moment. Who becomes a customer afterwards does not get
it, and who closes the account or does not want news any more before it is their turn is left out.

It then goes out in portions: **Customers at once**, and after **Minutes until the next ones** the next. The page of the
campaign says how many are waiting, on their way, sent, failed and left out, and for each customer what became of the mail
and why it failed. You can **Pause** and **Go on**, or **End early**, after which nobody else gets it. **Send the failed ones
again** offers the same mail once more to those who did not get it, and nobody gets it twice. **Make a copy** starts a new
draft with the same conditions and text, so a campaign can be sent again to whoever is meant then.

### Follow-ups

A follow-up goes out with the [daily work](operating.md#the-daily-work), a number of days

- after somebody has registered,
- after an order with services that you name was accepted,
- before a service that you name is renewed, or
- after a service that you name has ended, whether it was deleted or cancelled.

Each customer gets it once for each such event: once per order, once per renewal, once per service that ended. It applies
from the day on which you turn it on; what happened before is not made up for, also when you turn it off and on again. If
the daily work did not run for some days, the next one sends what was due on them.

A follow-up that names services can still have conditions on the customer: to win back those whose service has ended and who
have no other, add a condition on active services with zero for both.

To keep a list of addresses at a service for newsletters instead, let whm [tell a program](notifications.md#what-is-sent-and-what-never-is)
when an account is made, changed or closed.

## Tickets by mail

Customers can write to your support address, and can answer mails about tickets. The mail server hands each message to whm,
which makes a ticket of it or adds it to the one that it answers.

1. Give the department its address in **Support → Departments**.
2. Let your mail server pass the messages for that address to `whm receive` on standard input. It needs the same variables as
   `whm serve`, and should run as the same user, as it stores attachments.

A script, such as `/usr/local/bin/whm-receive`:

```bash
#!/bin/sh
set -a
. /etc/whm/whm.env
exec /usr/bin/node /opt/whm/src/main.ts receive
```

With Postfix, a transport of its own runs the script as the user `whm`:

```ini
# /etc/postfix/master.cf
whm unix - n n - 4 pipe
  flags=DRhu user=whm argv=/usr/local/bin/whm-receive

# /etc/postfix/main.cf
transport_maps = hash:/etc/postfix/transport
whm_destination_recipient_limit = 1

# /etc/postfix/transport
support@example.com whm:
```

Run `postmap /etc/postfix/transport` after that and reload Postfix. The address has to be one that Postfix takes mail for. If
a script in `/etc/aliases` starts the command instead, Postfix runs it as `nobody`, who can read neither the file with the
variables nor store anything.

whm also tells the address of the department about a new message. If everything for it goes into whm, that mail comes back, and
whm ignores it. The staff are told at their own addresses in any case.

The exit code tells the mail server what became of the message:

| Code | Meaning                                                                         |
| ---- | ------------------------------------------------------------------------------- |
| 0    | It is in a ticket, or was ignored because a program wrote it                    |
| 65   | It cannot be read, is larger than 32 MiB, is empty, or does not say who sent it |
| 67   | No department has this address                                                  |
| 75   | Try again later, for example because the database is not there                  |
| 77   | The department is **Only for customers**, and the sender is none                |

### How whm reads a message

- An answer is known by the number of the ticket in its subject, such as `[#TK2NJGA4]`. It is only added if the sender has a
  part in that ticket. From anyone else it becomes a ticket of its own.
- A message from the address of a customer, or of a contact who may use support, belongs to their account.
- Automatic answers, mailing lists and reports about mails that did not arrive are ignored, so that two programs do not write
  to each other without end.
- Attachments of a type or size that you do not allow are left out. The text is taken all the same.
- A confirmation goes to the sender, for at most five tickets within an hour.

**whm believes that a message is from whom it says.** Your mail server has to check that, with SPF, DKIM and DMARC, and to
turn away what fails. Otherwise anyone could write into the tickets of a customer whose number they know.
