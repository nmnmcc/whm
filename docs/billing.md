---
title: Billing
description: When customers are invoiced, reminded, charged and suspended, how every amount is worked out, and which settings decide.
order: 5
---

These are the rules by which wsctl charges your customers, and the settings that change them. The names of settings are
those on the pages in **Settings**. Days are days in your **Time zone**.

## A renewal from invoice to suspension

With the settings of a new installation, this happens to a service that is paid until 1 July and is not paid for after that:

| Day           | What happens                                                             | Setting                                           |
| ------------- | ------------------------------------------------------------------------ | ------------------------------------------------- |
| 17 June       | The invoice for the time from 1 July is issued and mailed, due on 1 July | **Invoice renewals**: 14                          |
| 24 June       | A reminder                                                               | **Remind before the due date**: 7                 |
| 1 July        | A kept card is charged                                                   | **Charge saved payment methods**: 0               |
| 2, 4, 8 July  | An overdue notice                                                        | **Overdue notices**: 1, 3, 7                      |
| 4, 7, 10 July | If the card was declined, it is charged again                            | **Charge again after a decline**: 3 days, 3 times |
| 4 July        | The service is suspended                                                 | **Suspend unpaid services**: 3                    |
| never         | A late fee is added                                                      | **Charge a late fee**: off                        |
| never         | The service is deleted with all its data                                 | **Terminate unpaid services**: off                |
| any day       | The invoice is paid. The service runs again at once                      | **Resume after payment**: on                      |

