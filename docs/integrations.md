---
title: Panels, registrars and payments
description: What each panel, registrar, payment provider and tax authority can do, what to set up on its side, and what happens when one does not answer.
order: 6
---

wsctl speaks to four panels and three registrars, and its plugins bring the payment providers and tax authorities below,
bank transfers among them. [Contributing](contributing.md#add-a-panel) says what a new panel or registrar takes, and
[Writing a plugin](plugins.md) what a new payment provider or tax authority takes.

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
| Links back to wsctl                 | yes                | no                             | no                | no                                             |
| Needs a domain                      | yes                | yes                            | yes               | no                                             |

If a server has a certificate that it made itself, switch off **Check its certificate** for it. Whoever sits between
wsctl and the server can then read what wsctl sends, so give it a real certificate if you can.

**A product without a panel** is set up by staff. What they do on its page changes the status and tells the customer, and the
rest is done by hand.

### cPanel & WHM

Make an API token in WHM, for `root` or for a reseller, with the right to create, change, suspend and delete accounts and to
create user sessions. **Package** is the name of the package in WHM, with the prefix of the reseller if there is one.

#### Links back to wsctl

cPanel can show links to pages of wsctl in each account, such as to the invoices or to contact support. Choose them
under **Links in the panels of services** in the settings of services, in the order in which cPanel shows them. Each has
the usual name in the language of the owner of the account, unless you give it another one in that language. When you
save, wsctl puts them into every account that runs, and into each new one when it is set up.

Each link has a token of its own, which changes whenever the links are put into the account again. When somebody follows
one, cPanel asks wsctl with the token at `/panel/entrance` where to send them. If **Links that sign customers in** is
switched on and the customer has not refused them, they come in as the owner of the account, without a password and
without a second step, and the log has an entry for that. Otherwise they come to the page and sign in themselves. So
whoever can sign in to the account at cPanel can then do in wsctl what its owner can: switch those links on only if that
is what you want. The links of other programs in cPanel stay as they are. The API token needs the right to manage
integration links.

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
| cPanel & WHM | `package`, and `feature.` with the name of a feature in WHM, such as `feature.backup`: `1` switches it on and `0` off        |
| DirectAdmin  | `package`                                                                                                                    |
| Plesk        | `plan`                                                                                                                       |
| Proxmox VE   | `cores`, `memoryMegabytes`, `diskGigabytes`, `template`, `clone`, `guest`, `node`, `storage`, `bridge`, `cloudInit`, `start` |

If the customer changes an option later, only `package`, `plan`, the features of cPanel, `cores`, `memoryMegabytes` and, for
containers, `diskGigabytes` can change with it. Proxmox refuses to make a disk smaller.

### Add-ons that change an account

An add-on with **It changes the account of its service** does what an option does, with the same names: a **Setting at the
panel**, and what it is **Set to** as long as the customer has the add-on. So what used to be in a plan can be sold apart
from it. Left empty, the panel is told the quantity, and the sum if the customer has several add-ons for one name.

For backups at cPanel, for example, take them off the feature list of the package, and add an add-on with the
setting `feature.backup`, set to `1`.

### Quantities

Where a product has several in one service, Proxmox VE multiplies cores, memory and disk by their number. The other panels
have nothing to multiply. There the quantity is on the page of the service and on the invoice, or an add-on gives it to the
panel as above.

### Accounts that wsctl did not make

A service [entered by hand](first-steps.md#customers-you-already-have) is found by its user name at cPanel and
DirectAdmin, and by its domain at Plesk. Guests of Proxmox VE that wsctl did not make cannot be taken over: wsctl would
not touch them.

### Where hosted domains lead

Once a day wsctl asks for the addresses of the domain of every hosting service that runs, and compares them with the
address of the service, of its server and of the host name of its server. A domain that leads elsewhere or nowhere does
not reach the account: its name servers or its records of the kinds A and AAAA are wrong, or its websites are somewhere
else on purpose. wsctl also reads the certificate that the website shows at the first of the addresses, and tells whether
browsers trust it and until when it is valid.

The page of the service shows both to staff and to its customer. **Sales → Hosted domains** has all of them, or those that
lead astray or whose certificates need care, and **Look at all again** has them looked at within minutes, at most once an
hour. The report **Hosted domains** in **Reports** has the same as a file. Only public addresses are asked, on port 443,
and nothing is changed anywhere: the certificates themselves come from the panels. **Look at hosted domains every day** in
**Setup → Automation** switches the daily looks off; what was seen before stays.

## Registrars

A registrar is entered in **Setup → Registrars**, and chosen for each extension in **Catalog → Domain extensions**.

| What wsctl does there                                                          | Namecheap                                     | NameSilo                            | ResellerClub                                      |
| ------------------------------------------------------------------------------ | --------------------------------------------- | ----------------------------------- | ------------------------------------------------- |
| Look up, register, transfer, renew                                             | yes                                           | yes                                 | yes                                               |
| Name servers, transfer lock                                                    | yes                                           | yes                                 | yes                                               |
| Contacts                                                                       | yes                                           | yes                                 | yes                                               |
| Confirmation of the registrant’s address                                       | no                                            | yes                                 | yes                                               |
| Hiding the registrant ([an extra](billing.md#extras-of-domains))               | yes                                           | yes                                 | yes                                               |
| Getting a domain back from redemption                                          | yes                                           | yes, but not names that are premium | yes, but not names that are premium               |
| DNS records ([an extra](billing.md#extras-of-domains))                         | A, AAAA, CNAME, MX, TXT, redirects and frames | A, AAAA, CNAME, MX, TXT             | A, AAAA, CNAME, MX, TXT, SRV                      |
| E-mail forwarding ([an extra](billing.md#extras-of-domains))                   | yes                                           | up to 5 targets per address         | no                                                |
| Name servers of its own below a domain                                         | one IPv4 address each                         | yes                                 | yes                                               |
| Handing over domains of the UK                                                 | no                                            | no                                  | yes                                               |
| Deleting a domain                                                              | no                                            | no                                  | yes                                               |
| Names that the registry wants more for                                         | yes, for US dollars                           | no                                  | yes                                               |
| [Names in other scripts](billing.md#names-in-other-scripts)                    | yes                                           | no                                  | yes                                               |
| Proposing other names                                                          | no, wsctl has ideas of its own                | no, wsctl has ideas of its own      | yes                                               |
| What it charges you, to [make prices from](billing.md#prices-from-a-registrar) | yes                                           | yes, as US dollars                  | yes, for the extensions that its price list names |
| Transfer code                                                                  | only on its own website                       | mailed to the registrant            | shown in wsctl                                    |
| Test environment                                                               | an account of its own                         | a key of its own                    | a demo account                                    |

Pages and [the API](api.md) offer nothing at a domain that its registrar cannot do.

Customers tick several domains in their list to lock or unlock them, to switch their automatic renewal on or off, to give them
other name servers or another registrant, or to put their renewals into the cart. Each is changed as if it were alone, one
registrar question after the other, and the page says which were not changed and why. Up to a hundred are ticked at once, and
staff do the same over the API.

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
- Names that the registry wants more for are sold [if you want that](billing.md#names-that-cost-more), at Namecheap and
  ResellerClub. NameSilo has no way to order them.

### What registrars know

wsctl asks the registrar about each domain once in so many hours, as **Check domains every** says, and about those
that are on their way more often: **Check domains on their way every**. A transfer takes days, and some registries
take hours or days with a registration too; customers get their mail when the domain has come. A renewal that was paid
and did not happen is ordered again with each daily work.

If a registrar knows another expiry date, state or other name servers than wsctl, because somebody renewed the domain
elsewhere or moved it away, the record follows, with **Take over what registrars say**. Without it the differences wait
for staff in **Sales → Differences at registrars**, and **Take over** there brings the record in line. Either way the
list keeps what was found, and staff who want **Differences at registrars** in their profile get a summary once a day. A
year that was added elsewhere has not been paid for here: the domain is billed for it as usual.

If a registration or a transfer comes to nothing, **Reports → Failed work** has an entry with the reason that the registrar gives,
and the customer of a transfer gets a mail with it. Remove the cause, such as a lock at the previous registrar, and choose **Try
again** there.

### Contacts

A registry keeps four contacts of a domain: the registrant, and those who look after its administration, its technology and its
bills. Customers enter the registrant when they order, and change all of them at the domain later. What they see there is what
the registry has at that moment.

If you would rather look after the domains yourself, enter **Setup → Domains → Contact for all domains**. Then you
are the other three contacts of every domain that is registered or transferred from then on, and customers only see and change
the registrant. Staff can still enter someone else for a single domain.

Registries of generic domains want registrants to confirm their e-mail address, and take a domain out of service if they do
not within 15 days. The page of a domain says so as long as it is open, and can have the mail sent once more.

### Leaving

A domain of the United Kingdom goes to another provider without a transfer code: whoever has it hands it over to the tag of
the new one. Customers can do that by themselves, unless you switch off **Customers hand over domains by themselves**.

Some registrars delete a domain before it expires. At first only staff can do that, as nobody gets it back for sure. **Customers
delete domains by themselves** allows it to customers as well.

### Notices of expiry

Registrars, and whoever sells for them, have to tell people before a domain of theirs expires and after it has. For
generic domains ICANN demands a notice about a month before, one about a week before, and one within 5 days after the
expiry, also if the domain is renewed automatically. So wsctl sends one 30 and one 7 days before and one 3 days after.
**Setup → Domains** has other days. When nobody can renew a domain any more, wsctl says that as well.

The notices go to the customer, to the contacts who get copies about domains, and to the registrant, if that is somebody else.
Each is written down with who got it and when: at the domain, and for all domains in the report **Notices of expiry** in **Reports**, which
you can download as a file if a registry asks for proof. There is no exception for domains that cost nothing, as the duty has
none. If you switch off one of the messages in **Setup → Mail templates**, it is not sent and not written down.

### DNS records and e-mail forwarding

A domain that is not hosted with you needs somewhere that says where it leads. With the extra **DNS records**, customers keep
the records of their domain at your registrar, and with **E-mail forwarding** they have the mail for `info@` and other names
sent on. Both are on pages of their own at the domain, for staff as well.

They only have an effect while the domain uses the name servers of the registrar. If it uses others, the pages say so and
offer to switch. At Namecheap nothing can be prepared before that.

wsctl shows every record that the registrar has, and changes those of the kinds in the table. Others stay as they are.
It keeps no copy: what somebody changes at the registrar itself is on the page the next time.

- **Namecheap** forwards mail only for domains that have no MX records.
- **ResellerClub** makes every record valid for at least two hours, and Namecheap for less than 17.

### Domains without a registrar

If an extension has no registrar, or wsctl cannot do what it takes, staff do it. Whether a name is free is then asked of
the registry itself: at the RDAP server that IANA lists for the extension, or at the server that you enter for it in
**Where names are looked up**. That is an RDAP server, or a WHOIS server together with what its answers say about a free
name, such as `No match for`. If the registry does not answer, or answers neither that the name is free nor with a
record of it, the name is shown as one that staff check, and the order is taken all the same.

wsctl reaches these servers only at addresses on the internet. A name that leads into your own network is not asked.

When such a domain is paid, **Reports → Failed work** has an entry that says that the registrar cannot do this, and the staff
get a mail. Register the domain, then choose **Edit the domain**, enter the status and the day when it expires, and dismiss
the entry. For a renewal that was paid, the entry comes back every day until the new day is entered.

Customers can change the registrant and the name servers of such a domain as well. wsctl notes what they want, and the
entry that staff get is for them to have it done.

## Payment providers

They are in **Setup → Payment providers**. Switching one off ends new payments only. What was paid before still arrives, and
can be paid back.

| What it can do        | Stripe                                       | PayPal               | Mollie                                              | Authorize.net                                | GoCardless                                | Bank transfer        |
| --------------------- | -------------------------------------------- | -------------------- | --------------------------------------------------- | -------------------------------------------- | ----------------------------------------- | -------------------- |
| Pay an invoice        | in a form of Stripe, or on a page of it      | on a page of PayPal  | on a page of Mollie                                 | on a page of Authorize.net                   | by debit, after a mandate on a page of it | by your instructions |
| Keep a payment method | cards and bank accounts, also without paying | the PayPal account   | what the first payment leaves, cards without paying | cards and bank accounts, also without paying | the mandate, also without paying          | no                   |
| Pay back from wsctl   | yes                                          | yes                  | yes                                                 | cards                                        | yes, once you allow refunds there         | no, only note it     |
| Tell its balance      | yes                                          | if the app may       | no                                                  | no                                           | no                                        | no                   |
| Test environment      | keys of the test mode                        | **Test environment** | an API key of the test mode                         | **Test environment**                         | **Test environment**                      |                      |

wsctl never sees the number of a card. It books a payment only when the provider has confirmed it: by a signed
notification, or because wsctl asked. If a payment cannot be booked, for example because it is in another currency,
**Reports → Module calls** has it as `booking`, since the money has moved.

A provider that takes only some currencies says which in its form once it is set up, and can be switched on only once one
of them is among yours. Customers see it for an invoice in another currency only if its way of payment converts to one that it takes.
When a provider tells later that a refund failed, the history of the account says so once, with the provider's reason.
What was booked for the refund stays, and staff settle it.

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
   refund.failed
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

A kept payment method that wsctl or staff charge is charged as one whose holder is not there to confirm it (`off_session`).
One that the customer pays an invoice with on its page is charged as theirs. If their bank wants them to confirm it, the
payment is declined, as the pages of wsctl cannot ask them to, and they pay in the form or on the page of Stripe instead.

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
   `PAYMENT.CAPTURE.REFUNDED`, `PAYMENT.REFUND.FAILED`, `CUSTOMER.DISPUTE.CREATED`, `CUSTOMER.DISPUTE.UPDATED` and
   `CUSTOMER.DISPUTE.RESOLVED`.
   Enter its **Webhook ID**.
3. Decide whether to **Keep payment methods for renewals**, and switch on **Offer it to customers**.

PayPal takes the money only when the customer comes back to wsctl. Who closes the window before that has not paid.

To keep PayPal accounts, PayPal has to let you first. In your business account, under Account Settings and Payment
Preferences, apply to save PayPal and Venmo payment methods. In the developer dashboard, Vault has to be among the
options of the app, and for live payments PayPal has to set up your account for billing agreements. wsctl tries it when you
save, and says so if PayPal does not let the app keep payment methods yet.

A customer then approves their account on a page of PayPal, from their page of payment methods, and PayPal keeps it for
you. wsctl charges it as you, the operator, for renewals and when staff charge it. When the customer pays an invoice
with it on its page, PayPal is told that the customer started the payment. PayPal wants data about the device of a
customer who is there, which its scripts collect in the page; the pages of wsctl do not let them in, so PayPal may
decline such a payment, and the customer then pays on a page of PayPal. wsctl does not keep cards at PayPal: its form
for cards needs scripts in the page as well.

PayPal refuses an invoice number that it has seen before. Two installations on one account, or an installation that was set
up anew, need different formats for their invoice numbers. It takes Hungarian forints, Japanese yen and Taiwan dollars in whole
units only.

### Mollie

1. In the Mollie Dashboard under Developers › API keys, copy the key and enter it as **API key**. One of the test mode,
   which begins with `test_`, makes payments that are only tried. Mollie tests in euros only.
2. Decide whether to **Keep payment methods for renewals**, and switch on **Offer it to customers**.

There is no webhook to create: with each payment, wsctl tells Mollie to report to
`https://my.example.com/api/gateways/mollie/notifications`, with your own `WSCTL_URL` in front. Mollie has to reach that
address from outside, so it cannot be `localhost`. Mollie signs nothing that it sends: a notification only names a payment,
and wsctl asks Mollie how it stands.

Customers pay on a page of Mollie, in any way that you have switched on there for the currency and the amount. They mostly
come back before Mollie has told wsctl, so the invoice says that the payment is on its way until it arrives, which takes
seconds. A bank transfer at Mollie takes days, in which the invoice shows **Payment under way**. Mollie tells an API key no
fee for each payment, so payments are booked without one. wsctl does not capture what Mollie only authorizes, as for ways to
pay later: switch those off at Mollie, or their payments stay under way.

With **Keep payment methods for renewals**, every payment is the first of a series. Mollie then offers only the ways to
pay that it can charge again: cards, PayPal, and bank payments such as iDEAL that leave a mandate for SEPA Direct Debit,
if that is switched on at Mollie as well. Renewals and invoices that staff wrote are charged from the mandate as
recurring payments, and staff can charge it as well. Mollie charges a mandate only without the customer, so a customer
who pays an invoice by hand does so on a page of Mollie. A card can also be added without paying: Mollie checks it with
a payment of nothing. Each kept payment method has a customer of its own at Mollie, and its mandate is revoked when it
is removed.

A refund is booked when Mollie has paid it, some hours after it was asked for. A chargeback cannot be answered through
Mollie: it takes the payment back as a lost [dispute](billing.md#disputes-and-payments-taken-back), which shows **Won** if
Mollie reverses it. Mollie tells balances only to an access token of an organization, not to an API key, so **Billing →
Balances** does not show them.

The card numbers are typed into the page of Mollie alone. Mollie does not name a self-assessment of the card industry for its
page. One to which customers are sent, as here, is what the shortest one, SAQ A, is made for; which one you fill in is still
yours and your bank's to decide.

### Authorize.net

1. In the Merchant Interface under Account › Settings › API Credentials and Keys, copy the **API login ID**, create a new
   **Transaction key**, and enter both. A sandbox account has credentials of its own, and works with **Test environment**
   switched on.
2. Choose the **Currency** of the account. Authorize.net takes one currency for each account, so invoices in another one
   are paid this way only if it [converts them](billing.md#payments-in-another-currency).
3. On the same page, create a **Signature Key**: Authorize.net sends no notifications without one, though wsctl does not
   use it. Then, in the Webhooks section of the Merchant Interface, add a webhook with the address
   `https://my.example.com/api/gateways/authorizenet/notifications`, with your own `WSCTL_URL` in front, and these events,
   which the form shows as well:

   ```text
   net.authorize.payment.authcapture.created
   net.authorize.payment.refund.created
   net.authorize.payment.void.created
   net.authorize.payment.fraud.held
   net.authorize.payment.fraud.approved
   net.authorize.payment.fraud.declined
   net.authorize.customer.deleted
   net.authorize.customer.paymentProfile.created
   net.authorize.customer.paymentProfile.updated
   net.authorize.customer.paymentProfile.deleted
   ```

A notification only names what has changed, and wsctl asks Authorize.net how it stands, so one that somebody else sends
tells nothing.

Customers pay by card, or from a bank account if eCheck is on for your account, on a page of Authorize.net. A short page
of wsctl hands them on, as Authorize.net wants its page asked for with a form; it holds for a quarter of an hour, as long
as the form does. After paying they see a receipt there, and **Continue** brings them back. The payment arrives with its
notification, mostly within seconds. One that your fraud filters hold is under way until you approve or decline it in the
Merchant Interface. Authorize.net tells no fee for each payment, so payments are booked without one.

With **Keep payment methods for renewals**, each customer has a profile at Authorize.net, its page offers to save what
they pay with, and renewals are charged from it as recurring payments. Each charge says who started it, as its guide to
stored payment methods asks: a renewal is recurring, an invoice that staff wrote and a charge by staff are started by
you without a schedule, and an invoice that the customer pays with it on its page is started by the customer. Customers
can also add a card or a bank account on a page of their profile without paying. A kept payment method is deleted from
the profile when it is removed in wsctl, and removed from wsctl when it is deleted at Authorize.net.

A card payment is paid back from wsctl once Authorize.net has settled it, which it does once a day. Until then it can only
be paid back as a whole, which voids it. A payment from a bank account is paid back in the Merchant Interface, and booked
when Authorize.net tells. Its API tells nothing of chargebacks, nor of bank payments that come back: book those out with
**Take out of the books** on the page of the payment, as described under
[refunds](billing.md#refunds). It tells no balances either, so **Billing → Balances** does not show them.

The numbers of cards and bank accounts are typed into the pages of Authorize.net alone. Authorize.net documents both, the
one for paying (Accept Hosted) and the one for saving payment methods (Accept Customer), as keeping you at the shortest
self-assessment of the card industry, SAQ A.

### GoCardless

1. In GoCardless, create an access token with read and write access, and enter it as **Access token**. One of the sandbox
   works with **Test environment** switched on.
2. Create a webhook endpoint there with the address `https://my.example.com/api/gateways/gocardless/notifications`, with
   your own `WSCTL_URL` in front, and enter its secret as **Webhook signing secret**. GoCardless sends all of its events
   there, so there are none to choose.
3. To pay back from wsctl, allow refunds in the dashboard of GoCardless, where they are off until you do.

Customers give a mandate for direct debits on a page of GoCardless, where they also enter their bank details, and come
back. wsctl then collects the invoice from it, which takes some days, in which the invoice shows **Payment under way**.
The mandate is kept as a payment method, and renewals are collected from it as from a kept card. GoCardless does not ask
who started a debit. GoCardless collects Australian, Canadian and US dollars, Danish and Swedish kronor, euros, pounds
and New Zealand dollars; customers choose the way of debit where their bank and the currency allow more than one.

A debit that the bank refuses is unpaid again, and the customer gets a mail. One that fails after GoCardless said it had
arrived, and one that the customer takes back at their bank, take the payment back as a lost
[dispute](billing.md#disputes-and-payments-taken-back), which nobody can answer. If the bank cancels such a chargeback
later, the dispute shows **Won**, and staff enter the payment again. A mandate that the customer cancels at their bank is
removed from the kept payment methods. A refund is booked when GoCardless has paid it.

### Providers in China

The plugins for China take payments where customers pay by scanning a code with their telephone, or in the app of their
bank or wallet. While a code is shown, the page of the invoice asks every few seconds whether it was paid, and shows the
invoice as paid once it is.

| What it can do        | Alipay               | Alipay through Antom                            | WeChat Pay                                            | UnionPay                                   |
| --------------------- | -------------------- | ----------------------------------------------- | ----------------------------------------------------- | ------------------------------------------ |
| For merchants         | in mainland China    | outside mainland China                          | in mainland China, and outside it                     | in mainland China                          |
| Pay an invoice        | on Alipay's page     | a code on computers, Antom's page on telephones | a code on computers, WeChat on telephones if allowed  | on UnionPay's page, or a code on computers |
| Currencies            | yuan                 | the settlement currency                         | yuan, and outside mainland China the pricing currency | yuan                                       |
| Keep a payment method | no                   | the Alipay account                              | no                                                    | no                                         |
| Pay back from wsctl   | yes                  | yes                                             | yes                                                   | yes                                        |
| Test environment      | **Test environment** | a client ID that begins with `SANDBOX_`         | none                                                  | **Test environment**                       |

Each checkout is a trade of its own. A new one for the same invoice closes the trades before it where the provider
allows, and a payment of any of them is still booked, once. None of them tells fees with a payment.

#### Alipay

For merchants in mainland China, with version 2 of the API of the Alipay Open Platform (支付宝开放平台).

1. Sign the products 电脑网站支付 and 手机网站支付, create a web app with both, and choose keys (密钥), not certificates,
   under 开发设置 › 接口加签方式.
2. Enter the **App ID**, the **App private key** that Alipay's key tool made, the **Alipay public key** that Alipay shows
   once the app public key is uploaded, and the **Partner ID**, which begins with 2088.

Each payment names its address for notifications, `https://my.example.com/api/gateways/alipay/notifications`, so there is
nothing to set up for them. Notifications for another account are refused.

#### Alipay through Antom

For merchants outside mainland China, through Antom of Ant Group. Customers in Hong Kong pay with AlipayHK.

1. In Antom Dashboard, generate the keys under Developer › Key configuration, and enter the **Client ID**, your **Private
   key** and the **Antom public key**, and the **Region** of the domain of the API that Antom gave you.
2. Choose the **Settlement currency** of your contract. It is the only one that the provider takes.
3. Under Developer › Notification URL, set `https://my.example.com/api/gateways/alipay-global/notifications` for
   **notifyRefund**, and for **notifyAuthorization** if you keep accounts.

With **Keep Alipay accounts**, which Antom must have activated, a customer authorises auto debit once in Alipay, and
renewals are charged to it. A code that is not paid ends after about 14 minutes, and the invoice offers a new one.

#### WeChat Pay

The plugin brings two providers: **WeChat Pay** for merchants in mainland China, and **WeChat Pay outside mainland China**
for merchants elsewhere, directly or as sub-merchants of an institution.

1. On the merchant platform at pay.weixin.qq.com, bind the AppID to the merchant ID, apply for the API certificate, and
   set the APIv3 key.
2. Enter the **AppID**, the **Merchant ID**, the serial number and the private key (`apiclient_key.pem`) of the API
   certificate, and the **APIv3 key**. In mainland China, also the WeChat Pay public key and its ID; outside it, the
   pricing currency of the merchant ID, which is the only one that the provider takes, and the merchant category code.
3. For telephones, apply for H5 payment and add the domain of your site there, and switch on **H5 payment approved**.
   Without it, a customer at a telephone sees the code, to be scanned with another device.

Each order names its address for notifications, so there is nothing to set up for them, but your site has to be reached
over HTTPS. Outside mainland China, a refund is booked when WeChat Pay tells how it ended.

#### UnionPay

For merchants in mainland China, with UnionPay's online payment (全渠道).

1. Take the key and the certificate out of the signing certificate (签名证书) that UnionPay's mail tells you to download,
   and paste each into **Signing key** and **Signing certificate**:

   ```sh
   openssl pkcs12 -in sign.pfx -nocerts -nodes | openssl pkey
   openssl pkcs12 -in sign.pfx -clcerts -nokeys | openssl x509
   ```

2. Enter the **Merchant number**, and switch on **Codes on computers** once UnionPay has opened 二维码支付 for you.

Every message of UnionPay is believed only if its certificate is UnionPay's, issued for the environment, and valid. The
certificates of UnionPay's authority come with the plugin and end in May 2031. A refund is booked when UnionPay tells
that the money went back.

### Bank transfer

Write the instructions in every language that your customers read: bank, account holder, account number. The customer sees
them with the amount and the number of the invoice, which they give with the transfer. When the money is there, staff open
the invoice and choose **Enter a payment**. If one transfer is for several invoices, note it from the page of the customer with
**Note a payment**. wsctl does not read statements of accounts.

### What the providers hold

**Billing → Balances** shows what Stripe and PayPal hold for you in each currency: in all, and what can be paid out now. It
needs the permission **See the balances at payment providers**. Each provider is asked at most once a quarter of an hour, so
what is shown can be that old; **Ask again** asks at once. Stripe counts what is still on its way to you in the total. PayPal
says that a balance can take up to three hours to appear, tells it only to an app that may use its Transaction Search API,
and does not always tell what is available. What a provider answers instead is shown in its words.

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
asks it only if a [tax rule follows them](billing.md#rates-of-the-european-union). Exchange rates come from the European
Central Bank, which needs none either, and only when you [take them](billing.md#several-currencies).

For HMRC, register at the [Developer Hub](https://developer.service.hmrc.gov.uk), add an application for production,
subscribe it to the API **Check a UK VAT number**, version 2, and enter its **Client ID** and **Client secret**. HMRC looks at
each application before it opens production to it. The **Test environment** only knows
invented numbers.
