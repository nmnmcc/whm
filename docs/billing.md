---
title: Billing
description: When customers are invoiced, reminded, charged and suspended, how every amount is worked out, and which settings decide.
order: 5
---

These are the rules by which wsctl charges your customers, and the settings that change them. The names of settings are
those on the pages in **Setup**. Days are days in your **Time zone**.

## A renewal from invoice to suspension

With the settings of a new installation, this happens to a service that is paid until 1 July and is not paid for after that:

| Day          | What happens                                                             | Setting                                   |
| ------------ | ------------------------------------------------------------------------ | ----------------------------------------- |
| 17 June      | The invoice for the time from 1 July is issued and mailed, due on 1 July | **Invoice renewals**: 14                  |
| 24 June      | A reminder                                                               | **Remind before the due date**: 7         |
| 1 July       | A stored card is charged                                                 | **Charge saved payment methods**: 0       |
| 2, 4, 8 July | An overdue notice, and the stored card is charged again                  | **Overdue notices**: 1, 3, 7              |
| 4 July       | The service is suspended                                                 | **Suspend unpaid services**: 3            |
| never        | A late fee is added                                                      | **Charge a late fee**: off                |
| never        | The service is deleted with all its data                                 | **Delete services that stay unpaid**: off |
| any day      | The invoice is paid. The service runs again at once                      | **Reactivate after payment**: on          |

