---
title: Billing
description: When customers are invoiced, reminded, charged and suspended, how every amount is worked out, and which settings decide.
order: 5
---

These are the rules by which wsctl charges your customers, and the settings that change them. The names of settings are
those on the pages in **Setup**. Days are days in your **Time zone**.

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
| never         | The service is deleted with all its data                                 | **Delete services that stay unpaid**: off         |
| any day       | The invoice is paid. The service runs again at once                      | **Reactivate after payment**: on                  |

All of this is done by the [daily work](operating.md#the-daily-work), at 3 in the morning unless you change **Hour of
the daily tasks**. It looks at the state of the records and not at the calendar. If wsctl did not run for a week, the
next daily work does what is left, and a customer who missed several notices gets one mail.

## What an invoice is

An invoice begins with staff as a **Draft**, which only staff see and can edit, or wsctl issues it at once. When it is
issued it gets its number, and from then on **nothing on it changes**: not the number, the lines and the amounts, not
your name and address or those of the customer, not the tax rates, the notes, the language or the day when it is due. It
can never be deleted either. The database refuses all of that.

What has to be different is said by another document, a [credit note or a debit note](#correcting-an-invoice). The invoice
lists them below its total, with what is left to pay.

An invoice over nothing is paid as soon as it is issued. No invoice is due before the day on which it is issued.

### Numbers

Invoices, credit notes, debit notes and pro forma invoices can each have a format of their own, in **Setup → Invoices**,
under **Numbers**:

| In the format              | Stands for                     |
| -------------------------- | ------------------------------ |
| `{NUMBER}`                 | The number. It has to be there |
| `{YEAR}` `{MONTH}` `{DAY}` | The day on which it is issued  |

- A number is taken in the same transaction that issues the document. So there are no gaps, whatever fails and however many
  documents are issued at the same time.
- The numbers can **Begin at 1 each year** or **each month**. The format needs the year then, or the year and the month, as a
  number would be given twice otherwise.
- With **Count with the invoices**, credit notes or debit notes take the next invoice number.
- To go on from a higher number, such as after another system, choose it on **Setup → Numbers of documents**. Numbers never
  go down. The database refuses a number that was given before.

### Pro forma invoices

In some countries an invoice that nobody pays is a burden, as its tax is due all the same. With **Pro forma invoices** on,
customers get a pro forma invoice first, with a number of its own. It says what there is to pay, and it is in no books:
staff can edit it, and cancel it without a credit note.

As soon as all of it is paid, it becomes an invoice. It gets the next invoice number and the day of the payment as its date,
and names the pro forma invoice. From then on it never changes.

## Orders

The invoice of an order is issued with it and due on the same day. How the rest goes depends on the product, under **When it
is set up**:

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

**Cancel orders that stay unpaid** cancels an order that is still unpaid so many days after its invoice was due. It is off at
first, so that unpaid orders stay. An order of which something runs already, because its product is set up **When ordered**,
is not cancelled but reminded, suspended and ended like an unpaid renewal.

When staff cancel an order or mark it as fraud, whatever was not set up yet goes, and a credit note takes back what was
unpaid for it. What runs already stays, with its lines on the invoice, and has to be ended by itself.

## When a period begins and ends

A service is paid from one **Next due date** to the next. That is the first day that is not paid for.

Without a **Billing day**, each period begins on the day of the month of the order. In a month that does not have it, the
last day counts: monthly from 31 January, the next periods begin on 28 February and 31 March.

With a **Billing day**, everyone pays on the same day, and the first period is shorter. It costs its share, by days, of the
full period that ends then:

> A product costs 9.00 a month, and its billing day is the 1st. Ordered on 21 June, it costs 3.00 until 1 July, as ten of the
> thirty days of June are left.

If the first period would have fewer days than **Charge the next period as well**, the period after it is charged with it.

The regular price of a service is agreed when it is ordered. Raising the price of a product later does not touch the services
that run. To change what one customer pays, edit the service.

## Renewals

Every day wsctl looks for what begins within the days of **Invoice renewals**: services, their add-ons, and domains with
automatic renewal. All of one customer comes on one invoice, which is due on the first day that one of them begins.

Below that setting you can give another number of days to each cycle and to domains, for example 30 days for what is paid
yearly. Cycles without a number use the general one.

Without **One unpaid invoice at a time**, each period is invoiced at its time, also while earlier ones are unpaid. With it, a
service, an add-on or a domain gets no further invoice while one for it is unpaid. As soon as that is paid, the periods that
were missed follow, one with each daily work.

Staff can invoice earlier: **Renewals** on the page of a customer lists all services, add-ons and domains that go on, with the
next period and its price. Those that you choose are invoiced at once, for that one period, and are due on the day that it
begins. What has an unpaid invoice cannot be chosen, so nobody owes two periods because a button was pressed twice. The same
page has a button for what the daily work would invoice today, for example after you have changed a setting.

### Work by the hour, and whatever else you are paid for

**Billing → Billable items** holds what is no service: an amount, or hours at a rate. You add one from the page of the customer,
in words of your own or with the name and price of a product. Each has a plan:

- **Not yet** keeps it until you decide.
- **With the next invoice** puts it on what the daily work invoices next for that customer, such as a renewal.
- **On a day** has the daily work invoice it on that day. Today means with the next daily work.
- **Again and again** repeats this every so many days, weeks, months or years, without an end or as often as you say.

**Invoice now** does it at once and once, whatever the plan says, and **Renewals** on the page of the customer does so together
with services and domains. An invoice that has only such items on it is due after 14 days. The page of an item lists all invoices
that it was on. If it is taken off an invoice, or the invoice is cancelled, it is back at **Not yet**, unless its plan goes on.

### Another due date

A customer may want to pay on the first of the month. **Move the due date** on the page of a service invoices the days from the
next due date to the new one, at their share of the price, and the service moves there as soon as that is paid. The new date is
at most one billing period later. Until then nothing changes, and nothing has changed if you cancel the invoice. To move a
service without a charge, or to an earlier day, edit it and write down another due date.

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
- A credit note takes back the taxes of what it takes back, at the rates of the invoice. Several of them together never take
  back more or less than the invoice charged, to the last cent.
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

A customer can pay an invoice in parts. It is paid when the payments and the credit on it reach what there is to pay: its
total, less credit notes, plus debit notes. Only then are services extended, set up or reactivated.

A payment has a reference, and the same reference of the same payment provider is booked only once, however often it is told.
For money that comes without a payment provider, staff use **Enter a payment** on the page of the invoice. The same rule protects
you from entering one transfer twice. The day of the payment is the day on which the money arrived, which may be before today,
and reports count it there.

**Note a payment** on the page of a customer is for everything else:

- **One transfer for several invoices.** Choose the invoices in the order in which they are to be paid. Each gets what there is
  left to pay for it, until the money is used up. What is left over becomes credit, if you leave that on.
- **Money for no invoice**, such as a payment in advance. It becomes credit, or is only noted.
- **Money paid out**, when you have paid a customer something that belongs to no invoice. It is taken from the credit, or only
  noted.

**Billing → Transactions** has all of it. The page of a transaction says which invoices got what. There you change the day, the
way, the reference, the fee and the note of what staff have entered. Of what a payment provider told, only the note is yours.
The amount is final: **Take out of the books**, and then **Note it again** takes you through the same form once more.

A payment in another currency than that of the account is not booked. It is written down in **Reports → Module calls** as
`booking`, as the money has moved all the same.

### Several invoices at once

Customers with more than one unpaid invoice find **Pay several at once** above their invoices. They choose which, and pay the
sum with one payment, in any way that you offer. Each invoice stays as it is and gets its part. Nothing new is owed: what brings
the invoices together has no number, and neither lists nor reports know it. If one of them is paid in another way meanwhile,
only the rest is asked for, and what arrives too much becomes credit.

Staff can ask for it as well. **Have it paid with others** on the page of an invoice makes a link for the customer, and sends it
by mail if you want. You can switch this off for customers under **Let customers pay several invoices at once** in the settings.
Staff can always do it.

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

You decide how much credit customers can buy: the smallest and the largest amount at once, the balance up to which they can add,
and whether only those with an active order can add any. Amounts are in your default currency and converted for the others. What
a customer has ordered and not paid yet counts towards the balance. Credit that comes from refunds or overpayments is never
refused.

### Kept payment methods

Cards and bank accounts are kept at Stripe and never at wsctl, and only if **Keep payment methods for renewals** is on
there. A customer gives one when paying, or without paying under **Billing → Payment methods** with **Add with Stripe**.
Staff do the same for a customer on the tab **Payment methods** of the customer, on a page of Stripe.

There, a payment method gets a name of its own and an address for its bills, if that is not the one of the account. The end
of a card can be changed after the bank has sent a new one; Stripe learns both. When the bank tells Stripe of a new end
or number by itself, wsctl takes it over. A bank account has no end.

Customers choose which one is charged. Whether they can also remove one is **Let customers remove kept payment methods**
in **Setup → Invoices**. If it is off, only staff can, so that renewals are charged as agreed. Removing one here removes it at
Stripe as well. wsctl charges the preferred one:

- on the day when the invoice is due, or so many days before as **Charge saved payment methods** says,
- and, if it was declined, again so many days after the first try and so often as **Charge again after a decline** says.
  Providers count declined tries and may block a card after too many, so wsctl does not try every day.

It charges what a customer owes: renewals, and invoices that staff wrote. It does not charge the invoice of an order, of a
change of plan or of credit, which the customer pays by themselves or not at all. If a charge is declined, the customer gets
a mail. A payment that the bank wants the customer to confirm counts as declined.

**Tell customers whose card ends this month** sends a mail for each card in its last month, on the day of the month that
you choose, and once more if the bank sends a card that ends later. A card whose last month has passed is removed here and
at Stripe on the first of the next month, unless **Keep cards that have ended** is on.

### The payment provider of a service and of an invoice

A service has the payment provider that the customer chose in the order, and its renewals have it too, if all services on
one invoice agree. It decides what is charged: only a payment method kept at that provider, and nothing for a bank
transfer. If a customer who pays by card has none kept, they get one mail at the first try, which leads to the invoice.
Without a provider, any kept payment method is charged.

Staff change the provider of a service in its form, and that of an unpaid invoice with **Choose the payment provider**.
Customers can pay an invoice through any provider, unless **Let customers choose another payment provider for an
invoice** is off. Then they pay through the one of the invoice.

### Payments that take some days

A bank debit or a transfer is under way for days. Stripe and PayPal tell wsctl when one begins, and the invoice then
shows **Payment under way** for at most 14 days. For a payment that only you know of, staff open the invoice, choose **A
payment is under way** and the day until which they wait for it. In the meantime

- the customer gets no reminders, is not charged and pays no late fee,
- what the invoice is for is neither suspended nor deleted, and
- nobody can begin another payment for it. Staff can still enter what has arrived.

If the provider says that it failed, the customer gets a mail and everything goes on at once. If it has not arrived on the
last day, everything goes on as well, and the log says so. A service that was suspended before runs again only when the money
is there.

### Debts that somebody else collects

**Hand over to collection** takes an invoice out of the automatic work: it is not reminded of, not charged and gets no late
fee. Services that it is for are still suspended and deleted. The customer sees that it is in collection and can still pay
it, and staff find all such invoices with the filter **On hold**.

### Late fee

With **Charge a late fee**, it is a percentage of the total of the invoice, or a fixed amount in your default currency that is
converted for others. To a percentage you can add a minimum, which is in your default currency as well. The fee is added
once, so many days after the invoice was due, to invoices that a customer owes in the sense above. A customer with **Pays no
late fees** is spared. The fee comes with a debit note. If the invoice is cancelled, its credit note takes back the fee as
well.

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
- neither the customer nor the group is marked as **Never suspended for not paying**, nor the service as **Never suspend it
  for not paying**.

All of this is looked at once more at the moment when the panel is asked, in case the payment came in between. As soon as
everything due for the service is paid, it runs again, if **Reactivate after payment** is on. A suspension by staff is only
lifted by staff.

**Delete services that stay unpaid** deletes the account at the panel with all its data, so many days after the **Next due date**. It
only touches services that wsctl suspended for late payment and that are still not paid. It has to be later than the
suspension.

Domains are not suspended. One that is not renewed expires at the registrar. wsctl then shows it as in its grace period
for as many days as its extension says, in which it can still be renewed, and as expired after that.

## Refunds

A payment can be paid back whole or in part with **Pay back**, from the page of the invoice that got it. What no invoice got is
paid back from the page of the transaction. There are three ways:

| Way                          | What happens                                       |
| ---------------------------- | -------------------------------------------------- |
| As credit of the customer    | The amount becomes credit                          |
| Through the payment provider | wsctl asks Stripe or PayPal to send the money back |
| I have already paid it back  | wsctl only notes it, with your reference           |

No more can be paid back than is left of the payment, nor more than the invoice and the credit of the customer hold
together. A refund that you make at Stripe or PayPal itself is booked as well, when they tell wsctl. If the payment was
for several invoices, it comes first from what none of them got, and then from the newest. If the customer has spent the
credit meanwhile, the difference is noted as written off.

Whether the customer gets a mail about it is yours to choose with **Tell the customer by mail**.

What a refund does to the invoice depends on what was paid:

- **Money beyond the invoice** became credit. It is taken from there, and the invoice stays as it is.
- **Money for a paid invoice** takes a credit note over the same amount, which wsctl writes at once with its share of
  the taxes. When nothing is left to pay, the invoice is **Refunded**.
- **Money towards an invoice that is not paid yet** takes none. The invoice is still owed as a whole.

**A refund ends nothing**: the service goes on until you end it.

A payment that was none, such as one that was entered at the wrong invoice or that the bank has called back, is not a refund.
**Take out of the books** on the page of the transaction books it out again, and its invoices are unpaid as they were before. The
time that they were for counts as unpaid, and credit that came of it is taken back. What staff entered by mistake disappears from
the reports of its day. What a payment provider told counts as gone today.

## Disputes and payments taken back

A customer can dispute a payment at their bank or at PayPal. Stripe and PayPal tell wsctl, and **Billing → Disputes** lists each
dispute with where it stands: **To be answered**, **Waiting** for the bank or the customer, **Won** or **Lost**. Staff who get
mails about **Disputed payments** hear of each new one.

- A dispute at Stripe is answered on its page with **Answer**. wsctl fills in what the account says, such as the name, the
  address and what the invoices were for, and staff add the rest: when the service was given, that it was used, and your terms
  for cancelling and refunds. **Save** keeps it at Stripe as a draft. With **Send it to the bank now** it goes to the bank,
  after which it can change no more. Files cannot be attached here; add them at Stripe if you need them.
- **Give up** ends the dispute at Stripe at once: the customer keeps the money.
- A dispute at PayPal is answered at PayPal. Its page leads there.

When a dispute at Stripe is lost, the money has gone back, and wsctl takes the payment out of the books as described above,
with the fee that Stripe kept for the dispute. The invoices are owed again from that day, the time that they were for is unpaid,
and the services follow your rules for unpaid invoices, so they are suspended unless the customer pays again. If part of the
payment went back before, or the customer took back only a part, wsctl leaves the payment as it is and says so on the
dispute; staff decide on the page of the payment. When PayPal decides for the customer, it pays them back with a refund,
which wsctl books as any other.

A bank debit that fails days after Stripe said it was paid, or that the customer has their bank call back, arrives as a dispute
that is lost at once. Banks give no way to answer those.

Who sees disputes, who answers them and who gives them up are three permissions of their own: **Disputes**, **Answer
disputes** and **Give up disputes**.

## Correcting an invoice

A draft or a pro forma invoice can be edited. An invoice cannot, as your customer may have it in their books already. Two
documents correct it, with numbers, a reason, lines, taxes and a PDF, and they are as final as the invoice itself:

- A **credit note** takes back lines, or parts of their amounts. With an unpaid invoice, the customer owes less. With a paid
  one, they get it as credit, from which you can pay it back.
- A **debit note** adds lines. If the invoice was paid already, it is unpaid again for the difference, until the day that you
  choose.

Staff issue both from the invoice, and find all of them under **Billing → Credit and debit notes**. Customers see those of
their invoices. wsctl issues them by itself where something changes an invoice:

| What happens                                                       | The document                              |
| ------------------------------------------------------------------ | ----------------------------------------- |
| Staff cancel an invoice                                            | A credit note over all that is left of it |
| Money for a paid invoice goes back                                 | A credit note over the amount             |
| A service is ended, a domain is not renewed or expires             | A credit note over its unpaid lines       |
| An order is cancelled or marked as fraud, or a plan is not changed | A credit note over what was unpaid for it |
| An account is closed                                               | A credit note over each unpaid invoice    |
| A late fee                                                         | A debit note                              |

Customers get these by mail, with the PDF. For those that staff write, staff choose.

**Cancel invoice**, and a credit note over lines for a service or a domain, ask what becomes of the time that the lines were
for: **Invoice it again**, because otherwise nobody would ever pay for it, or **Give it for free**. What was paid towards a
cancelled invoice becomes credit.

If more than a line is wrong, such as the address or the tax, **Replace with a corrected invoice** does it in one step.
You change what has to be different, and wsctl issues a new invoice with the next number and the address and the taxes
of today, takes the old one back with a credit note, and pays the new one with what was paid for the old one. Services,
orders and quotes belong to the new one from then on.

Only the day until which an invoice can be paid is yours to change without a document: **Give more time to pay** sets a later
one. The invoice keeps the day that it says, and reminders, late fees and suspension go by the later one.

### Copies, parts and one for several

- **Duplicate** writes a draft with the same lines. It sells nothing twice: a line for a service is only a text and an amount
  there.
- **Split** moves chosen lines of a draft to a draft of their own.
- **Merge with others** makes one invoice of several that a customer has not paid. The others are cancelled with credit
  notes. What was paid for them pays the new one, which is due when the first of them was, but not before today. wsctl
  charges a stored card for it by itself only if it would have done so for all of them.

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

An add-on that is ordered later costs its share until the next renewal, and its setup fee. From then on it is on the same
invoice as the service.

## The end of a service

With **Customers can cancel services**, customers end a service by themselves, at once or at the end of the time that is
paid. Staff can do that too with **End the service**. Nothing more is invoiced, and a credit note takes back what is unpaid
for it. Until the end comes, staff can press **Let it go on**. Nothing is paid back for the rest of the time.

When the time comes, the account is deleted at the panel with everything in it.

## Discounts

- **Customer groups** give a percentage off everything that their customers order and renew: products with their options,
  setup fees, add-ons and domains. It is taken off when something is invoiced. Whoever joins a group pays less from the next
  invoice on, and whoever leaves it pays the full price again.
- **Promotions** are codes for an order. They lower the price of products by a percentage or an amount, replace it by a lower
  one, or waive the setup fee. They do not lower add-ons and domains. They can be limited to some days, to a number of
  orders, to one for each customer, to first orders, to products and to cycles.
- With **Also for renewals**, the lower price stays for as many renewals as you say, or for all. After that, the regular
  price of that day is agreed.

Staff see and change the price that was agreed, before the discount of the group. The customer sees what is left of it.

## Customer groups

A group in **Customers → Customer groups** says what holds for all customers in it:

- **Discount**, as above.
- **Never suspended for not paying**: their services are neither suspended nor ended, and they still get their reminders.
- **Each service and domain is renewed with an invoice of its own**. Otherwise everything that is to be renewed on one day is
  on one invoice. A service keeps its add-ons on its invoice.
- **Lines of an invoice that are alike are shown one by one**, as below.
- **Colour**, by which staff recognise its customers in lists and tickets.

All but the discount and the colour can also be switched on for one customer alone.

Whoever has five hosting packages that cost the same reads “5 × Web hosting” on the invoice, in mails and on the PDF. That is
**Group lines that are alike** in the settings. Some customers want to see each line, and so does staff on the page of the invoice.
An invoice that is issued already stays as it is.

A domain extension can have prices for a group, below those for everyone in **Catalog → Domain extensions**. Where a field is
empty, the group pays what everyone pays. A domain keeps the price to renew it that was agreed when it was ordered.

## Several currencies

Each account has one currency, for good once there is an order, an invoice or credit. Products, options and domains have
their own price in each. What has no price in a currency is not offered in it.

The exchange rates are yours to enter. wsctl does not fetch any. They are used for two things: to propose prices that
are missing, and to convert the late fee and the fixed commission, which are in your default currency. If you make
another currency the default, those and the rates are converted, and prices stay.

Reports show each currency by itself.

## Reports

Taxes and the sales of products count when they are paid, and in the period of the payment. A credit note or a debit note
counts on its own day, and only if its invoice was paid. So the numbers of a month that is over stay as they were reported,
and a refund lowers those of the month in which it was given.

## Quotes

Staff write a quote for a customer or for somebody without an account, and send it with a day until which it can be accepted.
Above its lines stands what you propose in your own words, and each line can say more below its description. **Take from
a product** fills in a line with the name, the description and the price of a product. **Notes for the staff** are seen by
nobody else. The quote goes out as a mail with the PDF.

When it is accepted, by the customer or by staff, it becomes an invoice that is due on the same day. For that the recipient
needs an account. Staff decide whether the customer gets a mail about it. With **Ask for a deposit**, it becomes two
invoices: one for the share of the deposit, due at once, and one for the rest, due the given number of days later. Each line
is divided between them, so that both are together what the quote costs, and each has its own taxes, which may differ by a
cent from those of the whole. The quote shows both amounts before it is accepted.

Staff can **Put on hold**, **Mark as not accepted** or **Withdraw** a quote that was sent, and the customer can decline it.
Then nobody can accept it, until it is sent again. One that was accepted cannot change any more.

## Affiliates

With **Affiliate program** on, customers can get a link of their own. When someone orders through it, they earn a
**Commission**: a share of the payment or a fixed amount, for the first payment of each service, or for renewals too if you
allow it for that affiliate. It can be paid out after the **Waiting period**. Staff pay it out, as credit or by
themselves, and note it.
