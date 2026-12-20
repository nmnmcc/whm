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
| To staff: ticket given to someone                                         | A colleague has chosen who looks after a ticket                  |

**Customers** get mails in their language. **Contacts** get copies of the kinds that are chosen for them: general, invoices,
services, domains and support. Mails with a link to a password go to the person alone.

**Staff** choose in their profile what they get mails about: messages in tickets, new orders, and failed tasks. Everybody reads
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
- **Customers → Mailing** is for all, for a group, for those with a product, or for those on a server. Use it for news of
  works on one server. **Check who gets it** counts before you send.

Mark the mail with **This is news or an offer** if it is one. Then only those get it who have said that they want such mails,
and each has a link to unsubscribe. The law of many countries demands both.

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

| Code | Meaning                                                                                                                  |
| ---- | ------------------------------------------------------------------------------------------------------------------------ |
| 0    | It is in a ticket, or was [ignored](#what-became-of-a-mail)                                                              |
| 65   | It cannot be read, is larger than 32 MiB, is empty, or does not say who sent it                                          |
| 67   | No department has this address                                                                                           |
| 75   | Try again later, for example because the database is not there                                                           |
| 77   | The department is **Only for customers**, and the sender is none, or the ticket is closed and mails do not open it again |

### How whm reads a message

- An answer is known by the number of the ticket in its subject, such as `[#TK2NJGA4]`, or else by what its headers say that it
  answers. It is added at once if its sender has a part in that ticket. From anyone else it
  [waits for the staff](#mails-from-others).
- It opens a closed ticket again. Switch off **A mail opens a closed ticket again** in **Setup → Settings → Support** to have
  it refused instead. Its sender is told to write a new message.
- A message from the address of a customer, or of a contact who may use support, belongs to their account.
- Mails about tickets begin with the line "Please write your answer above this line", in the language of the reader. What
  stands below it is left out, with the words by which a mail program introduces what it quotes. If somebody answers below
  the quotation, or passes a mail on, nothing is lost: the text is taken as it is.
- Automatic answers, mailing lists and reports about mails that did not arrive are ignored, so that two programs do not write
  to each other without end.
- Attachments of a type or size that you do not allow are left out. The text is taken all the same.
- A confirmation goes to the sender, for at most five tickets within an hour.
- With **Copies to those whom a mail names in Cc** in the settings, these people get the answers as well and can write to the
  ticket, up to 20 of them. They hear nothing before someone of the staff has answered.

### What became of a mail

**Logs → Received mails** has every mail that came in, with its whole text, and what became of it:

- **New ticket** and **Answer** lead to the ticket. There, **Whole mail** leads back, for example to what was left out below
  an answer.
- **Waits in a ticket**: its sender [has no part there](#mails-from-others).
- **Ignored**: a program wrote it, it came from an address of your own, it is [unwanted](#unwanted-mail), or its sender has
  written ten mails within 15 minutes already.
- **Refused**: the mail server has told its sender why. The files of such a mail are not kept.

Mails leave the log after **Keep received mails (days)**, except those that still wait. What is in a ticket stays there.

### Mails from others

Someone answers from another address, or a colleague to whom they have passed the mail on. whm cannot know whether they may
write there. So it puts the mail into the ticket where only the staff see it, and tells them. On the page of the ticket you
can

- **Let in** the mail, so that everyone in the ticket sees it,
- **Let in and send copies**, so that its sender gets the answers from now on and can write to the ticket,
- **Dismiss** it, or **Block sender**.

The same happens to a mail of a customer if your mail server notes in `Authentication-Results` that DMARC has failed, as its
sender is probably forged.

### Unwanted mail

**Support → Unwanted mail** has filters: the address of a sender, everyone at `@example.com`, the beginning of a subject, such
as the mark of a spam filter, or words in the subject or the text. A mail that matches one is ignored, and stands in the log
with the filter that applied. **Block sender** in a ticket adds a filter for an address. Filters are for mails only: whoever is
blocked can still use the pages.

### Staff answer by mail

Whoever gets a mail about a ticket can simply answer it. The answer goes to the customer under the name of the administrator,
as if it was written on the page, and the ticket is **Answered**.

Such a mail has a mark in its headers that only whm can make, and that the answer repeats. It is good for one administrator
and one ticket, for 30 days. So an answer only counts as one of the staff if

- it answers the mail that whm sent to this administrator, from the same address,
- the administrator can still sign in, and may see the ticket,
- it goes to the department that the ticket is in, and is not a mail that was passed on.

Anything else from that address is treated like a message from a stranger, so that it waits in the ticket. The department needs an **E-mail address** for
this, as answers go there.

**whm believes that a message is from whom it says.** Your mail server has to check that, with SPF, DKIM and DMARC, and to
turn away what fails. Otherwise anyone could write into the tickets of a customer whose number they know.
