---
title: What wsctl is
description: What wsctl does for a web hosting provider, what it does not do, how far along it is, and where to go from here.
order: 1
---

WebSystem Control, in short wsctl, is billing, provisioning and support for web hosting providers. Customers order
hosting, servers and domains in a store, pay for them, and look after them in their account. Staff work at `/admin`. In
between, wsctl writes the invoices, takes the payments, sets up accounts at your panels, registers domains, sends the
mails, and suspends what is not paid.

It is one program and one PostgreSQL database. It is free software under the
[GNU AGPL, version 3](https://github.com/nmnmcc/wsctl/blob/main/LICENSE). There is no license key, and no limit on how many
customers you have.

You can look at it without installing anything. The [demo](https://nmnmcc.github.io/wsctl/demo/) is a whole wsctl that
runs in your browser, with its database. You are a customer and one of the staff in it, read every mail that it sends, and
can let a day or a month pass to see what wsctl does by itself. What you do there reaches nobody.

## What it does

| Area                              | What there is                                                                                                                                                                                                                                                                                         |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Store                             | Products compared side by side, with options, add-ons and quantities, domains to register and transfer, promotions, prices in several currencies                                                                                                                                                      |
| Billing                           | Invoices and pro forma invoices, credit and debit notes, numbers without gaps, renewals, proration, taxes, credit, late fees, refunds, work by the hour, traffic and disk space by use, quotes, changes of plan, PDF documents, [e-invoices](billing.md#e-invoices) in XRechnung, Factur-X and Peppol |
| Payments                          | Stripe, PayPal, Mollie, Authorize.net, GoCardless, Alipay, WeChat Pay, UnionPay and bank transfer as plugins, paid on your own pages or by scanning a code, with cards, bank accounts and mandates kept, direct debits, and disputes answered from wsctl                                              |
| Panels                            | Hosting with cPanel & WHM, DirectAdmin, Enhance, HestiaCP, InterWorx, Plesk and Virtualmin; machines with Proxmox VE, Virtualizor, SolusVM 1 and 2 and Hetzner Cloud; game servers with Pterodactyl                                                                                                   |
| Registrars                        | Namecheap, NameSilo, ResellerClub                                                                                                                                                                                                                                                                     |
| Support                           | Tickets on the web and by mail, departments that ask custom fields, canned replies, help articles, files to download, news, network status, watching servers                                                                                                                                          |
| Taxes                             | Rules for each country and area, the published rates of the European Union, VAT numbers checked with VIES and HMRC, reverse charge                                                                                                                                                                    |
| [Custom fields](fields.md)        | What you ask of customers, with products and in tickets, checked, and used in mails, campaigns, invoices and at panels                                                                                                                                                                                |
| [Mail](mail.md)                   | Mails by hand, campaigns to customers chosen by conditions, and mails some days before or after something                                                                                                                                                                                             |
| People                            | One sign-in for several accounts, contacts with permissions of their own, groups with terms, affiliates, staff with roles, a log of who did what                                                                                                                                                      |
| [Moving in](moving-in.md)         | Customers, services, domains, invoices of the past, payments, tickets and passwords of another system, from CSV files or from the API of a WHMCS                                                                                                                                                      |
| Languages                         | English, German, French, Brazilian Portuguese, Japanese, Chinese in simplified and in traditional characters                                                                                                                                                                                          |
| [API](api.md)                     | What staff can do on the pages, a program can do over HTTP                                                                                                                                                                                                                                            |
| [Notifications](notifications.md) | Signed web hooks, Slack, Discord, Microsoft Teams, Telegram and mail, for what you choose under your conditions                                                                                                                                                                                       |

## What it does not do

If you come from another billing system, look here first.

- **It brings what you have from CSV files or from the API of a WHMCS, and not all of it.** Customers, services, domains, invoices of
  the past, payments, tickets and passwords [come along](moving-in.md). Products, prices, payment methods, custom fields and
  files do not. Reading a WHMCS was never tried with a real one, there is no page for an import yet, and no other system
  is read by itself.
- **Plugins bring what wsctl speaks to, and no pages.** A panel, a registrar, a payment provider, a tax authority or an
  access point that is missing can be [added](plugins.md) without a change of wsctl, and a plugin can act on what happens.
  It cannot add a page, a command or a part of a page, and there are no templates. The [look, the words, the menu and the
  start page](customizing.md) are set up on the pages. The order of what is on any other page cannot be changed.
- **It reads mailboxes by IMAP, not by POP3**, and sends through SMTP alone, also at Google, Microsoft, Mailgun, SendGrid and
  SparkPost.
- **It looks at hosted domains from where it runs, once a day.** It sees what its own resolver sees, and the certificate
  at the first address of a name only. It neither changes records nor renews certificates.
- **It asks for registries only what their registrars describe to it.** [The extensions](integrations.md#what-registries-ask)
  with more questions, such as those of Italy, are registered by hand.
- **It comes with these ways to pay:** Bank transfer, Stripe, PayPal, GoCardless, Mollie, Authorize.net, Alipay, Alipay through
  Antom, WeChat Pay, WeChat Pay outside mainland China and UnionPay. Others need a [plugin](plugins.md). PayPal keeps accounts to charge later, but not cards. A customer cannot confirm the charge of a kept payment method to their bank
  on the pages of wsctl, and pays on a page of the provider instead, as they always do at Mollie. Chargebacks at Mollie
  cannot be answered from wsctl, Authorize.net tells none, and the fees of both are not booked. Authorize.net takes one
  currency, and pays back bank payments only in its Merchant Interface. A way that takes another currency is booked in
  the currency of the invoice, and the gain or loss of exchange until the payout is not booked. Evidence for a dispute
  is text: files, such as a signed contract, are attached at Stripe.
- **It bills two things by their use:** traffic and disk space, as far as [the panel tells
  them](integrations.md#what-services-use) or a program of yours reports them, by the month and [afterwards](billing.md#paying-by-use).
  Prices and limits for it are set through the API, as there are no pages for that yet.
- **Its projects are lists of tasks with time.** There are no dependencies between tasks, no Gantt charts and no
  estimates, and customers read their [projects](projects.md) but do not write in them.
- **It is not released yet.** Until version 0.1.0 is out, you run it [from the source](installation.md#from-the-source).
- **Its backups are no restore by button.** wsctl makes them every day and keeps them on a server or in a bucket, but
  [restoring one](operating.md#restore) is done by hand, and files in buckets are not in them.
- **Staff sign in only with their password and a second step.** Customers can also sign in with Google, Microsoft, GitHub
  or another service of [OpenID Connect](security.md#with-other-services), but not with SAML or LDAP.
- **As a provider of identities it is small.** Your [other applications](security.md#in-your-other-applications) can let
  customers sign in with OpenID Connect, but get no refresh tokens and no logout, and need a secret of their own.
- **Only cPanel links back to it.** DirectAdmin, Plesk and Proxmox VE show no [links to pages of
  wsctl](integrations.md#links-back-to-wsctl).
- **It is no accounting software.** It exports reports as CSV files, and its postings as a journal and as a batch for
  DATEV, for the program of your accountant. It does not keep a general ledger or file the tax return of any country.
- **Its e-invoices follow the European standard.** It writes them after EN 16931, as XRechnung, Factur-X and ZUGFeRD,
  and delivers them through Peppol with e-invoice.be as its access point. It does not write the variants of Peppol of
  Australia, Japan or Singapore, nor e-invoices with a second tax or in a currency with more than two decimals, and it
  receives none.

## How far along it is

wsctl is complete in scope and young in use. What these pages describe is implemented and tested, the connections to
panels, registrars, payment providers and mailboxes against simulated systems and not against live accounts. No provider
runs it in production yet.

So try it with your own test accounts first: Stripe, PayPal, Mollie, Authorize.net, GoCardless, Namecheap, NameSilo and
ResellerClub each have an environment for tests, and a panel can have a package that nobody buys.

## Where to go next

To run it:

1. [Installation](installation.md): from the source to a running service behind a web server.
2. [Configuration](configuration.md): every environment variable, and the key that seals your credentials.
3. [First steps](first-steps.md): from an empty installation to the first paid order.

To understand it:

- [Billing](billing.md): the rules by which customers are charged, and the settings that change them.
- [Panels, registrars and payments](integrations.md): what each can do and what it needs.
- [Mail](mail.md), [support](support.md), [projects](projects.md), [help, news and network status](content.md),
  [your look](customizing.md), and [languages and places](languages.md).
- [Operating wsctl](operating.md) and [Security](security.md).
- [Performance](performance.md): how fast it is, and how that was measured.

To build on it: the [API](api.md), [plugins](plugins.md), the [architecture](architecture.md), and how to
[contribute](contributing.md).
