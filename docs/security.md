---
title: Security
description: How wsctl protects accounts, secrets and money, what it leaves to you, and what it stores about people.
order: 10
---

## Signing in

**Passwords** have at least ten characters. There are no rules about which characters, as length counts more. wsctl
keeps only a hash of them, made with argon2id.

**Two-step sign-in** asks for a code from an authenticator besides the password. Staff, customers and contacts switch it on
for themselves in **Sign-in and security**. It cannot be demanded of anybody, so ask your staff for it, and look in **Setup →
Administrators** who has it. Staff can remove it from a customer who has lost the authenticator. Whoever does that has to be
sure whom they are talking to.

**Sessions** end by themselves:

|           | Without being used | In any case after |
| --------- | ------------------ | ----------------- |
| Staff     | 12 hours           | 7 days            |
| Customers | 14 days            | 90 days           |

The browser keeps a random token in a cookie that scripts cannot read and that is only sent over HTTPS. The database has only
a digest of it. Whoever changes their password is signed out everywhere else.

**Links** in mails work once: for an hour to reset a password, for a day to confirm an address, for seven days to accept an
invitation.

**Staff can act for a customer**, with **Act for this customer**. They see what the customer sees, and the log names the
administrator for all that is done that way. It ends when they sign out as staff.

## Roles

A role is a list of permissions, and each administrator has one role. A permission lets its owner see and change a part of
wsctl. Three are separate because more depends on them: **Refunds**, **Close accounts** and **Administrators**.

Nobody can give away more than they have: not in a role, not with an account, not with an API key. There is always at least
one administrator who may do everything. The database refuses to let the last one go.

**Customers** decide the same for their contacts: who may sign in, and what each may use. What belongs to other customers
does not exist for a customer, and that is also what the API says.

## Limits

| What                                 | How often                                                                           |
| ------------------------------------ | ----------------------------------------------------------------------------------- |
| Signing in                           | 10 times in 15 minutes for an address from one visitor, and 100 times for a visitor |
| Codes of an authenticator            | 10 in an hour                                                                       |
| Links for a new password             | 5 in an hour                                                                        |
| New accounts                         | 10 in an hour for a visitor                                                         |
| Orders, and attempts to pay          | 30 each in an hour for a customer                                                   |
| Search for domains                   | 30 in a minute for a visitor                                                        |
| Tickets of people without an account | 10 in an hour for a visitor                                                         |
| Mails to the departments             | 10 in 15 minutes for an address                                                     |

A visitor is an IP address, or a network of the size /64 with IPv6. Each process of wsctl counts for itself, and a
restart begins anew. The address is right only if [`WSCTL_TRUSTED_PROXIES`](configuration.md#where-it-listens) is.

wsctl has no captcha, and no limit on how many pages somebody reads. If you need that, it is a task for the web server
in front.

## Secrets

What wsctl has to read again, such as the token of a server, is [sealed with your key](configuration.md#the-secret-key).
It is never shown again, not to staff either. There are two exceptions: the password of a service, which staff with the
right permission can look at, and the log keeps that they did, and the transfer code of a domain.

Passwords and keys are left out of **Module calls**, of **Sent mails**, and of the [copies](mail.md#sender-copies-and-files) of
mails. A welcome mail does have the password of the service
in it. If you do not want that, take `{{password}}` out of its [text](mail.md#change-a-text).

## Where wsctl goes

wsctl connects to the systems that you set up: panels, registrars, payment providers, the mail server. Those that lead
somewhere by an address that staff type in freely are [notifications](notifications.md#who-may-do-this). They go to the
internet only, unless you open a network of your own with
[`WSCTL_HOOK_NETWORKS`](configuration.md#where-notifications-may-lead).

## What the pages allow

Pages are plain HTML from wsctl itself. The content security policy forbids scripts, styles, pictures, fonts and frames
from anywhere else. No page can be shown within another one. What people write is always text and never becomes markup.

A request that changes something has to come from a page of wsctl itself, and is refused otherwise. Programs use
[keys](api.md), which browsers do not send by themselves.

## What the database refuses

These rules are constraints and triggers in PostgreSQL. They hold whatever the program above them does, and also for somebody
who writes SQL by hand:

- Payments, refunds and entries of credit cannot be changed or deleted. A mistake is corrected with another entry.
- More than was paid cannot be refunded.
- The credit of a customer and what an invoice has received are sums of those entries, and cannot be set to anything else.
- An invoice that has a number keeps it, and cannot be deleted.
- An invoice that is paid, refunded or cancelled cannot be changed.
- The total of an invoice is that of its lines and taxes, and an invoice is paid exactly when its total is there.
- The same payment of the same provider cannot be booked twice.
- An address signs in to one account only.
- The currency of a customer is fixed once there is an order, an invoice or credit.

## What you have to do

- Keep the operating system, Node.js, PostgreSQL and wsctl up to date. There are no releases and no list of
  announcements yet, so watch the [repository](https://github.com/nmnmcc/wsctl).
- Let nobody but the web server reach wsctl, and nobody but wsctl reach PostgreSQL.
- Protect `/etc/wsctl/wsctl.env`. With it and the database, one can read the credentials of your panels and mail
  accounts.
- Give wsctl no more than it needs at other systems: the token of a reseller instead of `root` if that is enough, a
  restricted key at Stripe.
- Give each colleague an account and a role of their own.
- Make [backups](operating.md#backups), and try to restore one.
- If you take in [tickets by mail](mail.md#tickets-by-mail), let the mail server check who a message is from.
  Administrators can [answer by mail](mail.md#staff-answer-by-mail), which takes their address and what stands in the
  mail that wsctl sent to them. Ask your colleagues not to forward such mails to others.

If you find a hole in wsctl, please tell the maintainers before you tell everyone.

## Personal data

wsctl stores of a customer: name, company, addresses, phone number and tax number; what they ordered, paid and wrote;
the mails that they got; what they did, with the time and the IP address; and for domains the data of the registrant.

Some of it goes to others, because it has to: to the registrar (the registrant of a domain), to the payment provider (the
invoice with name and address), to the panel (the name and the e-mail address), to your mail server or the provider of your
mail accounts, to a tax authority that you have switched on (the VAT number, with your own), to where your
[notifications](notifications.md#what-is-sent-and-what-never-is) lead, and to a collector of OpenTelemetry if you have one.

wsctl sends nothing to its makers.

If a customer asks for their data or for its deletion, you have to know this:

- **There is no export of all that is stored about a person.** Customers see most of it in their account, and can save
  invoices as PDF. The rest can be read [through the API](api.md).
- **There is no deletion of a customer.** **Close the account** ends the sign-in and keeps the records. In most countries
  invoices have to be kept for years anyway. What you have to remove before that can be overwritten in the account by hand.
  The invoices keep what they were issued with.
- The activity log, the sent mails, the tickets and their attachments are kept until you say otherwise: **Setup → Automation**
  has an age for each, at which the daily work deletes it. Tickets and attachments go only when the ticket is closed. Nothing is
  deleted before 30 days, so that a slip costs no log in the next night. Calls to other systems are deleted after **Keep the log
  of other systems (days)**, and the log of the mails that came in after **Keep received mails (days)**.

Which law applies to you, and what your privacy notice has to say, wsctl does not know.