All of this is done by the [daily work](operating.md#the-daily-work), at 3 in the morning unless you change **Hour of
the daily tasks**. It looks at the state of the records and not at the calendar. If wsctl did not run for a week, the
next daily work does what is left, and a customer who missed several notices gets one mail.

**Settings → Billing flow** has all these days on one page. A line shows each step at its distance from the due date, and
below it every step has its days, the mail that goes with it and a switch. There can be as many overdue notices as you add, up
to twenty. What you save waits in the [draft](operating.md#changing-the-settings): on the line a step of the draft is filled,
and where it is now is hollow. Before you publish it, look at what it would do:

- **Invoices with another suspension date** lists the unpaid invoices whose services would be suspended earlier, later or not
  at all, each with both days.
- **Simulation** shows for one unpaid invoice what is done about it on which day if nobody ever pays it, by the rules that hold
  and by those of the draft. It knows what is agreed with that customer, such as **No late fees**, and whether there is anything
  to charge. **By date** does the same for any renewal that is due on a day that you choose.

Neither sends a mail, charges anything or suspends a service.

## What an invoice is

An invoice begins with staff as a **Draft**, which only staff see and can edit, or wsctl issues it at once. When it is
issued it gets its number, and from then on **nothing on it changes**: not the number, the lines and the amounts, not
your name and address or those of the customer, not the custom fields, the tax rates, the notes, the language or the day
when it is due. It can never be deleted either. The database refuses all of that.

What has to be different is said by another document, a [credit note or a debit note](#correcting-an-invoice). The invoice
lists them below its total, with what is left to pay.

An invoice over nothing is paid as soon as it is issued. No invoice is due before the day on which it is issued.

### Numbers

Invoices, credit notes, debit notes and pro forma invoices can each have numbers of their own, in **Settings → Numbers of
documents**. What you save there holds at once, and the **Preview** shows how the numbers go on over the turn of the year:

| In the format              | Stands for                     |
| -------------------------- | ------------------------------ |
| `{NUMBER}`                 | The number. It has to be there |
| `{YEAR}` `{MONTH}` `{DAY}` | The day on which it is issued  |

- A number is taken in the same transaction that issues the document. So there are no gaps, whatever fails and however many
  documents are issued at the same time.
- The numbers can start **From 1 each year** or **From 1 each month**. The format needs the year then, or the year and
  the month, as a number would be given twice otherwise.
- Credit notes and debit notes without **Own numbers** take the next invoice number. Without those of pro forma invoices, there
  are none.
- To go on from a higher number, such as after another system, enter it as the **Next number**. Numbers never go down. The
  database refuses a number that was given before.
- An invoice that [came from another system](moving-in.md#invoices-of-the-past) keeps its number from there. If that has the format
  of your numbers, they go on behind it.

### Custom fields on invoices

A [custom field](fields.md) that you mark as **On invoices** is printed: one of customers below their address, one of a
product below each line that is for a service of it. Setup fees, discounts and add-ons do not repeat the fields of
their service. Values are written as people read them, in the language of the invoice: the text of a choice, the name of a
country, “Yes” for a box that is ticked. What is empty or not ticked is left out, and passwords cannot be printed at all.

An invoice prints what was filled in when it was issued. Later answers, or another name for a field, are on the next
invoice. A draft and a pro forma invoice show what was filled in when they were written, and take the answers of the day
on which they become an invoice. Credit notes and debit notes print the fields as their invoice does. Lines that are
alike are only printed as one if their fields are alike too.

### Pro forma invoices

In some countries an invoice that nobody pays is a burden, as its tax is due all the same. Once pro forma invoices have
**Own numbers** in **Settings → Numbers of documents**, customers get one of them first. It says what there is to pay, and it is in no books:
staff can edit it, and cancel it without a credit note.

As soon as all of it is paid, it becomes an invoice. It gets the next invoice number and the day of the payment as its date,
and names the pro forma invoice. From then on it never changes.

## Orders

The invoice of an order is issued with it and due on the same day, or **Time to pay for an order** later. How the rest
goes depends on the product, under **Time of setup**:

| Setting                        | The service is set up                                                            |
| ------------------------------ | -------------------------------------------------------------------------------- |
| **When ordered**               | at once, before anybody has paid. If nobody does, it is suspended like any other |
| **When paid**                  | when the invoice is paid, whether staff have accepted the order or not           |
| **When the order is accepted** | when the order is accepted                                                       |
| **By staff**                   | when staff press **Set up**                                                      |

Domains are registered and transferred as soon as they are paid, and never before. With **Accept paid orders automatically**,
which is on at first, payment accepts the order. Without it staff accept each order, which holds back only what waits for that.

Some extensions need a look first, such as those whose registry asks for papers. Set their **Registration** to **After payment
and order acceptance**: an order with such a domain is then not accepted by its payment but always waits for staff,
and the domain with it. If you want to look at every order before something happens, do this for [all extensions at
once](#several-extensions-at-once), choose **When the order is accepted** for your products, and switch the automatic
acceptance off.

**Check orders of new customers** holds back more: as long as a person has neither a service that runs nor a registered
domain, nothing of their orders is set up, registered or transferred until staff accept the order, whatever is paid. From
the first one on, everything goes by itself, in all accounts of that person.

### What customers see after ordering

What the customer chose at the checkout is paid at once: with a kept payment method, or on the page of the payment
provider. Then they are on the page of their order, which shows what is left to do:

- **To pay by transfer**, it says where the money goes, with the reference first, and a QR code for the apps of banks. wsctl
  waits for the transfer as if the customer had announced it. They can still change the payment method or cancel the order.
- **If the payment failed**, it says why and offers the payment methods again. The reason is in words of wsctl, such as
  "Not enough money or no credit left". What the provider said exactly stands in the history that staff see.
- **Once it is paid**, it has the receipt, how each thing in the order is getting on, and when what is paid next.
  Somebody new, who has neither a password nor a passkey yet, finds there how to get one.

As long as a service is not set up, its own page has what is left to do as well: to pay, to review the order and to set it
up, each with who does it. For a website whose domain is registered elsewhere it also says to which address or name
servers the domain has to lead, and whether it does.

Somebody else can pay an order as well, such as the accounts department of the customer. **Payment link or quote** at the
checkout asks for their address, and they get a mail with [a link](#when-somebody-else-pays) once the order is placed. The invoice is
then due on the last day of the link, so what they pay stays as it was ordered until then. Whoever is new, or has
[not confirmed their address](security.md#whose-an-address-is), makes the link on the page of their order instead, and passes it
on themselves. If they have chosen a transfer, they press **Change payment method** there first. If somebody has to decide
first, the same form makes [a quote](#a-quote-that-a-customer-makes) instead, and nothing is ordered yet.

**Mail the first invoice** says whether the invoice of an order also comes by mail.

### What costs nothing

A product that costs nothing, and has nothing to choose that does, is ordered on its own page, without the cart and the
checkout. Somebody new writes an e-mail address, a name and a country there, and gets the account with the order. If the
product [ends by itself](#a-last-day), the page names that day, and the one on which a mail reminds of it, unless staff have to do
something before the days begin.

Some still take the way through the cart: whoever has to confirm an address first or may not order for the account, and whoever
can register or transfer a domain along with the product.

### Temporary addresses

Whoever has no domain yet can choose an address below a name of yours, such as `camille.tokyo1.example.net`. Enter that name in
**Temporary addresses below** on the page **Setup** of the product, and have every name below it lead to the server, with a DNS
record for `*.tokyo1.example.net`.

- With **Domain required** on, customers choose between such an address and a domain. With it off, the product is ordered
  with such an address only, as it suits a trial.
- What a customer chooses has 3 to 63 characters. An address belongs to one service, and is free again once that has ended. Those
  that people would take for yours, such as `www` or `login`, nobody gets.
- Nothing else can be ordered for a name below yours, so nobody comes by the address of somebody else with another product.
- Take a domain that you use for nothing else. Browsers let websites below one domain set cookies for each other, and what
  one customer does there falls back on the name.

### What staff do with an order

The orders that are **Pending** are a queue. [What waits](operating.md#what-waits) leads to it, and so does its tab in the list
of orders: those who have waited longest come first, and in a window with some room the first of them stands beside the list.
**Accept** does the usual with one press: it sets up everything whose time has come. What waits for its payment goes on
waiting. The order stays where it is and shows what came of it, until you go to another one.

What an order says before you decide:

- **Items** says of each thing on which server or through which registrar it is set up, whether that happens on acceptance,
  after payment or by staff, how often it is billed and what it costs. For domains it says whether the registry has them
  free, and whether they point to your servers.
- **Checks** has a line for everything that may be worth a look, also where there is nothing to see. None of it stops
  anything:
  - the country of the customer beside that of the card, which is known if Stripe or Mollie took the payment
  - the e-mail address: whether somebody has opened a mail there, and whether it is at a provider where anybody opens a mailbox
  - when the account was opened, and whether that was less than a day before
  - how many orders came earlier, and how many of them were paid back
  - payments for this order that failed
  - orders and accounts of others from the same IP address within a day
  - earlier orders that were fraud
  - what the customer owes besides this order, and for how long
- What the customer wrote with the order stands below.

The number of the order leads to its own page. There a line of time says when the order was placed, paid and accepted, how it
stands today, and when something in it is next to be paid for. **Source** says who placed it, from where, with which promotion,
and who gets a commission for it. The menu at the IP address leads to all orders from there and blocks it, which needs the
permission to change settings. In IPv6 that is the network of one customer. **Activity log** has what was done with the order,
with its payments and with what could not be set up.

Once the order is accepted, **Items** says of each thing how it stands, on which server or with which registrar it is, and what
each further period costs, with the taxes and discounts of the customer.

**Accept with options** in the menu of the order decides more. For each service you say whether it is set up on acceptance,
after payment or manually, on which server, with which package of that server, which user name, which password and which
language, and whether the welcome mail is sent. A server that is full or closed is in the list, but cannot be chosen, and
languages are there for panels that wsctl can tell one. For each domain you say when it is ordered, and from which registrar.
Below stands where something is set up at once and who gets a mail. What you leave as it is follows the product, the
customer and [the rules for choosing a server](integrations.md#panels). What waits for its payment is set up
later as you said it here.

With a keyboard, `A` accepts, `R` refuses, and `J` and `K` go to the next and the previous order. What you accepted can be
undone for some seconds, as long as nothing was set up. If a colleague accepts an order that you have open, you see that it is
done, and it is never accepted twice.

If a server or a registrar does not do what the order needs, the order is called **Set-up failed**. **Items** says why, and how
often it was tried, and **Try again** has everything that failed done once more. That needs the permission to change settings.

**Refuse** asks for the reason, which only staff read, in the log. If it is fraud, the order counts as fraudulent, and otherwise
as cancelled. What was not set up yet goes, and a credit note takes back what was unpaid for it. An order that you have
accepted already has the same form in its menu, as **Cancel order**.

- If the order is paid, you choose what becomes of the money for what goes: it goes back to where it came from, becomes
  credit, or you keep it. What did not come through a payment provider can only become credit. Whoever gives money back needs
  the permission for refunds.
- The customer gets a mail, in which your **Message to the customer** stands if you write one. Without the tick there is no
  mail, and it is off at first if the reason is fraud. A credit note is mailed in any case.
- What runs already stays, with its lines on the invoice. **Delete running services too** ends it as well, with
  everything on the servers, and needs the permission to have panels do something. Domains that are registered stay in
  any case, and so do those that are on their way: wsctl cannot stop a registrar, and such a domain comes all the same.
- Before you send the form, it says what comes of it: the credit note with its number and amount, invoices that go, and who
  gets a mail.
- If the provider does not pay back, the order is refused all the same and the money becomes credit. You are told, and can pay
  it back from the payment.

As long as no money went back, nobody got a mail and nothing that ran was ended, this can be undone for some seconds too.

**Set back to pending** takes this back: what was cancelled waits to be set up again and is taken off the stock, and what is
not paid is invoiced once more. Accounts that were deleted do not come back. What the order was to renew or change does not
either: renewals are billed as usual, and a change has to be ordered anew. An order of nothing else therefore stays
cancelled. An accepted order can be set back too, which changes nothing but the status.

**Delete order** is for orders that are cancelled or fraud. The services and domains in it that never ran disappear with it.
Invoices stay, and so does everything that a paid one names.

**Labels** above the list of orders is where you make labels of your own, such as “Waits for documents”. Each is for orders
of one status. You add them, name them anew and drag them by their grip into the order in which they are offered; with the
keyboard, press the grip, choose the place with the arrow keys and press it again. Beside each is how many orders have it.
Nothing changes before you save. Only staff see labels. An order loses its label when its status changes, and keeps its
status when its label is deleted.

The list has a tab for the orders that wait for somebody to accept them, for those whose **set-up failed**, for those that
**wait for payment** and for those that were cancelled, each with how many there are. A set-up failed if the order was
accepted and a panel or a registrar could not do what it was asked for. An order waits for payment if it was accepted before
its invoice was paid. The list finds orders by their number, by the name or the e-mail address of the customer, by a
domain in them, and by the IP address or the network that they were placed from. You can narrow it down to those that are paid, unpaid or have nothing to pay, to a label, and to the days on
which they were placed. **Export** downloads what the list shows then, all pages of it, for a spreadsheet.

Tick some orders [in the list](first-steps.md#lists) to accept, refuse or delete them at once. Those for which a rule
forbids it stay as they are and stay ticked, and you read why. **Write to customers** begins a
[mail](mail.md#write-to-customers) to all who placed the chosen orders, each of them once.

**Cancel unpaid orders** cancels an order that is still unpaid so many days after its invoice was due. It is off at
first, so that unpaid orders stay. An order of which something runs already, because its product is set up **When ordered**,
is not cancelled but reminded, suspended and ended like an unpaid renewal.

### Orders that staff place

**New order** places one for a customer, such as on the phone. It is on the page of the customer, and in the menu that makes
something new and above the list of orders, where you first choose the customer. It works like the store, and goes further:

- **Add product** finds one by its name or its group, hidden ones too, and `Enter` takes it.
- **Other price** stands in the place of the one of the catalogue, with its own setup fee, and makes it possible to sell
  a product in a billing cycle that the catalogue has no price for. It includes the options that are chosen, and the
  discount of the customer's group is taken off it, as of any price. The service keeps it for its renewals.
- The discount can be a promotion code, or one for this order alone: a percentage, an amount or the setup fee, for the first
  payment only or for renewals as well. It is listed with the promotions afterwards, as used up.
- The order is accepted at once, or waits like any other.
- The customer gets the confirmation and the invoice by mail, or not.
- With **No invoice** everything counts as paid until its first renewal, and is set up, registered or transferred at once.

Beside the form you see what the order comes to by now, taxes included, and what is still missing, such as the domain of a
product that needs one. You read it in your language, and it says in which one the invoice is written. What the stock or the
limit of a product forbids is refused for staff as well. For somebody who is no customer yet, add the customer first.

What a customer has already is not ordered but [entered](first-steps.md#customers-you-already-have), without doing anything
at a panel or registrar.

## When a period begins and ends

A service is paid from one **Next due date** to the next. That is the first day that is not paid for.

Without a **Billing day**, each period begins on the day of the month of the order. In a month that does not have it, the
last day counts: monthly from 31 January, the next periods begin on 28 February and 31 March.

With a **Billing day**, everyone pays on the same day, and the first period is shorter. It costs its share, by days, of the
full period that ends then:

> A product costs 9.00 a month, and its billing day is the 1st. Ordered on 21 June, it costs 3.00 until 1 July, as ten of the
> thirty days of June are left.

A first period with fewer days than you enter under **Also charge the next period if the first is shorter than** is
charged together with the period after it.

With **Bill on the day of registration**, every customer pays for everything on the day of the month on which they have
registered. This goes before the billing day of a product. Add-ons follow their service as always, and domains the day of
their registration.

The regular price of a service is agreed when it is ordered. What a product costs in the store can change without touching the
services that run. To change what one customer pays, edit the service.

### New prices for what runs

A **price change** is planned for a day. Every period that begins on that day or later costs the new price. What is invoiced
or paid already stays, so nobody pays more for a time that they have paid for.

There are two ways to plan one:

- **Change price** on the page of a product is about what it costs in the store. For each currency and billing cycle you
  enter what it costs from then on, and choose whether that is for new orders, for the services that exist, or for both. A
  service becomes as much dearer or cheaper as its product, once for each of its quantity, so that it still pays for its options.
- **New price change** on the page **Products → Price changes** is about what customers have, and leaves the store as it is. You choose
  services or domains by product or extension, billing cycle or years, status, currency and present price, and raise or lower their
  prices by a percentage or an amount, or set them to one.

Beside the form stands what it would do: how many prices of how many customers change, what that brings in more or less by
the month, when the first and the last of them renew, and what keeps its price for which reason. If any of this has changed by the
time you press **Schedule**, wsctl plans nothing, and you look at it again.

- **Leave out prices that differ from the store** spares what was agreed with a customer. **Leave out prices lowered by a
  promotion** spares those as well. Otherwise the promotion ends with the new price.
- **Mail to customers** tells each of them, once, which of their services and domains cost what from when on, in their language and with
  your **Reason**. The day of the change is so many days later as **Notice of new prices** in **Settings → Orders and services** says,
  which is 30 at first. Your contracts or the law may ask for more. Without a mail, a change can begin today.
- The prices are those before the discount of a customer's group, with the options and the quantity of the service in them.
  The mail names what the customer pays, with the discount.
- What is free stays free, unless you give 0 as the present price. Premium domains cost what their registry says.
- Customers see the new price and the first day that costs it on the page of the service or domain.
- A service has one planned price at most. It is dropped if the service gets another price, plan or owner before, or ends.

The page of a price change shows who got the mail, who did not, and who pays the new price already. **Withdraw** takes it back as
long as nobody was invoiced at a new price. Nobody is told of that, so if the mails are out, [write to these
customers](mail.md#write-to-customers).

### Services of all customers

**Sales → Services** has a view for each question that comes up every day, with how many services are in it:

| View                | What is in it                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Pending**         | Services that wait to be set up                                                                                     |
| **Set-up failed**   | Those that the panel could not set up. They are not among the pending ones                                          |
| **To be suspended** | Those that run while something for them is overdue, unless you have exempted the service, its customer or the group |
| **Suspended**       | Those that are suspended, for whatever reason                                                                       |
| **To end**          | Those with a last day, those that customers or staff have end, and suspended ones that are deleted if nobody pays   |

**Suspension or end** is the day on which that happens if nobody pays and you change nothing. The search finds services by
customer, domain, address and user name, and **Export** makes a file of what the list has just then.

### One service

The page of a service says at its head what counts now: when it is due next and how that is paid, or since when it is late and
when it is suspended, or who suspended it, why, and what lets it run again. Below, a line leads from what was done about
the last invoice to what comes next if nobody pays and you change nothing: the charge, the overdue notices, the
suspension and the renewal.

- **Contents** has the service, its options and its add-ons, with what they cost in each period and the taxes in that.
- **Account** has the server, the package, the user name and the password, [where the domain leads](integrations.md#where-domains-lead),
  and how much disk space and traffic is used of what is included.
- **Unpaid invoices** is there while something is late. It has all overdue invoices of the customer, as a payment is
  often for more than one of them. **Overdue** beside it says [what comes of that](#suspension-and-deletion) for this service.
- **Related** leads to its order, its domain, its tickets, and all invoices that it is on.

What you do with the service is in the menu at its head.

**Change password** there gives its account at the panel another password: a new one that wsctl makes, or one that you enter.
Panels that choose passwords themselves choose this one too. The customer gets a mail with a link that shows the password
once, within 24 hours, so no mail has the password itself. The link goes to the address of the customer alone, and stops working
when the password is changed again or the service is given to another customer. With **Not sent** nobody is told. The
password is kept with the service, and the log says who has looked at it.

The first password of a new service comes the same way: beside the mail that the service is ready, another one has the link,
which works for seven days. If you want the password in the mail itself, change the text of **Service ready** in **Settings → Mail
templates** so that it says `{{password}}`. Then there is no second mail. Members of the account whose permissions do not
reach that far read dots in its place.

**Edit** puts the record right, and changes nothing on the server. Beside each field stands what the server has now, in red
where it is something else, and **Use this** takes that over into the form. Nothing is kept before you save. wsctl finds the
account by the same signs as [when it compares a whole server](first-steps.md#customers-you-already-have). Below are the price, the cycle, the due date
and until when it runs. None of that makes an invoice. The user name, the server and the password decide which account the
customer gets into, so they need the permission for passwords.

**Edit** on the page of a domain is the same with its registrar, which tells the status and the day of expiry.

### Products of a customer

**Products** on the page of a customer has everything that they have and had in one list: services, add-ons and domains, with
what is in use before what has ended. You can narrow it down by type, server or registrar, and billing cycle. A domain that is
renewed for a year counts as yearly.

**Total** adds up what renews by itself, for each cycle and for 12 months. What is cancelled, was not set up yet or does not
renew is not in it. Prices are those of the list, before taxes that are added on the invoice. Beside it are the billable
items that wait for an invoice.

### Several services at once

Tick services in **Sales → Services**, or services and domains under **Products** on the page of a customer, and choose
below the list what is to be done with all of them:

- set the price for each period, the billing cycle, the next due date or the payment method, put off the suspension, or set
  another status. This changes the records and nothing at the panel or registrar. Without a price of your own, another cycle
  costs what the catalog asks for in it, options and promotion included. A due date moves no money: what was paid stays paid,
  and nothing is invoiced for the days that are skipped. A price can be set as long as all customers have the same currency.
- have it set up, suspended, resumed or deleted at the panel, or registered, renewed or compared at the registrar.
- delete the records of what has ended. That is possible only on the page of the customer.

Each of them is done on its own. If one cannot be done, such as a due date for something that is paid once, it stays as it
was, and the page says which one and why. All others are done.

### Renewals ahead of time

With **Early renewal by customers**, which is off at first, customers can pay for the next period of a service before they get
the invoice for it, with **Renew** on their page **Renewals**. It costs what the next invoice would cost, and the next due date
moves by one period as soon as it is paid.

How early that is possible depends on the cycle. At first it is one full period before the next due date, and less if
you say so. With 0 a cycle cannot be renewed early. A product or an add-on can have **Own limits for early renewals**.

Only active services can be renewed, and not while an invoice for them is open or their cancellation is requested. If the
renewal is still unpaid on the day on which the service would be invoiced anyway, it is taken off the order, and the service
is invoiced as usual. An order that only renews services is accepted as soon as it is paid, whatever you have chosen for
other orders.

### A price for some payments only

A product can have a **Number of payments**. After so many periods, of which the first counts even if it was shorter, the
service is **Paid in full**: it goes on running and is not invoiced any more. Staff see the day at the service as **Paid in
full from** and can move or remove it. If they set the status to **Paid in full**, that day is the next due date.

Nothing is left of such a service that could be priced, so its customer cannot change the plan.

### A last day

A product that **ends after** some days is deleted by the daily work when they are over, whatever was paid. They are
counted from the day on which it is set up. Nothing is billed for the time from that day on. The first period costs what
the store says, and a later one that would go beyond the last day costs its share by days. The customer gets a mail,
with the text that you choose at the product under **Farewell mail**.

Some days before, a mail reminds the customer of the last day: as many as **Remind of the last day of a service** in
**Settings → Orders and services** says, 3 at first. It leads to the other plans, if customers can change to one. Nobody is reminded of what
they have cancelled, or of what lasted no longer than that from the beginning.

That makes a trial:

- For a trial of a product that costs nothing, make a free product that ends after 14 days. Customers [order it on its own
  page](#what-costs-nothing), and whoever has no domain chooses a [temporary address](#temporary-addresses). With **Possible
  changes** your customers can go on with one that costs something. Then the last day is gone.
- For a first period without charge, give a [promotion](#promotions) of 100 %. The order asks for a payment method then,
  because the next period has its price.

Staff can give every service a last day, under **Ends automatically on**, and take it away. What is already invoiced for
the time after it, and not paid, is taken off the invoices.

## Renewals

Every day wsctl looks for what begins within the days of **Invoice renewals**: services, their add-ons, and domains with
automatic renewal. All of one customer comes on one invoice, which is due on the first day that one of them begins.

The payment method that the customer chose when ordering is the first that the invoice offers, if everything on it agrees.
There are three such numbers: for what is paid for one to six months at once, for what is paid for a year or longer, and for
domains. Who pays for a year may need more time, for example 30 days.

Without **One unpaid invoice per service**, each period is invoiced at its time, also while earlier ones are unpaid. With it, a
service, an add-on or a domain gets no further invoice while one for it is unpaid. As soon as that is paid, the periods that
were missed follow, one with each daily work.

Staff can invoice earlier: **Renewals** on the page of a customer lists all services, add-ons and domains that go on, with the
next period and its price. Those that you choose are invoiced at once, for that one period, and are due on the day that it
begins. What has an unpaid invoice cannot be chosen, so nobody owes two periods because a button was pressed twice. The same
page has a button for what the daily work would invoice today, for example after you have changed a setting.

### Work by the hour, and whatever else you are paid for

**Billing → Billable items** holds what is no service: an amount, or hours at a rate. You add one there, on the page of the
customer, or with **New** in the bar at the top, in words of your own or with the name and price of a product. The time worked on
[projects](projects.md#time) becomes such items when it is billed, and so does an amount that staff
[bill from a ticket](support.md#billing-from-a-ticket). The internal note is only for staff. Each item has a plan:

- **Not planned** keeps it until you decide.
- **Next invoice** puts it on what the daily work invoices next for that customer, such as a renewal. The form shows the day on
  which that is.
- **On a day** has the daily work invoice it on that day. Today means with the next daily work.
- **Repeatedly** has it invoiced again every so many days, weeks, months or years, without an end or as often as you
  say.

With a day of its own you also say how many days the customer has to pay, and whether they get a mail about the invoice. What
is invoiced on the same day comes on one invoice: it is due on the earliest of these days, and is mailed if anything on it is to
be. Anything else is due after 14 days.

The list opens with all that is not invoiced yet, first what nobody has planned. The other views have what is planned, what was
invoiced for the last time, and everything. Each row says how many hours it is, who recorded it and when, and when it is
invoiced. Below stands what all of it comes to, for each currency.

Tick several items to deal with all of them:

- **Invoice now** gives each customer one invoice for what you chose, at once and once, whatever the plan says. The page of an
  item has the same button, and **Renewals** on the page of the customer does it together with services and domains.
- **With the next invoice** and **On a day** plan them. What repeats keeps its days, so these are not there as long as such an item
  is ticked.
- **Delete** removes what was never on an invoice.

The page of an item shows the last invoices and the next days in a line, all invoices that it was on with what it came to there,
and what was changed and by whom. **Edit** shows below each field that you change what it was before. It changes only the
invoices that follow. What was on an invoice stays with the books: **Stop** has it not be invoiced any more, and you can plan it
again. If it is taken off an invoice, or the invoice is cancelled, it is back at **Not planned**, unless its plan goes on.

### Another due date

A customer may want to pay on the first of the month. **Move due date** on the page of a service takes the new day, which
is at most one billing period later, or a day of the month, of which the next one is meant. Below stand all services of
the customer that can be moved. Tick those that are to be due on the same day, so that they come on one invoice from then
on. One that cannot be due on that day stays as it is.

- **Issue invoice** bills the days from the next due date to the new one, at their share of the price. The page shows how
  that is worked out. All of them are on one invoice, and the services move as soon as it is paid. Until then nothing
  changes, and nothing has changed if you cancel the invoice.
- **No charge** moves them at once, and nobody pays for these days.

To move a service to an earlier day, [edit](#one-service) it and write down another due date.

Nothing is invoiced for a service whose end was asked for, and nothing for an account that is closed.

## Taxes

With **Charge taxes** on, wsctl looks for the [tax rules](first-steps.md#2-taxes) that fit the address of the customer.
There are two levels, for countries where two taxes are due. On each level the most specific rule counts: one for the
area before one for the country before one for everywhere. As long as the address of a customer is not known, they count
as someone at the address of your company. For visitors with something in their cart, wsctl begins with the country that
their browser tells, and at the checkout goes by what they enter there.

- Taxes are charged on the sum of the taxed lines, and each tax is rounded once. Where the law wants it, **Round taxes for
  each line** rounds each tax on each line and adds up the results.
- With **Prices include taxes**, the total is the sum of the prices, and the taxes are taken out of it. The net amount is
  rounded, and the taxes are exactly what is left, so that they always add up.
- Prices that include taxes include those at the address of your company. Who pays no taxes does not pay them either: of 11.90 with 19 %
  in it, they pay 10.00. This is so everywhere, in the shop, in renewals, changes of plan and fixed late fees, and in the
  lists of what recurs. What you write on an invoice or a quote by hand for such a customer is charged as you write it.
- With **Second tax on top of the first**, the second one is charged on the amount with the first.
- Rates have up to three decimals.
- A credit note takes back the taxes of what it takes back, at the rates of the invoice. Several of them together never take
  back more or less than the invoice charged, to the last cent.
- A rule with a rate of 0 % stands on the invoice with its name. That is a place for the reason why no tax is due.
- Products and add-ons are taxed if they are marked as **Taxable**. Domains and late fees have settings of their own,
  **Tax domains** and **Tax late fees**, which are off at first.
- A line that staff write on an invoice or a quote has a box **Taxed** too. **Tax lines written by hand** says whether it is
  ticked at first.
- Buying credit is never taxed. The invoice that is paid from it is.

The rates and the names are fixed when the invoice is written, for a draft on the day of the draft. A change of a rule
counts for the invoices that follow.

Customers read in **Profile** which taxes they pay. Before they save another country, area or tax ID there, they see the
taxes and what they pay each month with them, as it is and as it will be, and on which day the first invoice says so.
Invoices that are issued stay as they are.

### Rates of the European Union

A company in the European Union that sells to consumers in other member states charges the tax of each of them, once it
sells enough there. **Add EU rules** in **Settings → Taxes** adds a rule on the first level for every member state that
has none for the whole country. The rates come from TEDB, the database in which the European Commission publishes what
the states report. Spain gets rules of 0 % for the Canary Islands, Ceuta and Melilla as well, which are outside of the
common tax area. A company that sells less than that charges everyone the tax of its own country: choose its rate in place of
the **Rate of each country**, and all of the rules get it.

Such a rule has a **Published rate** as its **Source**, that of its own country or of yours. With a **Fixed rate** it keeps what
you enter. wsctl asks for the rates when you save the rule, and then each day before it issues invoices. A rate that has changed is in the **Activity log**, and counts for the
invoices that are written from then on. If nobody answers, the invoices of the day have the rates of the day before, and
wsctl goes on asking for some hours. Then it shows that in **Operations → Status → Health**.

Some regions have rates of their own that are not published in a way that wsctl could follow, such as Madeira and the
Azores. If you sell there, add rules with a fixed rate.

Two reports are for what you have to declare. Both begin with this quarter, and **Choose days** has any other time.
**Taxes by country** has the taxable amount and the tax for each country and rate, for the one-stop shop of the European
Union, and **Reverse charge** has the companies that owed the tax themselves, by their VAT number, for the recapitulative
statement. Both count an invoice on the day on which it was paid, each currency by itself.

### Reverse charge

A company in another country that buys from you owes the tax there itself, if it has a valid VAT number. Its invoice
then has no tax and says why, in the words that the law wants in the language of the customer. wsctl does this when all
of these are true:

- Taxes are charged, and the settings have the address of your company.
- The address of the customer is in another country than yours.
- A tax authority has confirmed their VAT number, and the number is not one of your country.

wsctl asks the authorities that are switched on in **Settings → Tax**. It asks as soon as a number is
entered, and again when the last answer is older than 30 days. **Until a number is confirmed, taxes are charged.** A
customer sees in the account and at the checkout what is known about the number. If an authority does not know it, they
get a mail. Nobody is told anything while the authority does not answer: wsctl tries again for some hours, then shows it
in **Operations → Status → Health**, and asks again with the next daily work.

Somebody who orders for the first time does not have to wait for that. wsctl asks while they fill in the checkout, and the
sum there has no tax as soon as the authority confirms the number. The name and the address that the authority has for the
number are filled in where they have not written any, and can be changed. If it takes longer than eight seconds, they see
the sum with taxes, and that is what they are charged. The answer is kept with the account that the order makes.

Each answer is kept, with the name and address that the authority has for the number, and with a reference that proves
your question if your own VAT number is in **Settings → Company**. You find them at the customer, under **VAT number**,
where you can ask again as well. Nobody can change them. The customer reads on each invoice without tax for this reason
what the authority has last said about the number that is on it: whether it is valid, when that was checked, and the registered name.

What was charged only because the authority had not answered yet is given back. As soon as it confirms the number, a credit
note takes back each invoice that was written while wsctl was waiting, and a new one without the tax takes its place. What
was paid pays the new one, and the rest is credit. If an invoice is on hold, for example because [the money is on
its way](#payments-that-take-some-days), this happens within a day after that ends.

Other invoices keep their taxes: those from before the number was entered, those that were written after an authority had
said that it does not know the number, and those from a time in which no authority was switched on. If one of them should
have had no tax, [replace it with a corrected one](#correcting-an-invoice).

Whether your service falls under the reverse charge, and what you have to report about it, is for you and your tax adviser to
decide. With the authorities switched off, wsctl never applies it.

## Rounding

Amounts are whole numbers of the smallest unit of a currency, such as cents. Shares and percentages are rounded to it, and a
half goes away from zero: 0.5 cents become 1 cent.

## Paying

A customer can pay an invoice in parts. It is paid when the payments and the credit on it reach what there is to pay: its
total, less credit notes, plus debit notes. Only then are services extended, set up or reactivated.

A payment has a reference, and the same reference of the same payment provider is booked only once, however often it is
told. For money that comes without a payment provider, staff use **Record payment** on the page of the invoice. The
amount is what is still open, and what is more than that becomes credit. The same rule protects you from entering one
transfer twice: as soon as you type a reference that a payment has already, that payment is shown below it. Cash and
cheques have no number: choose **Other**, say which, and leave the reference empty, and wsctl gives the payment a number.
The day of the payment is the day on which the money arrived, which may be before today, and reports count it there.
Above the button stands what will come of it: whether the invoice is paid, which automatic charge is called off, what
becomes credit, and to whom the mail goes. The arrow beside the button has the kept payment methods of the customer, to
charge one of them.

For everything else, **Record payment** is on the page of a customer, and in **Billing → Payments**, where you first
choose the customer. **Direction** says which way the money went:

- **Received.** Beside the amount are the unpaid invoices of the customer, those due first at the top. Each gets what there
  is left to pay for it, until the money is used up. Untick what it does not pay, or write how much an invoice gets: the
  others share what remains. What is left over becomes credit if **Customer credit** is ticked, and is only noted if not.
  The last line says how much of the money is allocated.
- **Paid out**, for what you have paid a customer that belongs to no invoice. wsctl notes it and sends no money. It is taken
  from the credit, which has to be enough for it, or only noted.

With **Send mail to**, the customer gets one mail for all of it, which names the amount, the invoices and the credit that
there is now, and has the documents of the invoices that are paid. Otherwise nobody is told, nor of an invoice that is
paid with it.

**Billing → Payments** has all of it. It can be narrowed down to a period, a payment method, and money that came in or
went out, and searched for a reference, a customer or the number of an invoice. Below the list stands what all of it
comes to, for each currency by itself: what was received, what was paid out, and the fees.

The page of a payment says who started it: the customer, your staff, or wsctl with an automatic charge. **Settlement** is
the way of the money: what the customer paid, in which currency if it was another one, what the payment provider kept, with
which payout Stripe or GoCardless sent it to your bank, and the day on which it arrived there, if you [read in what your bank
tells of](#transfers-that-your-bank-tells-of). A payout has the money of many payments, so its amount is that of all of them.
**For** has the invoices that got something of it, with what is on them, and what became credit. **Receipt** is a PDF for
the customer, in their language, which says the same without the fee. The note beside it is for your staff alone, and is
saved where it stands. Below it is all that was done with the payment, and the mails that told of it.

**Edit** on that page puts right what staff have entered: the amount, what it is for, the day, the way, the reference, the
fee and the note. If the amount changes, or what it is for, wsctl takes the payment out of the books and enters it anew in
one step, and both entries stay. The same happens with a payment that your
[accountant has](operating.md#books-for-your-accountant) already, unless only its note changes. Before you save, you see
which invoices are paid then, which are owed again, and what becomes of the credit. A payment of which something was
refunded keeps its amount. What a payment provider told has no **Edit**: of that, only the note is yours.

**Take out of the books**, at the end of the same form or beside the receipt, is for money that never moved. Its invoices are unpaid again, and
the credit that it made is taken back. Both this and another amount need **Refunds** of billing.

A payment in another currency than that of the account is not booked, unless wsctl asked for it [in that
currency](#payments-in-another-currency). As the money has moved all the same, it is [kept for the staff to
decide](integrations.md#payment-providers).

### The first page of customers

Customers begin with an overview of four short lists: their websites and services, their unpaid invoices, their open tickets,
and what is paid for next. As soon as an invoice is overdue, the unpaid invoices come first, with the days since they were
due and the day on which a service is suspended for it. Orders that are pending and quotes that can be accepted are listed as
long as there are any. Contacts see of it what they may see.

### The list of products

**Products** has everything that a customer has and had: websites, other services and domains. A website is a service with a
domain whose product is **Web hosting** or **Reseller hosting**. Each has its plan with its add-ons, how much space it uses, until when it is
paid, whether it renews itself and what it costs. What has ended stays, with the day on which it did. The list can be narrowed
down by plan, status and renewal, searched, and kept as a CSV file.

Several that are ticked are renewed together with one invoice and one payment, or have their automatic renewal switched on or
off. Whatever cannot be changed stays ticked, with the reason. Domains that are ticked have
[more settings](integrations.md#registrars) that are changed together.

### The page of a website

A website has one page under its domain, such as `/sites/example.com`, and any other service has one under its ID. It says
how the service stands, when it is paid for next and by what, and which add-ons, domain and certificate belong to it, each
with its price and the day until which it is paid or valid. A line of days has what happened and what comes: the changes of
the plan, the next payment, and when the certificate and the domain end.

- **Before it runs**, the page shows how far its order is: payment, review and setup, and who has the next step.
- **While it is suspended** for an unpaid invoice, the page leads to paying that one, and names the day on which the service
  is deleted with all its data.
- **Once it is cancelled**, the page names its last day, and has **Withdraw cancellation** until then.

Beside it are the mailboxes, [the backups](integrations.md#the-backups-of-a-website), the use of the last twelve months, the sign-in details and the plan, as far as [the
panel](integrations.md) has something for them and a contact may see them. The use can be kept as a CSV file, day by day.

### The orders of a customer

**Orders** has everything that a customer has ordered: new products and domains, renewals paid ahead, and
[changes of a plan](#changing-a-plan). Each says what was ordered, what it is for, and how it stands: unpaid, in progress,
completed or cancelled. Customers do not read that an order was marked as fraud, but that it is cancelled. The list can be
narrowed down by status, product and day, searched by number and by what is in an order, and kept as a CSV file.

The page of an order has what each thing in it costs, its invoice, what the customer wrote with it, and what happened to it
and to its invoice. As long as nothing of an order is paid, runs or is on its way, the customer can cancel it, and its
invoice with it. A transfer that is only announced does not keep them from that. If you [cancel unpaid orders](#what-staff-do-with-an-order), the page also says on which day that happens.
What the customer wrote can be changed until the order is accepted.

What happened names those who sign in to the account. Of your staff it says only that it was staff. Contacts read about
invoices, services and domains what they may see of them.

### All renewals of a customer

The page **Renewals** has every service with its add-ons and every domain that is paid for again and again: until when it is
paid, by which [kept payment method](#kept-payment-methods), and what the next period costs with the taxes. Below it is what each of the next
twelve months will cost, with what is overdue in the first of them. It can be kept as a CSV file.

**Auto-renewal** is a switch for each of them, and what it did can be undone right away. For a domain it says whether the domain is
renewed. For a service, off asks for its end after the time that is paid, and on withdraws that. So it can be switched for
services only with **Cancellation by customers**.

### The invoices of a customer

**Invoices** has every invoice of a customer, with what it is for, how it was paid or what will be charged for it, and how it
stands. Above them is what is unpaid, when the next payment is due, and what the customer has paid this year; as soon as
something is overdue, how many invoices are, and the day on which the first service is suspended for one. The list can be
narrowed down by status, website and year, searched by number, contents and amount, and kept as a CSV file. Invoices that are
ticked are downloaded as one PDF.

An invoice says how its amounts come about: **Calculation** beside its contents has the period of each line, and where a line
is for a part of a billing period only, the full price and the days of it. That is so for a first period that ends on a fixed
day of the month, for a change of plan, where the unused days of the old plan stand below the new one, for a last period
before a service ends, and for a due date that was moved. Below the lines are the net amount and the sum of each tax. A line
that stands [for several alike](#customer-groups) has only its amount.

**Scheduled** below the list says what comes next by itself: the day on which each renewal is invoiced, the day on which its
[payment method is charged](#kept-payment-methods) or, without one, on which it is due, and the same for what is unpaid now.
Contacts read there about services and domains what they may see of them.

Payments name the card or the account that was charged if the payment provider tells it, such as Visa •••• 4242, and
the provider otherwise.

### Several invoices at once

Customers with more than one unpaid invoice pay all of them with one click, on their first page or above their invoices, or
tick in the list which. They pay the sum with one payment, in any way that you offer. Each invoice stays as it is and gets its part. Nothing new is owed:
what brings the invoices together has no number, and neither lists nor reports know it. If one of them is paid in
another way meanwhile, only the rest is asked for, and what arrives too much becomes credit. The page shows the net sum and
each tax of all of them, as long as nothing of any was paid or corrected.

Staff can ask for it as well. **One payment with others** on the page of an invoice makes a [link](#when-somebody-else-pays)
that is good for 14 days, and asks the customer by mail to pay if you want. You can switch this off for customers under
**Joint payment of several invoices** in the settings. Staff can always do it.

### When somebody else pays

**Payment link** on the page of an invoice, or of several that are paid at once, makes a link with which somebody pays them
without an account, such as the accountant of the customer. The customer chooses for how long it is good, 14 days at first, and
copies it or has wsctl send it by mail, with a few words of their own and with the invoices as files. Whoever may pay the
invoices of an account can do this. wsctl sends it only for those who have [confirmed their own
address](security.md#whose-an-address-is). Others copy the link.

Whoever has the link sees who the customer is, the invoices that it is for, their files and what is left to pay, and nothing else
of the account. They pay in any way that you offer, and get the receipt at the address that they enter. Nothing of what they pay
with is kept, neither by wsctl nor by the payment provider. A way that charges only what is kept for the customer, such as a
bank debit through GoCardless, is not offered to them.

Once everything is paid, the link says so and does nothing more. After its last day, or when the customer takes it back, which
they do beside the invoice, it says only that it is no longer valid. Of the link itself wsctl keeps a digest, so nobody can
read it from the database. An account makes at most 20 links in a day.

### Credit

Credit is money that the customer has with you. It comes from

- buying it,
- paying too much, paying twice, or paying an invoice that was cancelled,
- a refund that you give as credit,
- a downgrade, if you allow it,
- commissions that are paid out as credit,
- staff, who [enter an amount](#adjusting-credit) with a reason that the customer reads.

**Billing → Credit and corrections → Customer credit** lists every customer who has any: how much, what gave it last, when it
changed, and what will take it next, which is a draft, or the invoice of the next renewal on its day. **By hand** stands
there if the invoices of the customer take no credit by themselves. Below are all changes of all customers. The figures
above are in your default currency. **Credit given** under **Reports** lists day by day what came to the credit of each
account, and why.

With **Pay with credit**, which is on at first, each new invoice takes what it can from the credit. Otherwise customers
and staff decide for each invoice. Customers can turn this on or off for their account, on their page **Credit** and on
that of their payment methods, and what they choose there counts from then on, whatever the setting is. A customer who
pays can use the credit and pay the rest in another way in one step. Credit cannot buy credit.

The page of the customer lists each change with what it was for, its invoice, and the credit after it. The list can be
searched, narrowed down to a kind or a year, and kept as a file for a spreadsheet. Above it stand the credit, and what was
added, used and earned as commission in this year.

Customers add credit in front of that page. They choose an amount and a payment method, and pay at once: a kept method is
charged, and otherwise the payment provider takes over. If the payment fails, the invoice for the credit stays, and can be
paid in another way. Under **Proposed amounts** you enter up to six amounts that they can choose with one click.

You decide how much credit customers can buy: the smallest and the largest amount at once, the balance up to which they can add,
and whether only those with an active order can add any. Amounts are in your default currency and converted for the others. What
a customer has ordered and not paid yet counts towards the balance. Credit that comes from refunds or overpayments is never
refused.

#### Adjusting credit

**Adjust credit** is on the list of all customers' credit and on the credit page of a customer. It has three kinds:

- **Add** gives an amount, with whether it is compensation, goodwill, a promotion or a correction. That word is for your
  staff. The reason that you write is what the customer reads.
- **Deduct** takes an amount away, never more than there is.
- **Invoice** mails the customer an invoice for the amount, which becomes credit once it is paid. The limits above do not
  bind staff.

If the invoices of the customer take credit by themselves, credit that you give pays the open ones at once, the one that is
due first before the others. The form shows which, and what is left, before you send it. With **Notify the customer by mail**
a mail says what was changed, why, and how much credit there is now.

### Payouts to a bank account

With **Payout of credit to bank accounts** and **Payout of commission to bank accounts**, which are both off at first,
customers can ask you to send them their credit, or what they have [earned](#affiliates). They do it on their page
**Credit** or **Affiliate program**, with the amount and the holder and number of the account, and enter their password.
Next time they can choose the same account again, of which the page shows only how its number ends. A mail confirms what
was asked for, so that they notice if it was somebody else.

wsctl sends no money. Each request waits in [**Workbench → To do**](operating.md#what-waits) for whoever may change
billing. Its page has the bank account to copy. Once you have made the transfer, **Mark as sent** takes the day and the
reference, books it, and tells the customer. **Decline** tells the customer why.

Credit leaves the account when it is asked for, so that nothing else is paid with it meanwhile, and comes back if you
decline or the customer withdraws the request. Commission stays where it is until you have sent it, and cannot be paid out
in another way while it waits. An account cannot be erased while a payout waits.

### Kept payment methods

Cards and bank accounts are kept at Stripe and Authorize.net, mandates at GoCardless and Mollie, and PayPal accounts at
PayPal, and never at wsctl. Stripe, PayPal, Mollie and Authorize.net keep them only if **Keep payment methods for
renewals** is on there. A customer gives one when paying at Stripe, or without paying with **Add** on their page of
payment methods, where they also choose its name, its place among the others and its address. While nothing keeps payment
methods, customers do not have this page in their navigation, and it says that each invoice is paid by itself.

Staff add one on the page of the customer, in **Payment methods** under **Billing**. Either they open the form of the
provider there, for what the customer tells them, except for PayPal: only the customer can sign in to their PayPal account to
approve it. Or they **ask for it with a link**, so that no number of a card passes through their hands. For the link they
choose

- who of the account gets it by mail, and for 7, 14, 30 or 60 days,
- at which providers the method can be kept,
- which unpaid invoices are charged to it at once,
- whether it is charged before the others from then on, and whether renewals are charged automatically.

Whoever has the link leaves the method without signing in. They see who the customer is, which invoices are charged at once and
whether later ones are, and nothing else of the account. The link is good for one method. A customer has one such link at a
time: a new one takes the place of the one before, and staff can withdraw it. If the provider confirms the method only later,
as with some bank accounts, the method is kept then, and the invoices are not charged with the link. If a charge is declined,
the method stays and the invoice is still to be paid. The log of the account says when a link was sent and to whom.

There, a payment method gets a name of its own and an address for its bills, if that is not the one of the account. The end
of a card can be changed after the bank has sent a new one; Stripe learns both. When the bank tells Stripe of a new end
or number by itself, wsctl takes it over. A bank account has no end.

Customers put them in the order in which they are charged, and staff can do the same on the page of the customer. Whether
customers can also remove one is **Removal of kept payment methods by customers** in **Settings → Invoices**. If it is off,
only staff can, so that renewals are charged as agreed. Before one is removed, the customer sees what it would have paid and
what is charged instead. Removing one here removes it at the provider as well. wsctl charges the first one:

- on the day when the invoice is due, or so many days before as **Charge saved payment methods** says,
- and, if it was declined, again so many days after the first try and so often as **Charge again after a decline** says.
  Providers count declined tries and may block a card after too many, so wsctl does not try every day.

If the first one is declined, the next one is charged at once, and so on to the last. The customer gets a mail only if none
of them pays. A card whose last month has passed is charged after all others, wherever it stands. If the provider cannot be
reached, nothing was declined, and the same one is charged again a little later.

Customers decide on the same page how that goes for their account:

- **Automatic charges**: without them, the customer pays each invoice by hand. Staff see and change the same as **Manual
  payment only**, among the [terms of the customer](#terms-for-one-customer).
- **Notice before a charge**: a mail so many days before the first charge of an invoice, with the amount and the payment
  method.
- **Limit per charge**: an invoice above it is not charged by itself. It is in the currency of the account, and is gone if
  that changes.
- **After a decline, charge the next one**: without it, only the first one is charged.

Below that are the coming charges, and every charge that was made or declined.

Customers can move the next charge of an invoice to a later day, from the menu of its page. **Postponing a charge by
customers** in **Settings → Invoices** says how many days after the one on which the invoice is due that can be, seven at
first; if it is empty, customers cannot move any. They never get as far as a day on which a late fee is added, or something is
suspended or ends. Until the new day the invoice shows **Charge postponed**, the customer gets no reminders, and can still pay by
themselves.

It charges what a customer owes: renewals, and invoices that staff wrote. It does not charge the invoice of an order, of a
change of plan or of credit, which the customer pays by themselves or not at all. If a charge is declined, the customer gets
a mail. A payment that the bank wants the customer to confirm counts as declined.

What came of each attempt to pay stands in the log of the invoice, which the [API](api.md) gives with everything else that
happened to it: when a customer went on to a provider, which kept payment method was charged with how much, by whom, and what
the provider said if it failed. A customer reads on the page of the invoice which attempts failed, when, and with
which payment method, and whether its card had expired. The page also names the days ahead on which it is charged, and on
which something is suspended or ends if nobody pays.

Each charge tells the provider who started it, as banks want to know: the customer, who pays an invoice on its page with
a kept payment method, or you, when wsctl charges by itself or staff charge one.
[Integrations](integrations.md#payment-providers) says what each provider is told. A mandate kept at Mollie is charged
only without the customer, so it is not offered on the page of an invoice; customers pay there on a page of Mollie.

**Notice of ending cards** sends a mail for each card in its last month, on the day of the month that you choose, and
once more if the bank sends a card that ends later. A card whose last month has passed is removed here and at the
provider on the first of the next month if **Keep cards that have ended** is off. It is on at first, as some banks still
let such a card pay, and customers see on their page that it has ended.

### The payment provider of a service and of an invoice

A service has the payment provider that the customer chose in the order, and its renewals have it too, if all services on
one invoice agree. It decides what is charged: only a payment method kept at that provider, and nothing for a bank
transfer. If a customer who pays by card has none kept, they get one mail at the first try, which leads to the invoice.
Without a provider, any kept payment method is charged.

Staff change the provider of a service in its form, and that of an unpaid invoice with **Choose the payment provider**.
Customers can pay an invoice through any provider, unless **Choice of payment provider per invoice** is off. Then they
pay through the one of the invoice.

A provider that is switched off is as if none had been chosen: customers pay the invoices of its services through any other,
and what is kept with it is charged no more, but another kept payment method is.

### How customers see the ways to pay

**Settings → Payment methods** has the providers that are set up, in the order in which customers see them. Drag them into
another order, or move them with the arrow keys. The boxes in the table say what each way is for, and both hold at once:

- **Orders**: the order form offers it.
- **Invoices**: invoices that are paid by hand offer it. A way that was already chosen for an invoice still pays it.
- **Renewals**: wsctl charges what the customer left with this provider when an invoice falls due. If it is off, the
  customer can still pay with it by hand.

Choose a way to change more about it:

- **Name for customers**, in each language that you want. The button then says "Pay with" and the name, and the order form
  lists the name. In a language without one, customers read the usual text, such as "Pay with PayPal", which is one of the
  [texts of the pages](customizing.md#say-it-in-your-words).
- **Currencies of the invoices**: it is only for invoices in these currencies. None chosen means all that the provider takes.
- **Payment currency**: a currency that the provider takes instead of the currency of the invoice.
- **Customer groups**: it is only for customers in these groups. None chosen means everybody. Visitors who are not signed
  in are in no group, so the order form does not show them such a way.
- **Minimum amount** and **Maximum amount**, in your default currency. In another currency they are converted at the
  [exchange rate](#several-currencies) of the moment. They hold for what is paid at once, so for several invoices together
  their sum counts.

What a way is not for, it neither offers nor charges by itself, whatever the customer left with it. As long as a way is only
for a currency or a group, that currency or group cannot be deleted, as the way would then be for everybody.

The boxes are for customers. Staff who enter an order can also agree on a way that the order form does not offer, and staff
can choose any for an invoice, but none takes what it is not for.

**Preview** shows what a customer is offered: choose one, and each way says whether it is available, or whether the currency
or the group is in the way.

### Payments in another currency

A way with a **Payment currency** asks the provider for what is owed in that currency, at the [exchange
rate](#several-currencies) of the moment. The customer sees the rate and the amount before they pay. That rate holds for a day for the same amount, so that what the customer saw
is what is taken, even if the rates change in between. The books stay in the currency of the invoice:

- A payment settles what it was asked for. If the provider takes less or more, it settles as much at the same rate.
- Its fee, a refund and a dispute in that currency count by the share of the payment: half of what was taken is half of
  what it settled. A refund from wsctl asks the provider to pay back in that currency, in the same share.
- What the provider took, and the rate, stand beside the payment on the page of the transaction, on the statement of the
  customer and in the description of the journal.
- A bank transfer names the amount in that currency. Staff enter what it settled, as for any payment
  that they enter.

The provider pays out in the currency that it took, on another day and maybe at another rate. wsctl does not book that
difference: what arrives in your bank account, and its gain or loss of exchange, is for your own bookkeeping.

### Payments that take some days

A bank debit or a transfer is under way for days. Stripe, PayPal, Mollie and GoCardless tell wsctl when one begins, and
the invoice then shows **Payment under way** for at most 14 days. For a payment that only you know of, staff open the
invoice, choose **Await payment** and the day until which they wait for it. A customer who pays by bank transfer
can announce the transfer: the invoice then shows **Transfer announced**, and wsctl waits as many days as **Wait for announced
transfers** in **Settings → Invoices** says, seven at first. If that is empty, customers cannot announce any. Announcing it once more does not make
the wait longer, and as long as nothing has arrived they can take it back. In the meantime

- the customer gets no reminders, is not charged and pays no late fee,
- what the invoice is for is neither suspended nor deleted, and
- nobody can begin another payment for it. Staff can still enter what has arrived.

When a provider tells of such a payment, the customer gets a mail that says so, and that nothing more is to be done. If the
provider says that it failed, the customer gets a mail as well and everything goes on at once. If it has not arrived on the
last day, everything goes on as well, and the log says so. A service that was suspended before runs again only when the money
is there.

### Transfers that your bank tells of

wsctl reads the statements that your bank lets you download: open **Billing → Payments → Bank payments** and choose **Upload
statement**. It takes the formats CAMT.052, CAMT.053 and CAMT.054 of ISO 20022, MT940 of SWIFT, and tables in CSV, up to 10
MB. Before anything is kept you see which account and which days the file is about, how many payments are new, and how many
were imported before. So the days of two files may overlap. What went out of the account is only counted and never kept, as
your wages and your rent are nobody's business in billing.

Choose one of the first formats if your bank has them, as they say all of themselves. A table has other columns at every bank, so
wsctl guesses from their names and from what is in them what each one means, and shows it with an example:

- A payment needs a date and an amount. The amount can have its sign, a column beside it can say whether money came or went, or
  what came and what went have a column each. Several columns can be parts of the text.
- The number of your account and its currency are asked for unless the file says them.
- Whatever you change shows at once how many payments are found. Look at the period above all: days such as 05/12/2026 can be
  read in two ways.
- wsctl remembers it for the next file with the same columns.

Keep to one format for each account. Two files of different formats tell of the same payment in different words, so that it would
come twice.

**Record as** is the way to pay under which the payments get into the books. With automatic matching, a payment is booked at once
if all three agree: its text names unpaid invoices, whoever paid is their customer, and the amount is what is left to pay of them.
All others wait under **Unmatched**:

1. Tick the payment. The invoices that its text names are ticked beside it already.
2. Tick what else it is for. The search finds unpaid invoices by their number, customer or amount, and with a customer also
   their drafts and their credit. Each invoice gets what it needs as long as there is money left, and you can change how much.
3. If there is too little, choose what becomes of the difference: **Waive** takes it back with a credit note, and **Leave unpaid**
   leaves the invoice open. What no invoice gets becomes credit of the customer.
4. Look at the effects, such as a service that runs again, and choose **Match**. The customer gets the receipt as for any payment.

A draft that gets some of the money is issued by that. With **Remember payer**, wsctl knows from then on that money from this
account is from this customer, whatever the name of the account is. Several payments in one currency can be ticked at once.

Money that is from no customer, such as a refund from the tax office, is out of the way with **Ignore**, and comes back with
**Reopen**. A matched payment leads to its page. If it is taken out of the books there, the money waits here again.

Stripe and GoCardless send you the money of many payments at once, and wsctl asks them every day what they have sent. With
automatic matching, such a payout is recognized when it arrives: the amount is the same, the day is near the one that the
provider told, and the text has what the provider lets the bank write. It is then no payment of a customer, stands under **Matched**
with its number, and is on the page of each of its payments. If two could be meant, it waits for you as any other. If it was
recognized wrongly, tick it and choose **Reopen**. Mollie tells of its payouts only to whoever signs in there, and PayPal sends nothing by itself.

### What is owed at a glance

**Billing → Invoices** has its parts below the title: **All**, **Unpaid**, **Overdue**, **On hold** and **Drafts**, each with how
many are in it. The search and the filters narrow these numbers down as well, such as to the invoices of last month. A search for
an amount, such as `39.08`, finds the invoices over it and those of which just that is open. The last row says what all invoices of
the part come to, for each currency by itself, however many pages there are.

Unpaid invoices say how they are to be paid and what is **Scheduled**: what wsctl does next if nobody pays, and on which day. That
is a reminder, a charge, an overdue notice, a late fee, the suspension or termination of a service, or the cancellation of the
invoice, or the day on which a domain ends that the invoice would renew. It follows from your rules, from the terms of the customer
and from what was done before, so it changes as soon as one of them does. A card that has expired is said to be, as it cannot be
charged. **Overdue** can be narrowed down to what is late for at least 7, 14, 30, 60 or 90 days.

Tick some invoices to do something to all of them. A bar at the lower edge has the likeliest as buttons, and the rest in its menu:

| What                        | With which invoices     | What happens                                                         |
| --------------------------- | ----------------------- | -------------------------------------------------------------------- |
| **Send reminder**           | unpaid, with exceptions | As [below](#reminders-of-your-own)                                   |
| **Send again**              | unpaid or paid          | Each customer gets the mail about the invoice, or the receipt, again |
| **Extend due date**         | unpaid                  | All get the same later day                                           |
| **Await payment**           | unpaid                  | All wait until the same day                                          |
| **Hand over to collection** | unpaid and not on hold  | As [below](#debts-that-somebody-else-collects)                       |
| **Cancel invoices**         | drafts or unpaid        | With one reason for all of them                                      |
| **Merge invoices**          | unpaid, of one customer | As [with others](#copies-parts-and-one-for-several)                  |
| **Open as PDF**             | all that have a number  | One file with all of them                                            |

An action is offered only if it fits all that you chose. What is refused stays ticked, with the reason. All others are done.

### Reminders of your own

**Overdue** lists the invoices below their customers: whoever has been late for longest comes first, with their address, how they
pay and what they owe. The filter **Group by** takes the customers away. Tick a customer to choose everything that is shown of
them, up to the 20 invoices that have been due for longest, and press **Send reminder**.

A customer gets one mail about all of their invoices that you have chosen, whatever the automatic reminders do. With **Payment
link** it leads to one page where all of them are paid at once, and with **Invoices as PDF** they go along as files, which is
ticked at first if other mails have them too. If the customer has named a day on which they pay, enter it as **Agreed payment date**. Until that day has passed

- they get no reminders, are not charged and pay no late fee,
- what the invoices are for is neither suspended nor deleted, and
- they can pay at any time, unlike while a payment is [under way](#payments-that-take-some-days).

If the money is not there by then, everything goes on the next day, and the log says so.

Before you send it, the form shows the **Effects**: how many mails go out, and which services are suspended on another day than
before. wsctl finds them out by doing all of it and taking it back again, so they are what will happen, as long as nothing else
changes meanwhile. An invoice that is paid, on its way or in collection cannot be reminded of, and neither can one that the
customer objects to or whose charge they have postponed.

### Debts that somebody else collects

**Hand over to collection** takes an invoice out of the automatic work: it is not reminded of, not charged and gets no late
fee. Services that it is for are still suspended and deleted. The customer sees that it is in collection and can still pay
it, and staff find all such invoices under **On hold**.

### Late fee

With **Charge a late fee**, it is a percentage of the total of the invoice, or a fixed amount in your default currency
that is converted for others. To a percentage you can add a minimum, which is in your default currency as well. The fee
is added once, so many days after the invoice was due, to invoices that a customer owes in the sense above. A customer
with **No late fees** is spared. The fee comes with a debit note. If the invoice is cancelled, its credit note takes
back the fee as well.

### Invoices that nobody pays

**Cancel unpaid invoices** cancels an invoice so many days after it was due, with a credit note, if nothing was ever paid
for it. It is off at first. It is meant for what nobody took in the end, such as work that staff have invoiced or credit
that somebody wanted to buy. These stay:

- invoices for services, add-ons and domains, as those are paid for or end, and their invoices with them,
- invoices that were paid in part, and
- invoices with a payment under way or in collection.

## Suspension and deletion

A service is suspended when

- its **Next due date** was at least so many days ago as **Suspend unpaid services** says,
- the customer was invoiced for that time and has not paid, nor is a payment under way, and
- neither the customer nor the group is marked as **No suspension when overdue**, nor the service as **Never suspend for
  non-payment**, or with a day until which it is not suspended.

You decide the last on the page of a service that is late, under **Overdue**. With **Do not suspend before the end of** it is
spared up to that day, and its add-ons with it. The customer goes on to get reminders and overdue notices, unless you switch
**Send reminders meanwhile** off: then an invoice brings none as long as everything on it is spared.

What has no time of its own counts from the day by which its invoice is due: a service that is paid for once, what a service
[has used](#paying-by-use), and a change of plan that was made and whose payment [was taken
back](#what-comes-back-with-a-payment). The service is suspended for any of them.

All of this is looked at once more at the moment when the panel is asked, in case the payment came in between. As soon as
everything due for the service is paid, it runs again, if **Resume after payment** is on. A suspension [by staff](#suspension-by-staff)
is not lifted by a payment. An overdue notice says how many days the invoice is late, which notice it is, and on which day the first
service on it is suspended, if one will be. **Suspended services** under **Reports** lists what is suspended now, since when and why.

**Terminate unpaid services** deletes the account at the panel with all its data, so many days after the **Next due
date**, or after that day of the invoice. It only touches services that wsctl suspended for late payment and that are still not paid. It has to be later than
the suspension.

Domains are not suspended. [What becomes of one that is not renewed](#domains-that-expire) depends on its extension.

### Suspension by staff

**Suspend** in the menu of a service, or for [several at once](#several-services-at-once), suspends whatever was paid, with all
add-ons of the service:

- **Reason shown to the customer** is in the mail and on the page of the service. **Internal note on the suspension** is only
  on the page for staff.
- **Resume on** is the day on which the daily work lets the service run again. The customer reads it too. Without a day, the
  service runs again only when staff choose **Resume**.
- **Billing during the suspension** goes on **As usual** at first, invoices and overdue notices included. **Paused** has the
  time of the service and its add-ons stand still: what is unpaid for their next periods is taken off the invoices, and nothing
  is invoiced for them. Once the service runs again, the next due date has moved on by as many days as it was suspended, and
  so have the day of its next invoice and the day on which it is paid in full. A [last day](#a-last-day) stays where it is. As long
  as the first invoice is unpaid, billing cannot be paused.
- Without **Notify the customer by mail** no mail says that the service was suspended.

**Change suspension** opens the same form for a service that is suspended already. The time that has stood still until then is made
good when you choose **As usual** there.

## Prices of domains

**Products → Domain extensions** has what you sell. Each extension has prices to register, transfer and renew a domain,
for one to ten years and in each of your currencies. What has no price is not offered. The prices for several years follow
those of one year: a new domain costs a registration and then renewals. They are grey as long as they do. Write another
price for a number of years, and it stays when you change that of one year. **Longest period** says for how many years there
are prices.

With **New domain extension** you write one or several extensions at once, such as `.berlin .hamburg`. wsctl fills in what it
knows of each: the registrar that has it, what it costs there, and prices by the rule that most of your extensions have. Where
no registrar tells the cost, enter it, and the rule makes the prices from that. If you leave them as they are, the extension
keeps the rule. If you change one, the prices are yours, and those in your other currencies are made from them by the [exchange
rates](#several-currencies).

**Shortest name** and **Longest name** say how many characters a new name may have before the extension, counted as people
write them: `bücher` has six. The search marks names that are shorter or longer, and they cannot be ordered. Transfers bring
names that their registry has already, of any length.

A **label** (popular, new, sale) draws attention to an extension in the store. **Categories**, such as countries, let
customers narrow the list down. You name them in every language in **Extension categories**, say which extensions are in each,
and put them into the order in which the store shows them. An extension can be in several.

### The search for a domain

**Domains** in the store has the prices of all extensions: for a registration, a transfer and a renewal, and for the redemption,
which is a renewal with the fee that is due [once the registry has shut the domain](#domains-that-expire). A search shows the name
with each extension, and below it names that come near to it. All of them are there at once, and each says whether it is available
as soon as its registry has answered. Customers narrow them down by extension, status and length.

For a name in other letters than a to z, such as `töchter`, the search has the code by which registries know it, and below it
the same name in the letters a to z. What somebody adds is summed up beside the search, and goes to the checkout or into the
cart from there.

**Bulk search** looks up as many as 200 names at once, such as those of a company that comes to you. There is one in each line, and
a name without an extension gets the one that is chosen beside the list. What is available is selected for a registration, and what
somebody has already for a transfer, for as many years as are chosen. Together they are one order. The list can be saved as a CSV
file. An address can look up 20 lists in an hour, as each of them asks registrars and registries about every name.

### Domains from other providers

A domain can also stay where it is. Whoever configures a product with **Existing domain** reads which name servers and which
address the domain has now, and which it needs for the product, each with a button that copies it. The name servers are those of
the servers on which the product can be set up, or else those in **Settings → Domains**, and the address is that of the server.
Either is left out if it is known only once the product is set up: where the servers of the group differ in it, and for the
address also where each account gets one of its own. A name below a domain, such as `shop.example.com`, needs only an address.
From one IP address, 60 domains can be looked at in a minute.

Whoever chooses **Transfer** instead, or presses it in the search, sees at once whether the domain can move. wsctl asks the
registry whether it is locked, when it was registered and transferred last, and when it expires. Generic extensions keep a
domain where it is for 60 days after either of the two. As long as something is in the way, the page says what, and the order
cannot go on. Where the registry does not tell, it goes on without the table.

Most registries want a **transfer code**, also called auth code or EPP code, which the present provider gives. The order does
not wait for it. If it is missing once everything else is settled, the customer gets a mail, and their order and the page of the domain
say so. They enter the code there, and the transfer begins at once. If a transfer comes to nothing, that page has the reason
in the words of the registrar, and they begin it again with another code. An account can do so 20 times in a day.

### Names in other scripts

Names such as `bücher.example` or `例え.example` are sold with **Sell names in other scripts** in **Settings → Domains**,
where the registrar of the extension registers them, and by hand where there is none. Elsewhere the search marks them as
**Letters a to z only**. Transfers of such names need only the setting.

Some registries want to know the language of a new name. Customers see the language that its letters suggest, such as German
for `bücher`, and can change it or leave it out. Staff correct it at the domain until it is registered; the registrar is told
it with the registration. What else a registry asks, such as why somebody may have a name of `.us`, is [asked at the
checkout](fields.md#what-registries-ask).

### Costs and margins

The list of extensions shows what a year of each costs you beside what customers pay for it, and the **Margin** that is left once
the taxes in the price are taken off. A margin below nothing is red. **For** shows the prices for several years at once, and
**Currency** those in another currency.

A registrar that tells its prices gives the cost. wsctl asks every such registrar once a day. **Cost changes** at the
list of extensions has a button that asks one at once. For all other extensions, enter the **Cost** at the extension itself. What a
registrar asks in another currency is converted by your [exchange rates](#several-currencies). If one is missing, the page
names the currency: add it with its rate.

**Cost changes** is the list of what registrars have changed, with the old and the new cost, your price and margin, and what
[your rule](#prices-from-a-registrar) would make of the new cost. **Cost changed** in the list of extensions has those of the last
30 days.

An extension that is **Off sale** is not in the store any more: nobody can register or transfer a domain with it. Domains that
customers have are renewed at its prices as before. Choose extensions in the list, and **Take off sale** or **Put on sale**.

### Prices from a registrar

**Not sold here** has everything that a registrar offers and you do not. Choose some extensions there, or in the list of those that
you sell, and then **Set prices**. The page shows at once what your rule makes of each of them:

- The **Markup** is a percentage of the cost, or an amount for each year. The taxes that your prices contain come on top of
  that, so that the margin stays yours.
- A **Price ending**, such as 95, raises prices to the next one that ends so: 12.10 becomes 12.95. A currency without
  cents is raised to whole units.
- **Only raise prices** leaves each price as it is that is higher already.
- **Include the redemption fee** sets what a domain costs in [redemption](#domains-that-expire) in the same way.
- All your currencies get a price, by their [exchange rates](#several-currencies).

Take the tick from an extension that shall stay as it is. The rule is kept with the others. With **When costs change** at **By
hand** nothing more happens until you set prices again. With **Automatic**, the prices follow by the same rule whenever a
registrar changes the cost.

- Extensions that you have not sold come to the end of the store, and are registered at the registrar in whose list you
  chose them.
- The prices of [customer groups](#customer-groups) stay as they are.
- Domains that customers have keep the price that was agreed. To change that too, make a [price
  change](#new-prices-for-what-runs).

### Several extensions at once

Choose extensions in the list, and then **Edit**, to set the same for all of them: their registrar, categories and label,
whether a transfer needs a code and a registration an accepted order, what [extras](#extras-of-domains) cost, and for how many
years they are offered. Below each of these stands what they have now, or **Several values**. Tick what you want to change.
Whatever has no tick stays as it is at each of them.

### Names that cost more

For some names, registries want more than for others, sometimes much more. wsctl calls them premium. Unless you sell
them, they are shown as such, and customers are asked to write to you.

With **Settings → Domains → Sell premium names**, the store shows what your registrar asks for the name at that moment,
with your markup. It can depend on the price: a name that costs you less than the lowest limit that fits has the markup
of that range, and all others have the last one. wsctl asks the registrar again when the order is placed, and refuses it
if the price has changed, so that nobody pays less than you do.

- Such a name is ordered and renewed for one year at a time, also where others can be had for longer.
- wsctl keeps what the registrar asks for a renewal. What the customer pays is made from it each day, with your markup
  and the exchange rates of that day.
- If the registrar raises its price, it refuses the renewal, and staff are told. Enter the new price with **Edit
  domain**.
- The store does not offer to transfer such a name here, as registrars do not say what that costs. Staff can sell the transfer at
  a price that they agree on.
- Registering needs both prices. Where the registrar does not say what a renewal costs, the name cannot be ordered.
- The discount of a [customer group](#customer-groups) applies to these names as well. See to it that your markup is larger.

## What the search shows

Visitors write a name or a few words. `tokyo ramen shop` becomes `tokyoramenshop` with the extensions that you sell, twelve
names at most. **Extensions that come first** are at the top.

Below them, in the same list, are other names that are free: the words with hyphens, without one of them, in the letters a to
z, or with another word before or after them. **Number of suggestions** and **Extensions for suggestions** say how many
there are and how they end. For an extension without a registrar, wsctl asks the registry, twenty names at most for each
search. If the registry does not tell what is free, the extension has no suggestions.

Two choices above the list narrow it down: to one extension, and to names up to some length. A name that was written with
its extension is always in the list.

Before an order is placed, wsctl asks the registrar once more whether its names are free. If the registrar does not
answer, the order is taken all the same.

**WHOIS** beside a name that is taken shows what its registry says: its registrar, when it was registered and when it
expires, its status and its name servers, and beside that the whole answer as it came. Registries show little about the people
who have domains, and so does wsctl. The page says what a transfer costs, with the year that comes with it, and whether the
registry would let the name go today.

Whoever wants a name that somebody has presses **Notify when free** there. The [daily work](operating.md#the-daily-work) asks for
it once a day, and on the first day on which it is free the account gets a mail with the way to the order. It is the only one:
the name is not watched any more then. What an account watches stands above the prices in **Domains**. There can be 50 names, with
extensions that are on sale, and people who have [not confirmed their address](security.md#whose-an-address-is) cannot add one.

The registry is asked at the RDAP server that IANA lists for the extension, unless the extension has [its own
server](integrations.md#domains-without-a-registrar). Staff look up any name in **Sales → Domains → Look up a domain**.

## Extras of domains

A domain can have more than its name: its registrant can be hidden (**ID protection**), and where your registrar offers
it, customers can keep **DNS records** there and have mail forwarded (**E-mail forwarding**). **Products → Domain
extensions** has a price per year for each. 0 gives an extra away, and one without a price is not offered.

- Customers choose extras when they order a domain, or later at the domain. Later, they pay the share of the price, by days,
  until the domain is renewed. An extra is switched on once it is paid.
- ID protection that costs nothing has a switch at the domain instead.
- From then on it is invoiced with each renewal of the domain, at the price that was agreed when it was ordered.
- A customer who cancels an extra has it until the domain is renewed the next time, and one that is free ends at once.
- When forwarding ends, wsctl deletes the forwards at the registrar. Records stay as they are, so that nothing breaks,
  but they cannot be changed any more.

Staff give a domain extras at a price of their own with **Edit domain**. Nothing is invoiced for the time until the next
renewal then.

## Domains paid ahead

A domain is renewed by itself, for the years and at the price that were agreed. Its renewal is due on the day on which
it expires, or some days before with **Due date of domain renewals**: the invoice comes that much earlier too, so that a
late payment still leaves time. Customers can also renew it whenever they like: **Renew** on their page **Renewals** opens a
form with as many years as its extension has a price for, and pays with a payment method that is kept or in another way.
**Renew** on the page of a domain opens the same form, and so does **Renew** in [their list](#the-list-of-products) for
several at once.

- It costs what the price list says **today**, for the group of the customer. What each later renewal costs stays as agreed.
- The [extras](#extras-of-domains) of the domain are renewed with it, and so is the fee if it
  [has expired](#domains-that-expire).
- Nobody can pay for more than ten years from today.
- Some registries only renew for a while before the expiry, such as 180 days for `.uk` and 90 days for `.au`. wsctl
  knows these, and each extension can have another number in **Earliest renewal before expiry**.

A renewal that was invoiced already is withdrawn when the customer orders another one, so that nothing is paid twice. When the
order is withdrawn, the domain is invoiced as usual again. If the domain renews automatically and nothing else is in the order,
its invoice is charged to a [kept payment method](#kept-payment-methods) like that of any renewal.

## Domains that expire

A domain that is not renewed goes through two periods at its registry, which can be as long as nothing. wsctl knows how
long they usually are, and each extension can have other days:

| Period       | What it means                                             | What wsctl charges                                       |
| ------------ | --------------------------------------------------------- | -------------------------------------------------------- |
| Grace period | The domain is renewed like any other                      | The renewal, and the **Fee in the grace period**, if any |
| Redemption   | The registry is about to delete it, and wants more for it | The renewal, and the **Fee in redemption**               |

Without a fee for the redemption, a domain is lost here when its grace period is over, as you would pay for getting it back.

When a period with a fee begins, wsctl takes the unpaid renewal off its invoice, and writes a new one for it with the
fee. Where there is no invoice, because the domain does not renew automatically, the customer can still [renew
it](#domains-paid-ahead). Nobody is charged automatically for a redemption: the customer pays that invoice, or loses the
domain. When the last day is over, the renewal is taken off its invoice, or the invoice is cancelled if nothing else is
on it, the domain is **Expired**, and the customer gets a mail.

**Settings → Domains → Renewal of expired domains** switches all of that off. The store shows until when and for which
fee a domain can still be renewed beside the prices of its extension, as ICANN demands.

## Refunds

A payment can be paid back whole or in part with **Refund**, from the page of the invoice that got it. What no invoice
got is paid back from the page of the transaction. There are three ways:

| Way                              | What happens                                           |
| -------------------------------- | ------------------------------------------------------ |
| As credit                        | The amount becomes credit of the customer              |
| The name of the payment provider | wsctl asks the payment provider to send the money back |
| Done already                     | wsctl only notes it, with your reference or without    |

If you have sent it back at the provider, enter the number that the refund has there. wsctl then knows it when the provider
tells of it.

No more can be paid back than is left of the payment, nor more than the invoice and the credit of the customer hold
together. A refund that you make at Stripe, PayPal, Mollie, Authorize.net or GoCardless itself is booked as well, when they tell wsctl. If the payment was
for several invoices, it comes first from what none of them got, and then from the newest. If the customer has spent the
credit meanwhile, the difference is noted as written off.

Whether the customer gets a mail about it is yours to choose with **Notify the customer by mail**.

What a refund does to the invoice depends on what was paid:

- **Money beyond the invoice** became credit. It is taken from there, and the invoice stays as it is.
- **Money for a paid invoice** takes a credit note over the same amount, which wsctl writes at once with its share of
  the taxes. When nothing is left to pay, the invoice is **Refunded**.
- **Money towards an invoice that is not paid yet** takes none. The invoice is still owed as a whole.

**A refund ends nothing**: the service goes on until you end it.

A payment that was none, such as one that was entered at the wrong invoice or that the bank has called back, is not a refund.
**Take out of the books** on the page of the transaction books it out again, and its invoices are unpaid as they were before.
Credit that came of it is taken back. What staff entered by mistake disappears from the reports of its day. What a payment
provider told counts as gone today.

### What comes back with a payment

With a payment that is taken out of the books, wsctl takes back what the payment brought:

| What was paid for           | What becomes of it                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------ |
| Time of a service or domain | It is due again from the day on which it began. A paid instalment is open again.     |
| A service that is paid once | It goes on, and is suspended if its invoice stays unpaid.                            |
| A change of plan or options | It stays as it was made, and the service is suspended if its invoice stays unpaid.   |
| An extra of a domain        | It is switched off until it is paid.                                                 |
| What a debit note asked for | It is owed again. What the invoice was for stays, as long as the rest of it is paid. |

If the invoice is paid after all, everything goes on as before, and nothing is given or billed twice. Until a change of plan is
paid for, the plan cannot be changed again. If you give the change away with a credit note, the service runs again.

## Disputes and payments taken back

A customer can dispute a payment at their bank or at PayPal. The payment providers tell wsctl, and **Billing → Disputes** lists each
dispute with where it stands: **To be answered**, **Waiting** for the bank or the customer, **Won** or **Lost**. Staff who get
mails about **Disputed payments** hear of each new one.

- A dispute at Stripe is answered on its page with **Answer**. wsctl fills in what the account says, such as the name,
  the address and what the invoices were for, and staff add the rest: when the service was given, that it was used, and
  your terms for cancelling and refunds. **Save** keeps it at Stripe as a draft. With **Send to the bank** it goes to
  the bank, after which it can change no more. Files cannot be attached here; add them at Stripe if you need them.
- **Give up** ends the dispute at Stripe at once: the customer keeps the money.
- A dispute at PayPal is answered at PayPal. Its page leads there.

When a dispute at Stripe is lost, the money has gone back, and wsctl takes the payment out of the books as described above,
with the fee that Stripe kept for the dispute. The invoices are owed again from that day, the time that they were for is unpaid,
and the services follow your rules for unpaid invoices, so they are suspended unless the customer pays again. If part of the
payment went back before, the customer took back only a part, or has spent the credit that came of the payment, wsctl leaves
the payment as it is and says so on the dispute; staff decide on the page of the payment. When PayPal decides for the customer, it pays them back with a refund,
which wsctl books as any other.

A bank debit that fails days after Stripe or GoCardless said it was paid, or that the customer has their bank call back,
arrives as a dispute that is lost at once. Banks give no way to answer those. Neither does Mollie for any chargeback: each
is lost at once, and won if Mollie reverses it.

If a dispute is won after it was lost, the payment is back in the books from that day, and with it what it paid for. An invoice
that was paid otherwise meanwhile leaves the money as credit. The page of the payment shows both, when it was taken out and
when it came back.

Authorize.net tells nothing of chargebacks, nor of bank payments that come
back: when your bank takes a payment back, **Take out of the books** on the page of the payment books it out.

The answer to a dispute begins with a draft from the records: what was sold, the name, the mail address and the address of the
customer, since when, and until when, they had what the invoices are for, and the latest hundred things that they did in their
account, each with its time and the address that it came from. Orders, tickets and sign-ins are among them. Read it before you send it,
as the bank shows it to the customer.

Who sees disputes, who answers them and who gives them up are three permissions of their own: **See disputed payments**,
**Answer disputes with evidence** and **Give up disputes**.

## Statement of account

A statement shows what a customer owed when a period began, every change in it with what they owed after it, and what they
owe at its end. What is negative, they have in credit. Customers find it as **Statement** beside their invoices, for the
last twelve months or for the days that they choose, and keep it as a PDF or as a CSV file. Staff find it on the page of the customer, where **Send by mail** sends it to the customer with the PDF
in their language.

With **Regular sending** customers get the statement by themselves, for each month or for each quarter of a year: the daily
work mails it with the PDF on the first day after that. The page names the day of the next one. A month or quarter in which
nothing changed and nothing is owed is left out, and so is what was over before they chose it.

It is written from the same entries as the invoices, the payments and the credit, so it always agrees with them:

- An invoice counts from the day on which it is issued, without what it sells of credit, which is paid in advance. A
  draft or a pro forma invoice is in no books: a pro forma counts once it is paid and has become an invoice.
- A credit note takes back, and a debit note adds, on the day on which it is issued.
- Money counts on the day on which it moved, once, however many invoices it paid; what no invoice got counts if it
  became credit. Money that you only noted is nobody's, and is not on the statement.
- Credit that pays an invoice, or that an invoice gives back, changes nothing, as it is the customer's.
- A payment that is taken out of the books, as it never arrived, counts again with the opposite sign. So does one that a
  payment provider took back after a [dispute](#disputes-and-payments-taken-back), on the day on which it did. A bank
  debit that is still under way is on the statement only once it has arrived.

Invoices and payments that [came from another system](moving-in.md#invoices-of-the-past) are on it as well, on their days there.
Days are those of your time zone.

### Totals of a customer

**Totals** on the page of a customer count their invoices by standing, with the sums that they were issued for: paid,
unpaid and not due yet, overdue, drafts, cancelled and refunded. Below them are the money received, paid back and kept by
payment providers as fees, and what is left as net income; a payment that was taken out of the books is in none of them.
What a payment provider kept of a payment that a dispute took back, and what it kept for the dispute, stay among the fees.
They also say how many services and domains are active, how many quotes and tickets are open, and for how many months
the customer has been one.

**Invoice due items** in the menu at the top of that page issues at once what the daily work would invoice today, and
asks whether the customer gets the invoices by mail. **Invoice credit** issues an invoice for an amount that becomes
credit once it is paid.

## Correcting an invoice

A draft or a pro forma invoice can be edited. An invoice cannot, as your customer may have it in their books already. Two
documents correct it, with numbers, a reason, lines, taxes and a PDF, and they are as final as the invoice itself:

- A **credit note** takes back lines, or parts of their amounts. With an unpaid invoice, the customer owes less. With a paid
  one, they get it as credit, from which you can pay it back.
- A **debit note** adds lines. If the invoice was paid already, it is unpaid again for the difference, until the day that you
  choose.

The PDF of either names the invoice and the reason, and below its sums it says what the invoice comes to with everything
that corrects it, what was paid of it, and what is left.

Staff issue both from the invoice, and find all of them under **Billing → Credit and corrections → Credit and debit
notes**. That list says who issued each, and what became of it: whether it was deducted from the invoice, became credit, was
paid back, or cancelled the invoice, which another one may have replaced, and whether a debit note is paid. It can be
narrowed down by kind, year, issuer and currency, kept as a view, and exported as a CSV file.

wsctl issues them by itself where something changes an invoice:

| What happens                                                       | The document                              |
| ------------------------------------------------------------------ | ----------------------------------------- |
| Staff cancel an invoice                                            | A credit note over all that is left of it |
| Money for a paid invoice goes back                                 | A credit note over the amount             |
| A service is ended, a domain is not renewed or expires             | A credit note over its unpaid lines       |
| A service ends, and staff give back what is paid for longer        | A credit note over that part, as credit   |
| An order is cancelled or marked as fraud, or a plan is not changed | A credit note over what was unpaid for it |
| An account is closed                                               | A credit note over each unpaid invoice    |
| A late fee                                                         | A debit note                              |

Customers get these by mail, with the PDF. For those that staff write, staff choose.

Customers find them as **Refunds and corrections** beside their invoices, together with money that went back without a
document, such as what was paid too much. Each says what it is about, why, and where the money went: it was taken off the
invoice, became credit, or went back to the card or account that had paid. Above them is what the documents and refunds of
this year come to. The list can be narrowed down by kind and year, searched by number, and kept as a CSV file. The page of a
credit note or debit note has its lines and shows the invoice before and after it.

All of this is in the menu on the page of the invoice, under **Correct**.

**Cancel invoice**, and a credit note over lines for a service or a domain, ask what becomes of the time that the lines
were for: **Invoice again**, because otherwise nobody would ever pay for it, or **Free of charge**. What was paid
towards a cancelled invoice becomes credit.

If more than a line is wrong, such as the address or the tax, **Replace with corrected invoice** does it in one step.
You change what has to be different, and wsctl issues a new invoice with the next number and the address and the taxes
of today, takes the old one back with a credit note, and pays the new one with what was paid for the old one. Services,
orders and quotes belong to the new one from then on.

Only the day until which an invoice can be paid is yours to change without a document: **Extend due date** sets a later
one. The invoice keeps the day that it says, and reminders, late fees and suspension go by the later one.

### When a customer objects

With **Requests for corrections by customers** in **Settings → Invoices**, customers have **Request a correction** in the menu
of an invoice. You choose the department that looks into it, and for how many days the invoice is left alone meanwhile. The
customer says whether the amount, the contents or the billing details are wrong, which line it is about, and what it should
come to, and can add files.

- That opens a [ticket](support.md) which begins with these details. The invoice leads to the ticket, and the ticket to the
  invoice.
- Until the days are over, an unpaid invoice is **Under review**: the customer gets no reminders, is not charged and pays no
  late fee, and what it is for is not suspended. They can pay it all the same. If money for it is on its way, or it is left
  alone for longer already, that stays as it is.
- Each invoice can be objected to once, so that nobody puts off a payment again and again. Everything else is said in the
  ticket.
- Nothing is corrected by itself. Staff do it as above, or answer why the invoice is right, and take it [off
  hold](#payments-that-take-some-days) if it need not wait any longer.

Without the setting, customers write a ticket as about anything else.

### Copies, parts and one for several

- **Duplicate** writes a draft with the same lines. It sells nothing twice: a line for a service is only a text and an amount
  there.
- **Split** moves chosen lines of a draft to a draft of their own.
- **Delete draft** takes a draft away as if it had never been written. It needs the permission to **Delete** in billing.
  Only a draft can be deleted: an invoice that was issued is cancelled or taken back with a credit note, and a payment
  is [taken out of the books](#refunds).
- **Merge with others** makes one invoice of several that a customer has not paid. The others are cancelled with credit
  notes. What was paid for them pays the new one, which is due when the first of them was, but not before today. wsctl
  charges a stored card for it by itself only if it would have done so for all of them.

## E-invoices

Some buyers need an invoice that their program can read, and many public buyers in Germany take no other. wsctl writes
every invoice, credit note and debit note as EN 16931 describes it, the European standard of e-invoices. An account
receives its documents in one of four ways:

| Way               | What comes with the PDF                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| PDF only          | Nothing                                                                                                                        |
| PDF with Factur-X | The PDF itself carries the e-invoice in CII, as Factur-X and ZUGFeRD want it, in their profile EN 16931                        |
| XRechnung         | The e-invoice as XRechnung in UBL, with the mail                                                                               |
| Peppol            | The e-invoice as Peppol BIS Billing 3.0, delivered [through your access point](#delivery-through-peppol). The mail has the PDF |

Accounts receive what **Invoice format** in **Settings → E-invoices** says, unless they chose for themselves: in
**Profile** under **Billing details**, or staff for them in the **Customer details**. Peppol is there to choose once your
company has a **Peppol ID**.

What an account gives there goes into each of its documents:

- The **Leitweg-ID** is how a public buyer in Germany is reached, and only they give it out. Only customers in Germany are
  asked for it. wsctl checks its check
  digits, and XRechnung and Peppol documents name it as the reference of the buyer.
- The **Buyer reference** is what any other buyer wants a document to name, such as an order number. Peppol and
  XRechnung need one of the two.
- **Receives through Peppol** is the Peppol ID of the buyer, a scheme and a number, as their access point registered it.

An e-invoice is described once when its document is issued, from the same lines, taxes and totals as the PDF, and kept
with it, so that both say the same to the cent and the file never changes. Staff download it at the invoice, as
**XML (UBL)** and as **XML (CII)**, for the invoice and each of its credit and debit notes. Customers download it there
too, unless their account receives PDF only.

[Custom fields that are printed](#custom-fields-on-invoices) are in the e-invoice too: those of the customer below the
notes, as the standard has no place of its own for them, and those of a service as attributes of what its line bills.

What it says of you is in **Settings → Company**: the number in the trade register, a contact with telephone, and the bank
account to transfer to, with its holder if that is not your company. **Settings → E-invoices** has what e-invoices call
the lines that your tax rules do not tax, with the reason. The list **Formats** there says for each format whether
anything is missing, with a link to where it is set, and how many customers receive it. How to
pay follows the [way to pay](#how-customers-see-the-ways-to-pay) of the invoice: through the provider, or by a transfer
to your bank account. A credit note names no way, as its money goes to the account of the customer or back the way it
came.

A document that would break a rule of its format is not issued, and nothing of it is written. Whoever issues it is told
which rule, in their language. For an account that receives PDF only, nothing is refused: a document whose e-invoice
would break a rule of EN 16931 is issued without one, and its invoice page has no XML for it. What wsctl issues by
itself, such as a renewal, is left out of the daily work and tried again the next day, and **Operations → Status →
Health** says that some of the work could not be done. wsctl cannot write an e-invoice in a currency with more than
two decimals, with a second tax, or with lines that are not subject to VAT beside other lines. For those, choose PDF
only for the account.

### Delivery through Peppol

Peppol is a network of access points that pass e-invoices to each other. wsctl hands each document of an account that
receives through Peppol to your access point when it is issued, and asks until it has arrived. Set it up with
**Settings → All connections → New connection**. It sends from your **Peppol ID**, which it has to have registered for you.

Staff see each delivery at its invoice, with its state and when it changed: **Waiting**, **On its way**, **Delivered**
or **Failed**, with what the access point said. A delivery that failed is in **Operations → Status → Health**, and
the staff get a mail, as for one that waits because no access point is in use. Check the Peppol ID of the account, then
press **Try again**: the same document is sent again, and never twice once it is on its way.

Whoever chose **E-invoices through Peppol** in their profile gets a mail when a document arrives or
fails. A [notification](notifications.md) tells a program or a channel of each step, as the event **Delivery of an
e-invoice through Peppol changed**.

## Changes of a product

A new product is a **draft**. Only staff see it, and what you save holds at once. **Put on sale** publishes it.

From then on, what you change in the product waits. Each part of its page says what is **Unpublished**, who changed it and
when, and **Undo** forgets it. **Publish** shows each of these changes with what holds now and what will, and you choose
which of them go to the store. The others go on waiting. Everything that was published is a **version**: the page of the
product lists them with who published them, and with the price if that was another.

With a time in **Publish at**, the changes go to the store then, by themselves and in your name. Until that time each of
them says for when it is **Planned**, and **Cancel schedule** has it wait for somebody again. Whoever changes it once more
takes its time away, as you have not seen what it says now.

| State            | What it means                                                                          |
| ---------------- | -------------------------------------------------------------------------------------- |
| **Draft**        | was never published; nobody can order it                                               |
| **On sale**      | is in the store                                                                        |
| **Hidden**       | is not in the store, but whoever knows its address can order it, and so can your staff |
| **Discontinued** | cannot be ordered by anybody; the services that exist go on and are renewed            |

To end the sale, choose **Discontinue** in the menu of its page. **Discontinued from** is the first day on which nobody can
order it, today or later. Until that day its page says so, and **Keep on sale** takes it back. With a **Replacement**, the
address of the product in the store leads to that one from then on, so that links and search results go on working. **Put
on sale** brings a discontinued product back.

- **Three things hold at once**, as nobody could wait for them: whether the product is for sale, how many of it are left,
  which **Change stock** on the page **Setup** changes, and what it [costs by use](#paying-by-use).
- **Prices** has a row for each billing cycle and a field for each currency. A cycle without a price is not offered. The
  **Factor** fills in a longer cycle for all currencies at once: with 10 beside **Yearly**, a year costs ten times as much
  as a month. What is kept are the prices, so you can round one of them afterwards.
- **A new price is for new orders.** Who has the product keeps the price that was agreed, until you [change
  that as well](#new-prices-for-what-runs).
- A change that needs what is gone by now, such as a group that was deleted, is not published, and goes on waiting. If it
  had a time, it is [failed work](operating.md#work-in-the-background) as well.

The page of the product lists all its **Unpublished changes**. It also tells at which prices it is had, and its **Monthly revenue**: what its services with recurring
payment pay, with their discounts, for a month and in the default currency. Who may not see the reports does not see that.

Programs can do both: `PUT /products/{id}` changes a product at once, `PUT /products/{id}/draft` has a change wait, and
`POST /products/{id}/publications` [publishes](api.md) what waits, at once or `at` a time.

### Texts of a product in each language

The page **Content** of a product shows one language at a time. In every language but the original, the original stands with
each text. The original is your **Default language**, or another one if the product has no name in that. **Translation**
says how far a language is, with what is still **Unpublished**:

| Translation    | What it means                                                    |
| -------------- | ---------------------------------------------------------------- |
| **Up to date** | has every text that the original has                             |
| **Incomplete** | lacks a text that the original has                               |
| **Outdated**   | the original of one of its texts was changed after that text was |
| **Missing**    | has no text; customers read the original                         |

**Preview** shows the product as the store will in that language, with what you are typing and with the prices that wait to be
published. It is there in each of your currencies.

`GET /products/{id}/translations` tells the same of all languages, and `GET /products/{id}/preview` what the store will show.

### What customers pay

**What customers pay** on the page **Prices** is the price of the product as it will be once everything is published, with
the taxes and discounts of some typical customers, for each billing cycle and currency:

- a private customer in your country, and one far away,
- a private customer in another member state, if you are in the European Union,
- a company in another country whose tax number was [confirmed](#reverse-charge),
- a private customer in your country, for each customer group that has a discount.

The taxes are those of your [tax rules](#taxes). If a private customer in another country pays none there, there is no rule for
that country. The table does not know of promotions, nor of prices that you agreed with one customer. Programs read it at
`GET /products/{id}/charges`.

### Testing the setup of a product

If a panel sets the product up, **Test setup** on its page **Setup** has the panel do that once, as for the next order: on the
server that would get it, or the one that you choose, and with what is still **Unpublished**. There is no customer, no
service and no invoice.

1. Enter a domain that you do not use, or a host name for a virtual machine. It need not lead anywhere.
2. wsctl creates the account, asks what it uses, and has the panel make a link to sign in, as far as the panel can do each of
   that. The page of the test shows how long each step took.
3. After an hour wsctl deletes the account, or at once with **Delete account now**. Until then you can look at it in the panel.
   If the server does not answer then, wsctl [tries again](integrations.md#when-another-system-does-not-answer) like with any other work.

If the panel refuses something, the test says at which step, with the answer of the panel in its own words. If it did not
create the account, the settings are on the same page: change them, and **Save and test again** does both. What you save
there waits to be published, like any other change of the product.

- A test ends the one before it, so that the same domain can be used again. The last 20 tests of a product are kept.
- A panel that asks money for an account asks it for this one too, such as a cloud that bills by the hour.
- The [comparison with a server](integrations.md#accounts-that-wsctl-did-not-make) leaves these accounts out.
- Neither the product nor the server can be deleted while the account is there.

## Changing a plan

On the page **Plan** of a service, customers can switch to other products, to another cycle, and to other options. Which
products these are stands under **Extras and changes** of the product that they have, in **Possible changes**, with what
each costs more or less, and how often services were changed to it this year. **Changed by** says for each whether
customers can do that by themselves, or only staff for them. It shows what is due for that now, and what each period costs from then on. Whoever chooses a
[kept payment method](#kept-payment-methods) there pays with the same button. The service has to be active, with no unpaid renewal and no cancellation. Only products that are set up in the same way can
be listed there, by the same panel or all by hand, as an account cannot move from one panel to another by itself. For
the same reason, a product keeps its panel once it has services at servers.

- **In the same cycle**, the rest of the paid time is worked out by days, at the new price and at the old. The customer pays
  the difference now and the new price from the next renewal on.
- **To another cycle**, a new period begins today. The customer pays for it, less what is left of the old one.

A change is an order, and stands among [the orders of the customer](#the-orders-of-a-customer) and those that staff see. It is
made as soon as it is paid, or at once if nothing is due, and nobody has to accept it. If a renewal is invoiced before that,
the order is cancelled, as its price no longer fits.

If the new plan is cheaper, it depends on **Credit for downgrades**. With it, the customer gets the difference as credit, but
never more than was really paid for the time that is left. Without it, which is how it is at first, the plan changes and
nothing is paid back. A change of cycle that would leave something over is refused then.

The quantity of a service can be changed too, if its product has several in one service. It is priced like any other change.

Staff can make the same changes for a customer, with **Change plan or options** at the service. The plans stand below each
other with what the store compares them by, and the page shows how the difference is worked out: so many days of the price
now, less so many days of the price so far. **Takes effect** says when the service gets it:

- **Once paid**: the customer gets the invoice, and the change is made when that is paid, as if they had asked for it
  themselves.
- **With the renewal**: nothing is due now. The next renewal is billed with the new plan, and the service gets it on the
  first day of that period. This also works for a change that would leave something over that is paid already. If
  the due date moves until then, the change moves with it.
- **At once, without charge**: the service has it now, and the customer pays the new price from the next renewal on.

A change that costs something once it is paid can also be offered first: **Save as quote** writes [a quote](#quotes) for it and
opens that. See [what holds for it](#a-quote-for-a-change-of-a-service).

A change that comes with the renewal stands at the head of the service, and customers see it on theirs. **Keep current
plan** takes it back until the renewal is billed. After that, cancel the invoice first. Of the changes of a service only
one waits: another one takes its place, and it is dropped when the service ends.

To change a service without any of this, such as to a product that is not in the list or for a price of its own, edit it.
The customer gets a mail when a change was made, but not when staff edit the service.

## Quantities

A product says in **Quantity** what it means to order several:

- **One**: nobody can. That is how a product begins.
- **Several, as separate services**: each has its own account, its own user name and its own end. They are on one
  invoice, with a line for each. One order can have up to 50.
- **Several in one service**: there is one service with a quantity, such as seats or gigabytes. Its price, its options and
  its setup fee are multiplied by the quantity, and the panel is [told the number](integrations.md#quantities).

Each unit is taken off the **Stock**. What is ordered and never delivered is put back.

### Products that are sold out

A product of which nothing is left stays in the store, with its prices and what it has. Its page says how many wait for it
and from when on there will be more, if you enter that day under **Change stock** on the page **Setup**.

Whoever wants it leaves an address there, and chooses how many they want, up to 10, and with which options. Customers who
are signed in need no address, as the mail goes to the people of the account. An address of somebody without an account
counts [once it is confirmed](mail.md#what-is-sent-and-to-whom) with the link that is sent there.

Once there is some of the product again, because you have changed the stock or an order was cancelled, it is kept for those
who have waited longest, for 24 hours each. They get a mail with a link, with which they order it like any other product:
with other options, for another term, or fewer of it. What is kept is off the stock, so that nobody else can order it. What
somebody has not ordered by then goes to the next. Whoever wants more than there is waits on, and those behind them get what
is there.

The page **Setup** says how many wait and for how many something is kept. If you count your stock again, count what is kept as
gone.

## Paying by use

A product can also cost something for how much of its server a service uses. That comes on top of the price of the product,
which can be 0. Two things are measured, in gigabytes of 1024 megabytes:

| What           | What a month comes to                                      | What it costs                                                                                            |
| -------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| **Disk space** | the average of all days for which the panel gave an answer | the price is for a whole month. A service that has run on 10 of 31 days pays 10/31 of it                 |
| **Traffic**    | all that went through                                      | each gigabyte costs the same whenever it went through. The first month includes as much as any other one |

You set the prices under **Prices** of the product, in **Billing by usage**. This makes a terabyte of traffic a part of the
product, and has each gigabyte beyond it cost 0.05 €, or 0.03 € beyond five terabytes:

1. Tick **Traffic**, and enter 1000 in **Included per month**.
2. Enter 0.05 as the price above 0.
3. With **Add step**, have 0.03 hold above 5000.

A program does the same [through the API](api.md):

```bash
curl --request PUT "$WSCTL/api/staff/products/$PRODUCT/usage-prices" --header "Authorization: Bearer $KEY" --json '{
  "disk": null,
  "traffic": {
    "included": 1000000,
    "scheme": "graduated",
    "steps": [
      { "from": 0, "prices": { "EUR": 50000 } },
      { "from": 5000000, "prices": { "EUR": 30000 } }
    ]
  }
}'
```

- In the API, **quantities** are in thousandths of a gigabyte, and **prices** in ten-thousandths of the smallest unit of the
  currency. A gigabyte can cost a part of a cent.
- A **step** begins beyond its number of all that is used in the month, with what is included. With **Each step at its own
  price** (`graduated`), the units of each step cost what that step says. With **Everything at the price of the step
  reached** (`reached`), all of them cost what the last step says that was reached.
- Every step needs a price in your default currency. What has none in another currency follows the exchange rate.
- Who has [several in one service](#quantities) has what is included as many times. The steps stay where they are.
- What a plan costs by use is shown on its page in the store and with a change of plan, at the price of that customer.

**It is invoiced after the month.** With the daily work of the first, wsctl adds up the month and puts the sum on an
invoice, together with whatever else is due on that day, and that whatever the billing cycle of the service. The invoice
says how the sum comes about, so that everybody can check it with a pocket calculator:

```text
Traffic: Web hosting – example.com (1–31 Mar 2026)
· Used: 1,250 GB, included: 1,000 GB
· 250 GB × €0.05 = €12.50
```

- Each step is rounded to the smallest unit of the currency, and the rounded amounts are added up.
- The discount of a [customer group](#customer-groups) is in the price of a gigabyte already. [Promotions](#promotions) and
  commissions of affiliates are for what the product costs, not for its use.
- What came to nothing is not on the invoice. An invoice for use alone is due after 14 days, and one that is not paid
  [suspends](#suspension-and-deletion) the service from its due day on.
- **Prices are agreed for a month.** New ones hold from the next month on, for everybody who has the product, and so does a
  price for something that cost nothing until now. New orders and changes of plan have them at once. Tell your customers
  in time.
- **If the plan or the quantity changes**, both parts of the month are added up on their own. Of traffic, each includes the
  share of its days, and its steps begin so much earlier.
- **When a service ends**, its panel is asked a last time before the account is deleted, and the last day counts. If the
  panel cannot be reached, the account stays until it can. What was used is invoiced with the next daily work.
- **Nothing is billed twice.** A month that is added up is closed: an answer that comes later counts for the next one. If the
  invoice is cancelled and its time is to be billed again, the use of that month is on the next invoice, as it was. If you
  let it go, it is gone.
- A service whose use is unpaid cannot [go to another customer](#another-customer-takes-over). When you [close an
  account](#closing-an-account), what is not invoiced yet is let go.

**The page of the service** tells staff what was used in this month, what that costs until now, and what the last twelve
months came to, each with its invoice.

- **Ask the panel now** does what the daily work does every four hours.
- **Enter a reading** is for what a panel does not tell. Of disk space it is what is there now, and of traffic what a counter
  shows: the first number says only where it begins, and each later one what went through since then.
- If the panel gives no answer, the page says since when, and why.

**Customers see the same** under **Usage** of the service, and what this month costs until now on its first page.

**They get a mail** when they have used 80 percent of what a month includes, and when they have used all of it. With
**Set limit**, customers say for themselves what the use of a service may cost in a month. Staff can do that too, and so can
a program of yours:

```bash
curl --request PUT "$WSCTL/api/staff/services/$SERVICE/usage-limit" --header "Authorization: Bearer $KEY" --json '{
  "amount": 2000,
  "stops": true
}'
```

As soon as the use of a month costs that much, without taxes, the customer gets a mail. If the limit `stops`, the service is
suspended instead until the month is over, or until somebody raises the limit or lifts it with `null`. wsctl learns of what
is used only [every four hours](integrations.md#what-services-use), so it can cost some more than the limit says, and all of it
is invoiced.

## Options

What customers choose about a product stands in **Products → Options and add-ons**. **New options** makes a group of them, and
the group says which products have them. The store asks for its options in the order in which they stand here. There are
three kinds:

- **A choice** has several values, and each has its name, its value at the panel and its prices. One that is not
  **Selectable** any more is no longer offered, and the services that have it keep it. **Services** says how many those are.
  A value that a service has cannot be deleted, not even when the service has ended. The first one that is selectable is
  the default.
- **A switch** is on or off, and costs something only when it is on.
- **A quantity** is a number, priced per unit. **At least** and **At most** limit it, and **Step** says in which steps it
  goes: from 20 to 500 in steps of 10, for example. The **Unit**, such as GB, stands beside the number in the store, on
  the pages and on invoices. With **Services can only get more of it**, a later [change](#changing-a-plan) can raise the number
  and not lower it, as befits a disk that a server cannot make smaller.

What an option costs is added to the price of the product, for each cycle and each currency. A price that is left empty adds
nothing. The list shows beside each group how much its options add to a price, from the least to the most.

A change of the options and their prices holds for new orders and for later changes of a service. The services that are there
keep what they have, at the price that they have.

## Add-ons

An add-on is a product that is sold with others instead of standing in the store by itself. So it has all that a product
has: prices, a panel, a moment when it is set up, a welcome mail, options, quantity and stock. For the customer it is a
service below a service.

**Extras and changes** has the add-ons of a product, and how many of its services have each. At an add-on it has the
products that it goes with. The store offers it while such a product is ordered, unless **Shown when ordering** is off:
then customers find it only at a service that they have. Staff can add it to any order.

- What is set up for an add-on is an account of its own, or [a change of the
  account](integrations.md#add-ons-that-change-an-account) of the service, or nothing that wsctl does.
- It is billed in the cycle of its service and on the same day, on the same invoice. One that is ordered later costs its
  share until the next renewal, and its setup fee. If there is no price for the cycle of the service, it is not offered.
- It is suspended with its service and runs again with it, and it ends when its service ends.
- An add-on that is not paid is suspended alone. With **Suspends its service when overdue**, the service is suspended as
  well.
- Anything can be an add-on, even if it is none of your products: **New add-on** on the page of the service notes its
  name and its price, and invoices it at once if you want.
- If the service goes to another cycle, the add-on stays in its own until it is changed to that of the service.

**Products → Options and add-ons** lists them with the products that they are sold with, their prices, and how many services
have one. It can be narrowed to the add-ons of one product.

## The end of a service

With **Cancellation by customers**, customers end a service by themselves, at once or at the end of the time that is
paid, with **Cancel service** in the menu of its page. Nothing more is invoiced for the service and its add-ons, and a
credit note takes back what is unpaid for them. Nothing is paid back for the rest of the time. Before anything happens,
the form says on which day the data are deleted, and whether an unpaid invoice is withdrawn or only becomes less.

Staff end one with **End service** in the menu of its page, whatever that setting says. They choose

- **the day**: the last one that is paid for, today, or any other. If it is later than that, the service is invoiced until
  then, and no longer. To end a service today, staff need the right to work at the panels too, as its data are deleted at
  once.
- **the reason**, which only staff see, and what the customer reads about it.
- **what becomes of the time that is paid for after that day**, if there is any. With **Unused time back as credit**, a credit
  note gives it back by days, with its taxes, when the service ends. After a change to a cheaper plan it is what that time
  costs now, as [the change](#changing-a-plan) has settled the rest.
- **the mail**. Without it, the customer hears neither that the service will end nor that it has.

Below, the form says which invoice is withdrawn or reduced, how much is deleted, and what becomes credit.

The mail says when the service ends. If the domain of the service is with you too and renews itself, the form offers to
stop that as well. Until the end comes, staff can move it with **Change the end**, or take it back with **Keep service**
on the page of the service. Customers have **Withdraw cancellation** there, and switching **Auto-renewal** on again on
[their page of renewals](#all-renewals-of-a-customer) does the same. Both take back only what the customer wanted. An end
that staff have decided for another reason, they cannot take back.

When the time comes, the account is deleted at the panel with everything in it.

### All changes and cancellations

**Sales → Changes and cancellations** has the [changes of plan](#changing-a-plan) and the cancellations of all customers in
one place. What is still to come is there first, by the day on which it happens. Beside it is what one of them means:

- for a cancellation the reason, in the words of the customer, and all that ends with the service: its account with the space
  it takes up, its add-ons, and its domain if that is not renewed any more,
- for a change the plan, the cycle, the options and the price, before and after,
- how the customer stands: since when they are one, what they have paid, what is unpaid, and any open dispute.

Both can be taken back there until they happen. A cancellation can also be moved to another day.

The other views have the cancellations and the changes of the last 30 days, and all that is done. Each says who has asked for
it, and by how much the income of a month changes. A cancellation that was taken back stays in the list with the day on which
that was, and brings nothing about. No report counts it.

The record of a service or domain that has ended stays, so that everybody can look up what it was. Staff can delete it
with **Delete record**, unless an invoice that is open or paid names it. The add-ons of a service go with it.

## Another customer takes over

### A domain that a customer hands over

Customers hand a domain over by themselves under **Transfer** on its page: they enter an e-mail address below **Hand over**.
Whoever reads the mails there gets one, with the domain, who hands it over, and until when it can be accepted: 14 days. The
customer sees that the offer is open, can withdraw it, and offers the domain to somebody else by offering it anew.

Whoever signs in with that address finds the domain above their own ones in **Domains**. It says who offers it, until when it
is registered, what the next renewal costs them, taxes included, from which day on they pay for it, and whether it is renewed by
itself. With **Take over** it goes at once into the account that they have open, for which they need the permission to order.
If the price has changed since the page was opened, nothing happens, and they read the new one first. With **Decline** it
stays, and its customer gets a mail.

- It is the same as when staff move it: the renewals that are unpaid go along, the price is the one that was agreed with the
  discount of the group of whoever pays now, and records, forwards and extras stay as they are.
- The registrar learns nothing. Whoever takes it over sees the contacts of the domain and changes them under **Contacts**.
- Whoever has no account yet makes one with that address. The customer is not told whether there is one, and once the domain is
  taken over they get a mail that does not name the account to which it went.
- Both accounts must have the same currency, and nothing about the domain but renewals may be unpaid.
- It takes the permission to give domains away, a [confirmed address](security.md#whose-an-address-is), and that somebody
  [shows once more who they are](security.md#before-what-weighs-much). Staff who
  [act for a customer](security.md#staff-in-the-account-of-a-customer) neither offer nor take over a domain there.
- The offer ends sooner if whoever made it leaves the account or may give no domains away any more, and once they
  [choose a new password or sign out everywhere else](security.md#how-long-and-where).
- Within a day an address gets ten such mails at most, and an account can send 20 an hour.

### What staff move

Staff can give services and domains to another customer with **Move to another customer** on the page of any of them, for
example when a company is sold. The form lists what has the same domain, and the tickets about it. All that is ticked goes
at once, or nothing of it if one cannot go. A service takes its add-ons and options along, and everything takes the time
that is paid for.

- Invoices stay with the customer whom they were written for. Renewals that are unpaid are taken off them, and the new
  customer gets an invoice for that time at once. So if the old customer owes you for a time that has passed, have it paid
  first.
- What is renewed costs the new customer what was agreed with the old one, with the discount of the new customer's group.
- Both customers must have the same currency, so that customers with another one cannot be chosen. The first invoice must
  be paid.
- A ticket that is ticked goes along with all that was written in it, and shows the address of who has written it. Whoever
  had it cannot open it any more. Who may not change tickets is not offered any. All others stay with the old customer, as
  orders do, and do not name the service any more. [Paid work](support.md#billing-from-a-ticket) that was proposed in it is
  deleted, and the form says how much that is.
- With **New password for the control panel**, whoever knew the old one gets in no more. Only panels that can change a
  password have it. The new customer sees the new one on the page of the service. A suspended service
  keeps the one it has until somebody changes it.
- With **Notify both customers by email**, both get [a mail](mail.md) that does not name the other one, and the new customer
  gets the invoice. A credit note for what was taken off an invoice is mailed in any case.
- The registrar learns nothing. The holder of a domain stays the same until somebody changes it.
- A service at [Enhance, Pterodactyl or Virtualizor](integrations.md#whose-user-it-is) cannot go to another customer.

## Discounts

- **Customer groups** give a percentage off everything that their customers order and renew: products with their options,
  setup fees, add-ons and domains. It is taken off when something is invoiced. Whoever joins a group pays less from the next
  invoice on, and whoever leaves it pays the full price again.
- [Promotions](#promotions) are codes for an order. They lower prices by a percentage or an amount, replace them by a lower one, or
  waive the setup fee.

Staff see and change the price that was agreed, before the discount of the group. The customer sees what is left of it.

## Promotions

**Products → Promotions** lists every code with what it takes off, for what and how long, how often it was used, what
the orders with it have brought in and what was taken off. Only staff who may see reports see the last two. Both are in
the default currency and without the taxes that are added to prices. An order counts as income once it is paid.

A code is running, planned, or ended: its days are over, it was used as often as allowed, or staff have stopped it. A
code that is used up is as unknown to customers as one that never was. All others who cannot use a code read why.

### Adding a promotion

**New promotion** has the terms on one side, and on the other what they would do to one product or domain: what the
first payment costs, what the renewals cost, and what the promotion can take off at most if its number of orders is
limited. Pick another product, cycle or currency there to try it. The trial does not look at days and customers.

- **Amounts** are written for each currency. Where there is none, the code is of no use to customers who pay in that
  currency.
- With **Also for renewals**, the lower price stays for as many renewals as you say, or for all. After that, the regular
  price of that day is agreed.
- It applies to products or to domains. Among products, add-ons get cheaper only if they are named. For domains, it can
  be limited to some extensions, to registrations or transfers, and to some numbers of years. It lowers what the order
  costs. Renewals of domains cost what they always do, and so do names for which the registry asks more.
- It can be limited to some days, to a number of orders, to one for each customer, to first orders, to customers with an
  active service, and to groups of customers. All accounts that one person owns count as one customer.

**Several codes** makes up to 1000 at once, each for one order, such as for a mailing or for a partner. All begin with
what you write, and nobody can guess the rest. Copy them when they are made. The list finds them by how they begin.

### Changing and ending a promotion

The page of a promotion shows when it was used, for what, and the latest orders. Another discount holds for further
orders. Renewals keep the price that was agreed, for as many of them as the promotion says by then. The duplicate of a
promotion begins with the same terms and needs another code.

**End** stops a code at once, and **Resume** lets it go on. What was ordered with it is renewed as was agreed. Only a
promotion that nobody has used can be deleted.

## Who pays

An invoice is written to the customer: name, company, address and tax number stand in the account. If somebody else
pays, such as the parent company or the client of an agency, add them in **Contacts** with their address. Customers turn
**Name on invoices** on there, or choose the name below the table of their contacts. Staff choose **Use name on invoices**
in the menu of the contact. From then on new invoices have the name and the address of that contact, and the taxes of
their place. Those that were issued stay as they are. The mails still
go to the account, and to the contact if they get copies of those about invoices. If the contact is deleted, leaves the account
by themselves or becomes its owner, invoices are written to the account again, and its log says so.

## Closing an account

**Close account** in the menu of a customer is for whoever leaves. The page lists what is still open: services and domains
with the day on which each ends, orders, invoices and disputes, with a way to each, and what the customer wrote when they
cancelled something. Beside it you choose the **Closing day**, the reason, and whether the customer gets a mail.

The account can close once the last service and the last domain in it are over, so the first day that you can choose is
the last one for which something is paid. If you want it sooner, end that first. If nothing runs, it closes at once when
you choose today. Otherwise

- each service that would go on ends when the time that is paid for ends, on its server too, and no domain is renewed any
  more. Whoever does that needs the permission to change services as well,
- the customer is told the day, so that they can save what they need,
- the page of the customer says when it closes, and **Keep open** takes that back. What was to end by then still ends,
  unless you take that back at the service or the domain,
- the [daily work](operating.md#the-daily-work) closes it on the day. If something still runs, such as a service that the
  server did not delete yet or one that was ordered since, it waits until that is over.

When it closes, all who are in it are signed out and cannot get in any more, and its unpaid invoices and pending orders
are cancelled. Credit, invoices, tickets and mails stay. The page of the customer then says when it closed and what comes
next, and **Reopen account** lets them in again, but what has ended stays ended.

**Erase data on** has the customer [erased](security.md#erasing-a-customer) on a later day by itself, 30 days after the
closing day unless you say otherwise. It is there for whoever may delete customers. Leave it empty to do that by hand, or
never. Once the account has closed, **Day of erasing** in the menu changes it.

Owners close their account themselves in **Profile**, once nothing is left in it: no service or domain that runs, no order
or invoice that waits, no credit, no payout on its way and no open dispute about a payment. Until then the page lists what
is still there, with the day on which it ends if that is set, and leads to each. They confirm that it is them, and get a
mail that it is closed. Nothing of theirs is cancelled for them by that, and only staff reopen the account.

To forget a customer for good, [erase](security.md#erasing-a-customer) them once the account has closed.

## Two accounts of one customer

Some people sign up twice. **Duplicates** in **Customers → Customers** lists accounts two by two that have the same e-mail
address, phone number or postal address, and says what else is the same. Spaces, capitals and accents make no difference.
What more than ten accounts have in common, such as the number of an agency, says nothing and is left out. If two of them
are not the same customer, press **Ignore**. They stand below the others from then on, with who has decided it, and
**Restore** lists them again.

**Merge** there, or **Merge with another account** on the page of a customer, makes one account of two. You choose the
other one, and see both beside each other: how much each has, and how much it is together. Where they say different things,
you choose whose words count: which of the two remains, then its name, address, e-mail address, language, group and so on, and
what is filled in for [custom fields](fields.md). The page also says what comes of it before you do it, and why two accounts
cannot be one as soon as both are chosen.

Everything of the other account moves: services, domains, orders, invoices, payments, credit, quotes, tickets, mails, notes,
files, projects, contacts and payment methods. Invoices keep the name and address that they were issued with. The owner of
the account that goes becomes a contact of the one that remains, with every permission, unless they are in it already. If
they have never shown that their address is theirs, they get an invitation there instead, and otherwise both owners get a
mail about it. Then the other account is no more.

For seven days the two can be split again: the page of the customer says until when, and has the button **Split
accounts**. Each account then gets back what it had, as it is by then: an invoice that was paid meanwhile stays paid. What
is new goes with what it belongs to, such as a payment with its invoice or a ticket with its service, and what belongs to
nothing of the other account stays. Whoever came in with the other account gets into that one alone, and both owners get a
mail. A payment method that was added meanwhile goes to the account of whoever added it. It is deleted if nobody can say
who pays with it: because staff added it, or because whoever did is in both accounts and owns neither. Somebody who
was in both accounts and was removed meanwhile gets into neither, and a payment method that both had and that was removed
is in neither. If something was taken from such a person meanwhile, they get back into the account that returns with no
more than they may still do in the other one, and not at all if that is nothing.

Until then everything can be done with the account that could be done before, and wsctl itself keeps the two apart: each
has renewal invoices of its own, which take only its own credit and are charged only to its own payment methods, or to those
that were added since. But if you put invoices of both together, or somebody pays
two of them at once or pays for the one with the credit of the other, nobody can say any more what belongs to whom. Then
they stay one, and the page names the record because of which.

After seven days, or as soon as the account is merged into another one, takes in another one or is erased, they are one for
good. The credit of both then pays what is open, the invoice that is due first before all others, unless new invoices of the
customer [do not take it by themselves](#credit) either.

What an account can have only once, and was not chosen, is that of the one that remains: its details, its terms and its
settings, and its code as an affiliate, which gets what the other one has earned. Its payment methods are charged before
those that come to it. A custom field that was filled in only for the other comes along. If the account gets [one mail with
news per quarter](mail.md#news-and-offers), the one that either of them has had counts. The link in a mail with news that went to
the other account before is for the one that remains from then on, and after a split for the other one again.

Both accounts must have the same currency, as wsctl converts no amounts. Services stay as they are at their panels, where
they may still have the name of the account that is gone. Merging needs the permission to **Delete** customers and, as people
get into an account by it, the one to **Sign-in and contacts**. Splitting needs only the first.

## Customer groups

A group in **Customers → Customer groups** says what holds for all customers in it. You put them into it one by one on
their page, or several at once: tick them in **Customers → Customers** and choose **Add to group**. The form says what each of
them pays in a month for all that renews, now and in the other group, and which terms of the former group end for whom. With
**Keep terms of the former group** these are agreed with each of them from then on. Invoices that are issued stay as they
are.

- **Discount**, as above.
- **No suspension when overdue**: their services are neither suspended nor ended, and they still get their reminders.
- **One invoice per service and domain**: each is renewed with an invoice of its own. Otherwise everything that is to be
  renewed on one day is on one invoice. A service keeps its add-ons on its invoice.
- **Invoice lines not grouped**, as below.
- **Colour**, by which staff recognise its customers in lists and tickets.

All but the discount and the colour can also be agreed with one customer alone.

Whoever has five hosting packages that cost the same reads “5 × Web hosting” on the invoice, in mails and on the PDF. That is
**Group lines that are alike** in the settings. Some customers want to see each line, and so does staff on the page of the invoice.
An invoice that is issued already stays as it is.

A domain extension can have prices for a group: choose the group above the prices of the extension. Where a
field is empty, the group pays what everyone pays, which stands in the field in grey. A domain keeps the price to renew it that was agreed when it was
ordered.

## Terms for one customer

**Terms** on the page of a customer are what is agreed with them apart from all others. Each is a switch that holds at once,
and **Undo** takes it back. The log says who agreed on what, and two of you can agree on different things at the same time.
What the group of the customer has already is on, and is changed there. Whoever may not change customers sees how all of
them stand.

- **Tax-exempt**: new invoices have none, whatever the tax rules say.
- **Manual payment only**: kept payment methods are never charged automatically. The customer pays each invoice
  themselves, with a kept one if they like.
- **No overdue notices**: the reminder before the due date still goes, and nothing after it.
- **No late fees**.
- **No suspension when overdue**, **One invoice per service and domain** and **Invoice lines not grouped**, as for a
  group.
- **Stays active**: wsctl otherwise marks those as inactive for whom nothing runs, who have nothing to pay and who have not
  signed in for the time in **Mark customers as inactive**, 90 at first. This only sorts your lists, and an order makes
  them active again.

The **Preferred payment method** is under **Billing** in the **Customer details**. It is proposed first on all open and
new invoices, unless the customer chose another in the order.

## Several currencies

Each account has one currency, for good once there is an order, an invoice or credit. Products, options and domains have
their own price in each. What has no price in a currency is not offered in it.

The exchange rates are yours to enter, or those of the European Central Bank. In **Settings → Currencies**, **Look up bank
rates** shows them beside yours and changes nothing. If prices follow the rates, the page also shows what each product would
cost by them. **Take bank rates** has them hold. With **Take the exchange rates of the European Central Bank every day**
both happen with the daily work. The bank publishes about 30 currencies on working days, as what one euro is worth in
each. wsctl tells them in your default currency, which has to be among them. A currency that the bank does not publish
keeps the rate that you entered.

The rates propose prices that are missing, and convert what you have set once for everybody in your default currency, such as
the late fee and the fixed commission. With **Let prices follow the exchange rates** they set prices as well: whenever rates are taken, each price in
another currency is calculated anew from the same price in your default currency, for products, add-ons, options,
domains and their extras, those of customer groups included. A price that exists only in another currency stays as it
is, and services and domains that were ordered cost what was agreed.

**Make default** gives another currency the place of the default one. All amounts that were set in that are converted by the
exchange rate, so that they are worth the same: fees, limits, commissions, the rates for work by the hour, what servers and
domains cost you, and markups. The page names each of them, before and after, and asks for the code of the currency. Prices stay
as they are, and so does what was agreed: invoices, quotes, commissions that were earned, and what services cost.

Reports show each currency by itself. Only the list of the reports adds them up, at the exchange rates of now.

## Reports

A report about a period begins with a usual one: this month for most of them, this quarter for taxes and support, and this year for
churn and the comparison with the year before. Above it are other periods, and **Choose days** has any days. Beside each sum
stands how much more or less it is than in as many days before.

What a report is made of stands below its figures, for the same period: below **Income** each payment, below **Taxes** the
taxes by country, the companies that owe the tax themselves, and the invoices, below **Unpaid amounts by age** who owes how much,
each unpaid invoice with the day of its last reminder, and what was overdue at the end of each month. Each is a report of its own as well, with a file. Months are drawn, and a press on one shows its days. The names of
customers, services, invoices and tickets lead to them. Any of them can go [out by email](operating.md#reports-by-email) every
month.

Taxes and the sales of products count when they are paid, and in the period of the payment. A credit note or a debit note
counts on its own day, and only if its invoice was paid. So the numbers of a month that is over stay as they were reported,
and a refund lowers those of the month in which it was given. What [came from another
system](moving-in.md#invoices-of-the-past) is in none of them.

Some reports look ahead or compare:

- **Churn** lists the services and domains that ended in the period, with the cause and what each brought in a month, and those
  that are still to end. A domain ended when it expired, was deleted or was moved away. If nobody asked for the end of a
  service, its cause is that it was not paid if the time that was paid for was over, and **Other** if not. Below stand the
  causes, and how many services and domains there were at the start of each month and which share of them ended in it. The
  months leave add-ons out.
- **Expiring without renewal** has the domains that expire within 30 days without anybody having paid for more, and the stored
  cards that expire by the end of the next month.
- **Monthly recurring revenue** has what each product, add-on and domain extension brings in a month, and its share. Below it
  stand the months before, what changed it this month, and what will: orders that nobody has paid or set up, plans that
  change, and services whose end was asked for. How it was at the end of a month nobody can tell later, as prices change, so
  the daily work writes it down. The months begin with the one in which wsctl did.
- **Expected renewals** counts what renews in the next twelve months by the month in which it is due: active services,
  add-ons and domains that renew by themselves, at the price agreed less the discount of the group. A service that is to
  end is in it up to that day. What was due before this month is not, as that is among the unpaid invoices.
  Below it stands what was expected of each month before it began, and how much of what was due in it has been paid by now.
- **Comparison with the year before** puts the net income, the new customers and the orders of each month beside those of
  the same month a year earlier.
- **Work by day** counts orders placed and accepted, invoices issued and paid, tickets opened and answered, and
  cancellation requests on each day, less those that were taken back.
- **Customers by country** counts the accounts that are neither closed nor erased by the country of their address, how
  many of them have an active service, and how many active services there are. Add-ons are not counted.
- **Origin of customers** counts who registered in the period, by month and by their answer to the custom field
  that is marked as **Origin of customers** under **Settings → Custom fields**. Choices are named in the language of
  whoever reads, and customers who left it empty are counted as **No answer**. Those who were
  [erased](security.md#erasing-a-customer) are not counted, as nobody knows what they said. As long as no field is
  marked, the report is empty.
- **Lifetime of services** gives, by product and billing cycle, how many services still live, how many have ended, and
  for how many months those that ended lived, on average and as the median. Add-ons have lines of their own, and domains
  are listed by their extension and the years for which they are registered. A service lives from its registration until
  the day on which it was terminated, a domain until it expired, or until it was deleted or moved away if that came
  earlier. What never ran, such as an order that was cancelled before it was paid, is not in it.

## Quotes

Staff write a quote for a customer or for somebody without an account, and send it with a day until which it can be accepted.
Above its lines stands what you propose in your own words, and each line can say more below its description. **Take from
product** fills in a line with the name, the description and the price of a product. **Internal notes** are seen by
nobody else. The quote goes out as a mail with the PDF. If nobody has answered it, a mail reminds of it so many days before it ends as
**Remind of open quotes** in **Settings → Invoices** says, unless it was sent only then. After its last day nobody can accept it.

**Schedule** says in which steps the work is done, what each begins with and how long it takes. It stands below the sums,
on the page and in the PDF. At the end of the PDF are the address of the page on which the customer can accept the quote,
and lines for a signature, for those who send it back on paper.

When it is accepted, by the customer or by staff, it becomes an invoice that is due on the same day. For that the
recipient needs an account. The customer gets a mail that says what was agreed on and when it is to be paid, unless
staff accept the quote and choose that no mail goes out. If **With deposit** is on, it becomes two invoices: one for the
share of the deposit, due at once, and one for the rest, due the given number of days later. Each line is divided
between them, so that both are together what the quote costs, and each has its own taxes, which may differ by a cent
from those of the whole. The quote shows both amounts before it is accepted.

Whoever accepts a quote can give the number of their own order, and so can a company at the checkout. The invoices name
it as **Purchase order number**, on paper and in electronic invoices, and keep it when they are merged or split.

Staff can **Put on hold**, **Mark as lost** or **Withdraw** a quote that was sent, and the customer can decline it. Then
nobody can accept it, until it is sent again. One that was accepted cannot change any more.

A quote that was sent can still be changed, and changes for its reader too. If that happens while somebody has it open, they see
the changed quote before they can accept it, so nobody accepts what they have not read.

Below the quote both sides write to each other. A customer can also **Request a change**: another quantity of a line,
or a day for the work, with a message and files. That changes nothing by itself, and the quote can be accepted as it is until
you change it. When a quote has expired or is not offered any more, its customer can **Request again** what it offered.
Whatever a customer writes goes to staff as a mail, and is among [what waits](operating.md#what-waits) until somebody
answers it, sends the quote again, or closes it. The answer goes to the customer as a mail too. All of this needs an
account.

### A quote for a change of a service

**Save as quote** on the page that [changes a plan](#changing-a-plan) writes a draft with one line: what is changed, what is to be
paid for that today, and what each period costs from then on. You can change its words, give a discount and add other work
before you send it. Nothing is ordered before the quote is accepted, and the service is changed once its invoice is paid.

- The price holds as long as the quote, although a later day leaves fewer days to pay for, and although the products may
  cost something else by then.
- It ends no later than the day before the service is due again, as the change costs something else after the renewal. For
  the same reason nobody can accept it once the service has another plan, quantity, price or due date than on the day of the
  quote. Write a new one then.
- It stays with the customer of the service, has no deposit, and cannot be duplicated.

### A quote that a customer makes

A customer who has filled the cart can have a quote made of it at the [checkout](#what-customers-see-after-ordering), for a
supervisor or a client who decides. They name an address and for how many days it holds, and can add a message, which
stands in the mail and below the quote. The mail has the PDF, and no link, as the quote is accepted in the account. A member of
the account who may not order can send the quote to nobody but its owner, who gets a link to it. Members who get to
[one website only](security.md#how-far-a-member-gets) make no quote, as it is about the whole account.

Accepting it places the order, with everything as it was filled in, which is kept sealed until then. Only somebody accepts it
who may order, and they can read all of it before. Besides the lines the page of the quote says, below **Order details**, for
whom the domains are registered, the name servers that they get, what was answered to registries and to the
[fields of your products](fields.md), the message for you, and the code of the affiliate who gets a commission. Of a domain that
moves here it says whether the transfer code is there already, but not which one it is. The mail and the PDF say no more than the
lines, as they can go to somebody outside. So the PDF has no lines for a signature either, only the address of the page.

- The prices hold as long as the quote, whatever the products and domains cost by then. So do the discount of the
  customer's group and a promotion code that ends meanwhile. If the code was withdrawn or used up, the quote cannot be accepted.
- Nothing is reserved. If a product is sold out by then, if somebody else has registered a domain or its registry wants more
  for it, nothing is ordered, and whoever accepts reads why. Whether the domains are free, the page says before that.
- What costs something else on another day cannot be in such a quote: products and add-ons that are paid until a fixed day of the
  month, add-ons of a service that runs already, and premium domains.
- It carries no passwords, as nobody could read them before they accept. A product with a password among its required fields
  cannot be in such a quote. The SSH key of a server is on the page of the quote.
- Neither you nor the customer can change or duplicate it. You can withdraw it, send it again and accept it.

## Affiliates

With **Affiliate program** on, customers can get a link of their own, or staff make them affiliates with **New affiliate**
in **Customers → Affiliates**. When someone orders through it, they earn a **Commission**: a share of the price without
taxes or a fixed amount, for the first payment of each service, or for renewals too if you allow it. What you agree with an
affiliate with **Edit** on their page holds for all that they bring from the next payment on, and the code of their link can
be changed there as well. For all others, a product can have a **Commission** of its own or none, as there is less left of a
certificate than of a server: it stands on the **Prices** page of the product, and holds from the next payment on. What the
settings say is for the rest, and changes for all of them at once. Nobody earns by their own orders, whichever of their accounts they are for.

A commission can be paid out after the **Waiting period**, from the **Minimum payout** on. Affiliates turn it into credit or
[have it sent to their bank account](#payouts-to-a-bank-account), or [staff pay it](#paying-commissions). At the beginning of
a month each affiliate gets a mail with what the last one has brought: what was ordered, earned and paid out. Who had none
of it gets no mail.

Whoever has not joined sees on the page **Affiliate program** what each product earns, and by which conditions, and chooses
the code of the link when joining. It can be changed later, and then the old link leads nowhere any more. The link leads to
the store, or to the product that the affiliate chooses on the page, which has a QR code of it as well. Below are the visits
of the last six months, and the commissions, also as a file for a spreadsheet. An affiliate reads which product earned
something, and not who bought it.

They earn for the services of an order, and not for add-ons and domains. A link counts for 90 days in the browser in which it
was opened, for every order in that time. If somebody has followed several, the last one counts.

A commission follows its payment:

- If the customer gets a part back, by a refund or a credit note, the same part of a share goes back. A fixed commission stays
  whole until nothing is left of the price.
- If the payment turns out to be none, such as after a lost dispute, the commission is gone. If the customer pays after all, or
  the dispute is won, it is back, and the waiting begins anew.
- What was paid out already is made up for by the next commissions. Until then the affiliate is in the minus.

Staff can also take a commission back with **Take back**, or end its waiting with **Approve**.

If an order came without the link, staff can say on its page under **Affiliate** who has brought it. The affiliate then gets
the commission as if the link had been used, also for what is paid already. An affiliate who is taken off an order loses the
commissions for it. If one was paid out already, their next commissions make up for it.

### Paying commissions

**Customers → Affiliates** says how much can be paid out now, what is still waiting, and what was paid out this year. The
view **Minimum reached** has everyone who can be paid. **Pay out** there pays them all, and after you have chosen some of
them it pays those. Each gets it in a way of their own:

| Payment       | What happens                                                                                           |
| ------------- | ------------------------------------------------------------------------------------------------------ |
| Credit        | It becomes credit at once, and a mail says so                                                          |
| Bank transfer | You send it to the account that the affiliate has named, and wsctl notes it and tells them             |
| Already paid  | You have paid it in another way, such as at a payment provider. wsctl only notes it, and sends no mail |

wsctl moves no money itself. For the transfers the form has a file with exactly the amounts that it shows, before you book
them: a **SEPA file** (pain.001) for the online banking, if all of them are in euros and all accounts, yours in the settings
included, have an IBAN, and otherwise a **Table of transfers**. The reference and the day that you enter stand in the file,
on the page of the affiliate, and in the mail. Whoever cannot be paid any more, such as because they have turned it into
credit meanwhile, stays in the list with the reason, and the others are paid.