All of this is done by the [daily work](operating.md#the-daily-work), at 3 in the morning unless you change **Hour of
the daily tasks**. It looks at the state of the records and not at the calendar. If wsctl did not run for a week, the
next daily work does what is left, and a customer who missed several notices gets one mail.

## What an invoice is

An invoice begins with staff as a **Draft**, which only staff see, or wsctl issues it at once. When it is issued it gets
its number, and from then on:

- Its number never changes, and it can never be deleted. The database refuses both.
- It keeps your name and address, those of the customer, the tax rates and the language as they were on that day.
- While it is unpaid, staff can edit its lines, its notes and the day when it is due.
- Once it is paid, refunded or cancelled, nothing on it can be changed.

Numbers are the **Invoice number prefix** and a counter. A number is taken in the same transaction that issues the invoice,
so there are no gaps. The counter does not begin anew with a year.

An invoice over nothing is paid as soon as it is issued. No invoice is due before the day on which it is issued.

## Orders

The invoice of an order is issued with it and due on the same day, or **Time to pay for an order** later. How the rest goes
depends on the product, under **When it is set up**:

| Setting                        | The service is set up                                                            |
| ------------------------------ | -------------------------------------------------------------------------------- |
| **When ordered**               | at once, before anybody has paid. If nobody does, it is suspended like any other |
| **When paid**                  | when the invoice is paid, whether staff have accepted the order or not           |
| **When the order is accepted** | when the order is accepted                                                       |
| **By staff**                   | when staff press **Set up now**                                                  |

Domains are registered and transferred as soon as they are paid. With **Accept paid orders automatically**, which is on at
first, payment accepts the order. Without it staff accept each order, which holds back only products that wait for that. If
you want to look at every order before something happens, choose **When the order is accepted** for your products, switch
this setting off, and bear in mind that domains do not wait.

**Check orders of new customers** holds back more: as long as a customer has no service that runs, nothing of their orders is
set up, registered or transferred until staff accept the order, whatever is paid. From their first running service on,
everything goes by itself.

After ordering, customers see the invoice. With **After ordering, show** it can be the order instead, or at once the page of
the payment provider that they chose. **Mail the first invoice** says whether the invoice of an order also comes by mail.

### What staff do with an order

An order that is **Pending** shows everything in it that waits. For each service you choose whether it is set up now, with or
without the welcome mail, on which server, and with which user name and password; for each domain whether it is ordered now,
and from which registrar. At first everything is chosen whose time has come, so **Accept order** alone does the usual. What
you leave out waits for its payment, or until you set it up on its own page.

**Cancel order** also marks an order as fraud. Whatever was not set up yet goes, and what was unpaid for it:

- What runs already stays, with its lines on the invoice. **Delete its services that run already** ends it as well, with
  everything on the servers. Domains that are registered stay in any case.
- If the invoice is paid, you choose what becomes of the money for the parts that go: you keep it, it becomes credit, or the
  payment provider pays it back. What did not come through a provider becomes credit then. Whoever pays back needs the
  permission for refunds.
- If the provider refuses, the order is cancelled all the same, and you are told to pay back at the invoice.

**Set back to pending** takes this back: what was cancelled waits to be set up again and is taken off the stock, and what is
not paid is invoiced once more. Accounts that were deleted do not come back. An accepted order can be set back too, which
changes nothing but the status.

**Delete order** is for orders that are cancelled or fraud. The services and domains in it that never ran disappear with it.
Invoices stay, and so does everything that a paid one names.

Under **Setup → Order statuses** you can make statuses of your own, such as “Waits for documents”, with a colour and a
place in the list. Each counts as one of those that wsctl has. Only staff see them, and an order loses its own status
when the other one changes.

In the list of orders, several can be accepted, cancelled or deleted at once. Those for which a rule forbids it stay as they
are, and you read why. **Write to their customers** begins a [mail](mail.md#write-to-customers) to all who placed the chosen
orders, each of them once.

**Cancel orders that stay unpaid** cancels an order that is still unpaid so many days after its invoice was due. It is off at
first, so that unpaid orders stay. An order of which something runs already, because its product is set up **When ordered**,
is not cancelled but reminded, suspended and ended like an unpaid renewal.

### Orders that staff place

On the page of a customer, **New order** places one for them, such as on the phone. It works like the store, and goes
further:

- Hidden products can be ordered too, and every product in every billing cycle.
- **Another price** stands in the place of the one of the catalogue, with its own setup fee. It includes the options that are
  chosen, and the discount of the customer's group is taken off it, as of any price. The service keeps it for its renewals.
- The discount can be a promotion code, or one for this order alone: a percentage, an amount or the setup fee, for the first
  payment only or for renewals as well. It is listed with the promotions afterwards, as used up.
- The order is accepted at once, or waits like any other.
- The customer gets the confirmation and the invoice by mail, or not.
- With **No invoice** everything counts as paid until its first renewal, and is set up, registered or transferred at once.

While you write the order, you see what it comes to, taxes included. What the stock or the limit of a product forbids is
refused for staff as well. For somebody who is no customer yet, add the customer first.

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

If the first period would have fewer days than **Charge the next period as well**, the period after it is charged with it.

With **Bill on the day of registration**, every customer pays for everything on the day of the month on which they have
registered. This goes before the billing day of a product. Add-ons follow their service as always, and domains the day of
their registration.

The regular price of a service is agreed when it is ordered. Raising the price of a product later does not touch the services
that run. To change what one customer pays, edit the service.

### New prices for what runs

**Change prices** does that for many services, add-ons or domains at once: you choose them by product or extension, billing
cycle or years, status, currency and present price, and raise or lower their prices by a percentage or an amount, or set them
to one. The page first shows how many services of how many customers that are, and what becomes of each price. If anything
has changed until you press the button, wsctl does nothing and asks you to check again.

- The new price counts from the next invoice on. Invoices that were written already stay.
- It is the price before the discount of a customer's group, with the options and the quantity of the service in it.
- What is free stays free, unless you give 0 as the present price.
- wsctl does not keep the old prices, and it does not tell the customers. Often you have to, and some time ahead: write
  to them [a message](mail.md#write-to-customers) first.

### Several things of one customer

On the page of a customer, **Services and domains** lists everything that the customer has or had. Choose some of it, and
below what is to be done with all of them:

- set the next due date, the price for each period, the billing cycle or the payment method, put off the suspension, or set
  another status. This changes the records and nothing at the panel or registrar. Without a price of your own, another cycle
  costs what the catalog asks for in it, options and promotion included. A due date moves no money: what was paid stays paid,
  and nothing is invoiced for the days that are skipped.
- have it set up, suspended or deleted at the panel, or registered, renewed or compared at the registrar.
- delete the records of what has ended.

Each of them is done on its own. If one cannot be done, such as a due date for something that is paid once, it stays as it
was, and the page says which one and why. All others are done.

### Renewals ahead of time

With **Customers can renew early**, which is off at first, customers can pay for the next period of a service before they get
the invoice for it. They put the renewal into their cart, alone or with anything else. It costs what the next invoice would
cost, and the next due date moves by one period as soon as it is paid.

How early that is possible depends on the cycle. At first it is one full period before the next due date, and less if you
say so. With 0 a cycle cannot be renewed early. A product or an add-on can have **Limits of its own for early renewals**.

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

A product that **ends after** some days is deleted by the daily work when they are over, whatever was paid. They are counted
from the day on which it is set up. Nothing is billed for the time from that day on. The first period costs what the store
says, and a later one that would go beyond the last day costs its share by days. The customer gets a mail, with the text that
you choose at the product under **Mail when it ends**.

That makes a trial:

- For a trial of a product that costs nothing, make a free product that ends after 14 days. With **Can be changed to** your
  customers can go on with one that costs something. Then the last day is gone.
- For a first period without charge, give a [promotion](#discounts) of 100 %. The order asks for a payment method then,
  because the next period has its price.

Staff can give every service a last day, under **Ends by itself on**, and take it away. What is already invoiced for the time
after it, and not paid, is taken off the invoices.

## Renewals

Every day wsctl looks for what begins within the days of **Invoice renewals**: services, their add-ons, and domains with
automatic renewal. All of one customer comes on one invoice, which is due on the first day that one of them begins.

The payment method that the customer chose when ordering is the first that the invoice offers, if everything on it agrees.

Nothing is invoiced for a service whose end was asked for, and nothing for an account that is closed.

## Taxes

With **Charge taxes** on, wsctl looks for the [tax rules](first-steps.md#2-taxes) that fit the address of the customer.
There are two levels, for countries where two taxes are due. On each level the most specific rule counts: one for the
area before one for the country before one for everywhere. As long as the address of a customer is not known, they count
as someone in your own country.

- Taxes are charged on the sum of the taxed lines, and each tax is rounded once. Where the law wants it, **Round taxes for
  each line** rounds each tax on each line and adds up the results.
- With **Prices include taxes**, the total is the sum of the prices, and the taxes are taken out of it. The net amount is
  rounded, and the taxes are exactly what is left, so that they always add up.
- Prices that include taxes include those of your own country. Who pays no taxes does not pay them either: of 11.90 with 19 %
  in it, they pay 10.00. This is so everywhere, in the shop, in renewals, changes of plan and fixed late fees, and in the
  lists of what recurs. What you write on an invoice or a quote by hand for such a customer is charged as you write it.
- With **Apply the second tax to the first**, the second one is charged on the amount with the first.
- Rates have up to three decimals.
- A rule with a rate of 0 % stands on the invoice with its name. That is a place for the reason why no tax is due.
- Products and add-ons are taxed if they are marked as **Taxed**. Domains and late fees have settings of their own, **Tax
  domains** and **Tax late fees**, which are off at first.
- A line that staff write on an invoice or a quote has a box **Taxed** too. **Tax lines written by hand** says whether it is
  ticked at first.
- Buying credit is never taxed. The invoice that is paid from it is.

The rates and the names are fixed when the invoice is written, for a draft on the day of the draft. A change of a rule
counts for the invoices that follow.

### Rates of the European Union

A company in the European Union that sells to consumers in other member states charges the tax of each of them, once it sells
enough there. **Setup → Tax rules → Add the rules of the European Union** adds a rule on the first level for every member
state that has none for the whole country. The rates come from TEDB, the database in which the European Commission publishes
what the states report. Spain gets rules of 0 % for the Canary Islands, Ceuta and Melilla as well, which are outside of the
common tax area.

Such a rule **follows the published rate**, which you can switch on and off at each rule of a member state. wsctl asks
for the rates each day before it issues invoices. A rate that has changed is in the **Activity log**, and counts for the
invoices that are written from then on. If nobody answers, the invoices of the day have the rates of the day before, and
wsctl goes on asking for some hours. Then it shows that in **Reports → Failed work**.

Some regions have rates of their own that are not published in a way that wsctl could follow, such as Madeira and the
Azores. Monaco is taxed like France but is a country of its own in an address. If you sell there, add rules by hand.

Two reports are for what you have to declare. For the time that you need, such as the last quarter, press **Choose days**.
**Taxes by country** has the taxable amount and the tax for each country and rate, for the one-stop shop of the European
Union, and **Reverse charge** has the companies that owed the tax themselves, by their VAT number, for the recapitulative
statement. Both count an invoice on the day on which it was paid, each currency by itself.

### Reverse charge

A company in another country that buys from you owes the tax there itself, if it has a valid VAT number. Its invoice
then has no tax and says why, in the words that the law wants in the language of the customer. wsctl does this when all
of these are true:

- Taxes are charged, and your own country is in the settings.
- The address of the customer is in another country than yours.
- A tax authority has confirmed their VAT number, and the number is not one of your country.

wsctl asks the authorities that are switched on in **Setup → Tax authorities**. It asks as soon as a number is entered,
and again when the last answer is older than 30 days. **Until a number is confirmed, taxes are charged.** A customer
sees in the account and at the checkout what is known about the number. If an authority does not know it, they get a
mail. Nobody is told anything while the authority does not answer: wsctl tries again for some hours, then shows it in
**Reports → Failed work**, and asks again with the next daily work.

Each answer is kept, with the name and address that the authority has for the number, and with a reference that proves your
question if your own VAT number is in **Setup → Company**. You find them at the customer, under **VAT number**,
where you can ask again as well. Nobody can change them.

What is written already stays as it is: if a number is confirmed later, an invoice with taxes keeps them. Cancel it and write
a new one if it is not paid.

Whether your service falls under the reverse charge, and what you have to report about it, is for you and your tax adviser to
decide. With the authorities switched off, wsctl never applies it.

## Rounding

Amounts are whole numbers of the smallest unit of a currency, such as cents. Shares and percentages are rounded to it, and a
half goes away from zero: 0.5 cents become 1 cent.

## Paying

A customer can pay an invoice in parts. It is paid when the payments and the credit on it reach its total. Only then are
services extended, set up or reactivated.

A payment has a reference, and the same reference of the same payment provider is booked only once, however often it is told.
For money that comes without a payment provider, staff use **Enter a payment**. The same rule protects you from entering one
transfer twice.

A payment in another currency than that of the account is not booked. It is written down in **Reports → Module calls** as
`booking`, as the money has moved all the same.

### Credit

Credit is money that the customer has with you. It comes from

- buying it,
- paying too much, paying twice, or paying an invoice that was cancelled,
- a refund that you give as credit,
- a downgrade, if you allow it,
- commissions that are paid out as credit,
- staff, who enter an amount with a reason that the customer reads.

With **Pay with credit**, which is on at first, each new invoice takes what it can from the credit. Otherwise customers and
staff decide for each invoice. Credit cannot buy credit.

### Stored cards

Cards are stored at Stripe and never at wsctl, and only if **Save cards for renewals** is on there. wsctl charges the
preferred one:

- on the day when the invoice is due, or so many days before as **Charge saved payment methods** says,
- and again on each day of an overdue notice.

It charges what a customer owes: renewals, and invoices that staff wrote. It does not charge the invoice of an order, of a
change of plan or of credit, which the customer pays by themselves or not at all. If a charge is declined, the customer gets
a mail. A payment that the bank wants the customer to confirm counts as declined.

### Late fee

With **Charge a late fee**, it is a percentage of the total of the invoice, or a fixed amount in your default currency that
is converted for others. It is added once, so many days after the invoice was due, to invoices that a customer owes in the
sense above. A customer with **Pays no late fees** is spared. If the debt is withdrawn, the fee goes with it.

## Suspension and deletion

A service is suspended when

- its **Next due date** was at least so many days ago as **Suspend unpaid services** says,
- the customer was invoiced for that time and has not paid, and
- neither the customer nor the group is marked as **Never suspended for not paying**, nor the service as **Never suspend it
  for not paying**, or with a day until which it is not suspended.

All of this is looked at once more at the moment when the panel is asked, in case the payment came in between. As soon as
everything due for the service is paid, it runs again, if **Reactivate after payment** is on. A suspension by staff is only
lifted by staff.

**Delete services that stay unpaid** deletes the account at the panel with all its data, so many days after the **Next due
date**. It only touches services that wsctl suspended for late payment and that are still not paid. It has to be later than
the suspension.

Domains are not suspended. One that is not renewed expires at the registrar. wsctl then shows it as in its grace period
for as many days as its extension says, in which it can still be renewed, and as expired after that.

## Refunds

A payment can be paid back whole or in part, from the invoice, with **Refund**. There are three ways:

| Way                          | What happens                                       |
| ---------------------------- | -------------------------------------------------- |
| As credit of the customer    | The amount becomes credit                          |
| Through the payment provider | wsctl asks Stripe or PayPal to send the money back |
| I have already paid it back  | wsctl only notes it, with your reference           |

No more can be paid back than is left of the payment, nor more than the invoice and the credit of the customer hold
together. A refund that you make at Stripe or PayPal itself is booked as well, when they tell wsctl. If the customer has
spent the credit meanwhile, the difference is noted as written off.

When nothing is left on the invoice, it is **Refunded**. **A refund ends nothing**: the service goes on until you end it.

## Correcting an invoice

An invoice that is not paid yet can be edited. If you remove a line for a service or a domain, the time that it was for is
invoiced again later, because otherwise nobody would ever pay for it. To give the time away, set the amount to 0.

For the same reason, **Cancel invoice** asks what becomes of the time: **Invoice it again**, or **Give it for free**. What
was paid towards the invoice becomes credit.

An invoice that is paid stays as it is. Refund it, and write another one if needed. There are no credit notes as documents of
their own.

## Changing a plan

Customers can switch to the products listed under **Can be changed to**, to another cycle, and to other options. The service
has to be active, with no unpaid renewal and no cancellation.

- **In the same cycle**, the rest of the paid time is worked out by days, at the new price and at the old. The customer pays
  the difference now and the new price from the next renewal on.
- **To another cycle**, a new period begins today. The customer pays for it, less what is left of the old one.

The change is made as soon as it is paid, or at once if nothing is due. If a renewal is invoiced before that, the unpaid
change is withdrawn, as its price no longer fits.

If the new plan is cheaper, it depends on **Credit for downgrades**. With it, the customer gets the difference as credit, but
never more than was really paid for the time that is left. Without it, which is how it is at first, the plan changes and
nothing is paid back. A change of cycle that would leave something over is refused then.

The quantity of a service can be changed too, if its product has several in one service. It is priced like any other change.

Staff can make the same changes for a customer, with **Change plan or options** at the service. The page shows what each
would cost before it is made, and the customer gets the invoice. To change a service without any of this, such as to a
product that is not in the list or for a price of its own, edit it. The customer gets a mail when a change was made, but not
when staff edit the service.

## Quantities

A product says in **Quantity** what it means to order several:

- **One**: nobody can. That is how a product begins.
- **Several, each a service of its own**: each has its own account, its own user name and its own end. They are on one
  invoice, with a line for each. One order can have up to 50.
- **Several in one service**: there is one service with a quantity, such as seats or gigabytes. Its price, its options and
  its setup fee are multiplied by the quantity, and the panel is [told the number](integrations.md#quantities).

Each unit is taken off the **Stock**. What is ordered and never delivered is put back.

## Add-ons

An add-on is a product that is sold with others instead of standing in the store by itself. So it has all that a product
has: prices, a panel, a moment when it is set up, a welcome mail, options, quantity and stock. For the customer it is a
service below a service.

- What is set up for an add-on is an account of its own, or [a change of the
  account](integrations.md#add-ons-that-change-an-account) of the service, or nothing that wsctl does.
- It is billed in the cycle of its service and on the same day, on the same invoice. One that is ordered later costs its
  share until the next renewal, and its setup fee. If there is no price for the cycle of the service, it is not offered.
- It is suspended with its service and runs again with it, and it ends when its service ends.
- An add-on that is not paid is suspended alone. With **Its service does not run without it**, the service is suspended as
  well.
- Anything can be an add-on, even if it is none of your products: **Enter an add-on** on the page of the service notes its
  name and its price, and invoices it at once if you want.
- If the service goes to another cycle, the add-on stays in its own until it is changed to that of the service.

## The end of a service

With **Customers can cancel services**, customers end a service by themselves, at once or at the end of the time that is
paid for. Staff can do it for them with **End the service**, whatever that setting says. Nothing more is invoiced for the
service and its add-ons, and what is unpaid for it is taken off the invoices. Nothing is paid back for the rest of the time.

The customer gets a mail that says when the service ends. If the domain of the service is with you too and renews itself, the
form offers to stop that as well. Until the end comes, staff can press **Let it go on**.

When the time comes, the account is deleted at the panel with everything in it.

The record of a service or domain that has ended stays, so that everybody can look up what it was. Staff can remove it with
**Delete the record**, unless an invoice that is open or paid names it. The add-ons of a service go with it.

## Another customer takes over

Staff can give a service or a domain to another customer with **Move to another customer**, for example when a company is
sold. A service takes its add-ons and options along, and both take the time that is paid for.

- Invoices stay with the customer whom they were written for. Renewals that are unpaid are taken off them, and the new
  customer is invoiced for that time. So if the old customer owes you for a time that has passed, have it paid first.
- What is renewed costs the new customer what was agreed with the old one, with the discount of the new customer's group.
- Both customers must have the same currency, and the first invoice must be paid.
- Tickets and orders stay with the old customer. They do not name the service any more.
- The panel and the registrar learn nothing. The holder of a domain stays the same until somebody changes it.
- wsctl sends no mail about it.

## Discounts

- **Customer groups** give a percentage off everything that their customers order and renew: products with their options,
  setup fees, add-ons and domains. It is taken off when something is invoiced. Whoever joins a group pays less from the next
  invoice on, and whoever leaves it pays the full price again.
- **Promotions** are codes for an order. They lower the price of products by a percentage or an amount, replace it by a
  lower one, or waive the setup fee. They do not lower domains, and add-ons only if they name them. They can be limited to
  some days, to a number of orders, to one for each customer, to first orders, to products and to cycles.
- With **Also for renewals**, the lower price stays for as many renewals as you say, or for all. After that, the regular
  price of that day is agreed.

Staff see and change the price that was agreed, before the discount of the group. The customer sees what is left of it.

## Customer groups

A group in **Customers → Customer groups** says what holds for all customers in it:

- **Discount**, as above.
- **Never suspended for not paying**: their services are neither suspended nor ended, and they still get their reminders.
- **Each service and domain is renewed with an invoice of its own**. Otherwise everything that is to be renewed on one day is
  on one invoice. A service keeps its add-ons on its invoice.
- **Colour**, by which staff recognise its customers in lists and tickets.

The second and the third can also be switched on for one customer alone.

A domain extension can have prices for a group, below those for everyone in **Catalog → Domain extensions**. Where a field is
empty, the group pays what everyone pays. A domain keeps the price to renew it that was agreed when it was ordered.

## Several currencies

Each account has one currency, for good once there is an order, an invoice or credit. Products, options and domains have
their own price in each. What has no price in a currency is not offered in it.

The exchange rates are yours to enter. wsctl does not fetch any. They are used for two things: to propose prices that
are missing, and to convert the late fee and the fixed commission, which are in your default currency. If you make
another currency the default, those and the rates are converted, and prices stay.

Reports show each currency by itself.

## Quotes

Staff write a quote for a customer or for somebody without an account, and send it with a day until which it can be accepted.
When it is accepted, by the customer or by staff, it becomes an invoice that is due on the same day. For that the recipient
needs an account.

## Affiliates

With **Affiliate program** on, customers can get a link of their own. When someone orders through it, they earn a
**Commission**: a share of the payment or a fixed amount, for the first payment of each service, or for renewals too if you
allow it for that affiliate. It can be paid out after the **Waiting period**. Staff pay it out, as credit or by
themselves, and note it.

If an order came without the link, staff can say on its page under **Affiliate** who has brought it. The affiliate then gets
the commission as if the link had been used, also for what is paid already. An affiliate who is taken off an order loses the
commissions for it. If one was paid out already, their next commissions make up for it.
