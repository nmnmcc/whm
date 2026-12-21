---
title: Panels, registrars and payments
description: What each panel, registrar, payment provider and tax authority can do, what to set up on its side, and what happens when one does not answer.
order: 6
---

wsctl speaks to four panels, three registrars, two payment providers and two tax authorities, and it takes bank
transfers. There are no others, and no plugins to add some. [Contributing](contributing.md#add-a-panel) says what a new
one takes.

All of these connections are tested against simulated systems and not against live accounts so far. Try yours in its test
environment first, with each thing that you will need: set up, suspend, reactivate, change, delete.

## When another system does not answer

wsctl first writes down what is to be done, in the same transaction as the reason for it, and does it in the background
after that. So a payment is booked whether or not the panel is there at that moment.

What happens then depends on the answer:

| The other system                                | wsctl                                                                                                   |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| does it                                         | notes it, and tells the customer by mail                                                                |
| cannot be reached, or answers with nonsense     | tries again after 10 seconds, 30 seconds, 90 seconds and so on, 8 times in all within about three hours |
| refuses, such as for a package it does not know | gives up at once, as asking again would not help                                                        |

What was given up is in **Reports → Failed work**, and the staff get a mail about it. Once the cause is gone, press **Try
again**. If you did it by hand, press **Dismiss**.

Each call and its answer is in **Reports → Module calls**, without passwords and keys, for as many days as **Keep the module log for**
says. wsctl waits a minute for an answer. If one got lost, it finds out whether the thing was done, so that no account
is made twice and no domain is ordered twice.

## Panels

A server is added in **Setup → Servers**. The product says what the panel is told, and which group of servers it can be set
up on. Of those with room, the one with the fewest services is taken. If none has room, the work fails with a message that
says so.

wsctl chooses the user name, from the domain and four random characters, and a password of 20 characters. Both are in
the welcome mail.

| What wsctl does there               | cPanel & WHM       | DirectAdmin                    | Plesk             | Proxmox VE                                     |
| ----------------------------------- | ------------------ | ------------------------------ | ----------------- | ---------------------------------------------- |
| Usual port                          | 2087               | 2222                           | 8443              | 8006                                           |
| Signs in with                       | user and API token | user and login key or password | user and password | API token                                      |
| Set up, suspend, reactivate, delete | yes                | yes                            | yes               | yes                                            |
| Change the plan                     | yes                | yes                            | yes               | cores and memory, a larger disk for containers |
| Change the password                 | yes                | yes                            | yes               | machines with cloud-init, from the next start  |
| Show what is used                   | disk               | disk and traffic               | no                | disk of containers                             |
| Sign the customer in                | yes                | no                             | no                | no                                             |
| Needs a domain                      | yes                | yes                            | yes               | no                                             |

If a server has a certificate that it made itself, switch off **Check its certificate** for it. Whoever sits between
wsctl and the server can then read what wsctl sends, so give it a real certificate if you can.

**A product without a panel** is set up by staff. What they do on its page changes the status and tells the customer, and the
rest is done by hand.

### cPanel & WHM

Make an API token in WHM, for `root` or for a reseller, with the right to create, change, suspend and delete accounts and to
create user sessions. **Package** is the name of the package in WHM, with the prefix of the reseller if there is one.

### DirectAdmin

Make a login key for an administrator or a reseller. The account gets the **IP address** of the product, or that of the
server if the product has none. One of them has to be there.

### Plesk

wsctl signs in with a user and a password, or with a secret key. For a key, run `plesk bin secret_key --create` on the
server and leave the **User name** empty. With `-ip-address` and the address of wsctl's server after it, Plesk refuses
the key from anywhere else.

Each service becomes a customer of its own in Plesk, with one subscription to the **Service plan**. When the service is
deleted, so is this customer, if wsctl made it. An IP address is needed as with DirectAdmin.

### Proxmox VE

Make an API token, such as `root@pam!billing`, and enter this as its name. If the token has its own permissions, it needs
those to make, change, start, stop and delete guests, on the storage as well.

- A **Container (LXC)** is made from a **Container template**, with an address from DHCP. Its user is `root`.
- A **Virtual machine (QEMU)** is a full clone of a template. It keeps the disk and the network of that. With **Use
  cloud-init** it gets a user and a password.
- wsctl marks each guest with the tag `wsctl-` and the ID of the service. Leave the tag there. wsctl does nothing to a
  guest that does not have it, as Proxmox gives the ID of a deleted guest to the next one.
- To suspend means to stop the guest, hard.
- To delete means to delete its disks too, and to take it off the lists of backup jobs and replication. Backups themselves
  stay.
- If making a guest fails for good, look for one that was left behind.

### Options that change a setting

A configurable option can change what the panel is told. Its **Name at the panel** is the name of the setting, and the
**Value at the panel** of each choice is the value. For a quantity, the panel is told the number.

| Panel        | Names                                                                                                                        |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| cPanel & WHM | `package`                                                                                                                    |
| DirectAdmin  | `package`                                                                                                                    |
| Plesk        | `plan`                                                                                                                       |
| Proxmox VE   | `cores`, `memoryMegabytes`, `diskGigabytes`, `template`, `clone`, `guest`, `node`, `storage`, `bridge`, `cloudInit`, `start` |

If the customer changes an option later, only `package`, `plan`, `cores`, `memoryMegabytes` and, for containers,
`diskGigabytes` can change with it. Proxmox refuses to make a disk smaller.

### Accounts that wsctl did not make

A service [entered by hand](first-steps.md#customers-you-already-have) is found by its user name at cPanel and
DirectAdmin, and by its domain at Plesk. Guests of Proxmox VE that wsctl did not make cannot be taken over: wsctl would
not touch them.

## Registrars

A registrar is entered in **Setup → Registrars**, and chosen for each extension in **Catalog → Domain extensions**.

| What wsctl does there                                  | Namecheap               | NameSilo                 | ResellerClub   |
| ------------------------------------------------------ | ----------------------- | ------------------------ | -------------- |
| Look up, register, transfer, renew                     | yes                     | yes                      | yes            |
| Name servers, transfer lock, private registration data | yes                     | yes                      | yes            |
| Transfer code                                          | only on its own website | mailed to the registrant | shown in wsctl |
| Test environment                                       | an account of its own   | a key of its own         | a demo account |

**All three let in only addresses that they know.** Allow the public IPv4 address of your server there: in Namecheap's
whitelist under API Access, at the key in NameSilo's API Manager, and in ResellerClub's settings for the API. For Namecheap,
enter it in wsctl as well.

- You pay the registrar from your balance there. wsctl does not look at it. Switch off automatic renewal there for
  domains that wsctl renews, as wsctl orders each renewal itself when it is paid. At NameSilo, wsctl registers domains
  without it.
- Registrars ask for things that not everybody has. What is missing is filled with what comes nearest: `00000` for a missing
  postcode, the city for a missing province, the only name for a missing family name.
- **ResellerClub** wants to know more about the registrant for some extensions of countries than wsctl asks for.
  Register those domains by hand.
- Names that the registrar calls premium cannot be ordered. Customers are asked to write to you.

Once a day, or as often as **Check domains every** says, wsctl compares each domain with its registrar and takes over
the day when it expires, its name servers, and whether it left. So it notices by itself when a transfer has arrived. A
renewal that was paid and did not happen is ordered again with each daily work.

### Domains without a registrar

If an extension has no registrar, or wsctl cannot do what it takes, staff do it. wsctl cannot tell whether a name is
free, and takes the order all the same.

When such a domain is paid, **Reports → Failed work** has an entry that says that the registrar cannot do this, and the staff
get a mail. Register the domain, then choose **Edit the domain**, enter the status and the day when it expires, and dismiss
the entry. For a renewal that was paid, the entry comes back every day until the new day is entered.

## Payment providers

They are in **Setup → Payment providers**. Switching one off ends new payments only. What was paid before still arrives, and
can be paid back.

| What it can do        | Stripe                                       | PayPal               | Bank transfer        |
| --------------------- | -------------------------------------------- | -------------------- | -------------------- |
| Pay an invoice        | in a form of Stripe, or on a page of it      | on a page of PayPal  | by your instructions |
| Keep a payment method | cards and bank accounts, also without paying | no                   | no                   |
| Pay back from wsctl   | yes                                          | yes                  | no, only note it     |
| Test environment      | keys of the test mode                        | **Test environment** |                      |

wsctl never sees the number of a card. It books a payment only when the provider has confirmed it: by a signed
notification, or because wsctl asked. If a payment cannot be booked, for example because it is in another currency,
**Reports → Module calls** has it as `booking`, since the money has moved.

### Stripe

1. Enter the **Secret key** of the test mode, which begins with `sk_` or `rk_`, and its **Publishable key**, which begins
   with `pk_`.
2. In Stripe, create a webhook endpoint with the address `https://my.example.com/api/gateways/stripe/notifications`, with
   your own `WSCTL_URL` in front. The form shows the address and these events:

   ```text
   checkout.session.completed
   checkout.session.async_payment_succeeded
   checkout.session.async_payment_failed
   payment_intent.processing
   payment_intent.succeeded
   payment_intent.payment_failed
   charge.refunded
   refund.created
   refund.updated
   setup_intent.succeeded
   payment_method.automatically_updated
   mandate.updated
   charge.dispute.created
   charge.dispute.updated
   charge.dispute.closed
   charge.dispute.funds_withdrawn
   charge.dispute.funds_reinstated
   ```

3. Enter its **Webhook signing secret**, which begins with `whsec_`.
4. Decide whether to **Keep payment methods for renewals**, and switch on **Offer it to customers**.

Customers can pay by whatever you have switched on in Stripe and Stripe offers for the amount and their country, not only by
card. With a publishable key, they pay in a form of Stripe on the page of the invoice, and keep a card or bank account there
as well. Without one, they go to a page of Stripe. Staff who add a payment method for a customer always go to a page of
Stripe, since the pages for staff load nothing from other makers.

The form is Stripe's own: its fields are frames of Stripe, and what is typed in them goes to Stripe alone. The pages for
customers let in the addresses of Stripe for it only while a publishable key is entered. Stripe documents that its page
(Checkout) as well as its form (Elements) qualify for the shortest self-assessment of the card industry, SAQ A, in
its [guide to PCI compliance](https://stripe.com/guides/pci-compliance). Which questionnaire you fill in is still yours
and your bank's to decide.

The clock of your server has to be right: a notification that is more than five minutes old is turned away.

#### Bank debits

SEPA Direct Debit and ACH Direct Debit come with Stripe once you switch them on there; the form of Stripe shows the mandate
and keeps the consent. Such a payment takes some days, during which the invoice shows **Payment under way**. If the bank
refuses it, the invoice is unpaid again and the customer gets a mail. Stripe tells of a debit that fails after it was paid,
and of one that the customer takes back at their bank, as a dispute that is lost at once, which [takes the payment
back](billing.md#disputes-and-payments-taken-back). When a mandate ends, the bank account is removed from the kept
payment methods, here and at Stripe.

### PayPal

1. In PayPal's developer dashboard, create an app and enter its **Client ID** and **Secret**.
2. In the same app, create a webhook with the address `https://my.example.com/api/gateways/paypal/notifications` and the
   events `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.PENDING`, `PAYMENT.CAPTURE.DENIED`, `PAYMENT.CAPTURE.DECLINED`,
   `PAYMENT.CAPTURE.REFUNDED`, `CUSTOMER.DISPUTE.CREATED`, `CUSTOMER.DISPUTE.UPDATED` and `CUSTOMER.DISPUTE.RESOLVED`.
   Enter its **Webhook ID**.

PayPal takes the money only when the customer comes back to wsctl. Who closes the window before that has not paid.

PayPal refuses an invoice number that it has seen before. Two installations on one account, or an installation that was set
up anew, need different formats for their invoice numbers. It takes Hungarian forints, Japanese yen and Taiwan dollars in whole
units only.

### Bank transfer

Write the instructions in every language that your customers read: bank, account holder, account number. The customer sees
them with the amount and the number of the invoice, which they give with the transfer. When the money is there, staff open
the invoice and choose **Enter a payment**. If one transfer is for several invoices, note it from the page of the customer with
**Note a payment**. wsctl does not read statements of accounts.

### If notifications do not arrive

A notification that wsctl turns away, mostly because a secret is wrong, is written into **Reports → Module calls** as
`notification`, at most once an hour. If nothing is there either, the provider does not reach you: look at its own list of
deliveries, and whether your web server lets the address through without a sign-in of its own.

## Tax authorities

They say whether the VAT number of a customer is valid. [Billing](billing.md#reverse-charge) says what wsctl makes of
the answer. Switch them on in **Setup → Tax authorities**.

|                      | VIES                                                               | HMRC                                  |
| -------------------- | ------------------------------------------------------------------ | ------------------------------------- |
| Knows the numbers of | the member states of the European Union, and Northern Ireland (XI) | the United Kingdom (GB)               |
| Needs                | nothing                                                            | an application, which is free         |
| Proves a question to | operators with a VAT number of the European Union or with XI       | operators with a VAT number of the UK |

VIES passes each question on to the member state. Some of them are away for hours now and then, and some do not tell the
name and the address that belong to a number.

The rates of the member states come from a third place, TEDB of the European Commission, which needs no account. wsctl
asks it only if a [tax rule follows them](billing.md#rates-of-the-european-union).

For HMRC, register at the [Developer Hub](https://developer.service.hmrc.gov.uk), add an application for production,
subscribe it to the API **Check a UK VAT number**, version 2, and enter its **Client ID** and **Client secret**. HMRC looks at
each application before it opens production to it. The **Test environment** only knows
invented numbers.
