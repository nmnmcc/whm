---
title: Operating wsctl
description: What wsctl does each day, how to watch, update, back up and restore it, and what to do when something has failed.
order: 11
---

## The daily work

Once a day, from the **Hour of the daily tasks** on, wsctl does this, in this order:

1. follows the [tax rates](billing.md#rates-of-the-european-union) that are published,
2. takes the [exchange rates](billing.md#several-currencies) of the European Central Bank, if **Take the exchange rates
   of the European Central Bank every day** in **Settings → Currencies** is on,
3. asks the registrars what [extensions cost](billing.md#costs-and-margins), and sets the prices whose rule says so,
4. asks the payment providers what they have [sent to your bank](billing.md#transfers-that-your-bank-tells-of),
5. brings the prices of premium names of domains up to date,
6. tells customers of [new prices](billing.md#new-prices-for-what-runs), and puts them into the store on their day,
7. gives services the [plan](billing.md#changing-a-plan) that comes with their renewal, on its first day,
8. adds up what services [have used](billing.md#paying-by-use) in the month that is over, on its first day,
9. issues the invoices for renewals,
10. stops waiting for payments that were promised and did not come,
11. charges kept payment methods, tells whose card ends this month, and removes those that have ended,
12. sends reminders and overdue notices,
13. reminds of quotes that [end soon](billing.md#quotes),
14. adds late fees,
15. cancels invoices on which nothing was paid for long, if you have set that,
16. reminds of services that [end by themselves](billing.md#a-last-day) soon,
17. ends the services whose cancellation is due,
18. ends the services whose [last day](billing.md#a-last-day) has come,
19. lets suspended services run again whose [day](billing.md#suspension-by-staff) has come,
20. suspends services,
21. deletes services, if you have set that,
22. cancels unpaid orders, if you have set that,
23. marks domains as in their grace period, in redemption or expired, and ends their extras that were cancelled,
24. sends the notices about domains that expire or have expired,
25. orders renewals of domains again that were paid and did not happen,
26. tells staff where registrars knew something else of domains,
27. has the domains looked at, those of hosting services and those that are registered: where their names lead, and which
    certificates their websites show, unless **Check domains every day** in **Settings → Automation** is off,
28. asks whether names are free that [customers wait for](billing.md#what-the-search-shows),
29. marks customers as inactive who have nothing running and have not been here for long, if you have set that,
30. has the [tax authorities](billing.md#reverse-charge) asked about the numbers whose last answer is old,
31. asks each server what its running services [use](integrations.md#panels), if **Check servers every minute** in
    **Settings → Automation** is on,
32. compares the [accounts of each server](first-steps.md#customers-you-already-have) with the services here, if its panel can list them,
33. [tests the connections](integrations.md#whether-a-connection-works) that are on,
34. looks whether the [files to download](content.md#files-to-download) are where they should be,
35. tells of [planned work](content.md#mails-about-the-network) that begins in seven days or tomorrow,
36. sends the [follow-ups](mail.md#follow-ups) that are due,
37. tells [affiliates](billing.md#affiliates) once a month what the last one has brought,
38. sends the [statements](billing.md#statement-of-account) that customers want for each month or quarter,
39. writes down the [figures of the month](billing.md#reports) that nobody can tell later,
40. deletes old entries of the log of calls, old deliveries of notifications, old sessions, the mails that came in long
    ago, and what you have set an age for,
41. closes the accounts whose [day](billing.md#closing-an-account) has come and in which nothing runs any more,
42. [erases](security.md#erasing-a-customer) closed accounts on the day that you chose, and inactive and closed ones in which
    nobody has paid for long, if you have set that,
43. removes files that belong to nothing, in every [bucket](#where-files-are-kept) as well,
44. takes up moves of files that stopped,
45. makes a [backup](#backups-by-wsctl), if you have set where they go.

There is no cron job to set up. Every process looks once a minute whether the hour has come, and the work is still done
only once. In the same way it orders the questions to registrars about domains whose turn it is, at any hour. If wsctl
was not running at that hour, it begins as soon as it runs again on that day. After several days without it, the first
daily work does what is left.

The records decide and not the calendar. So it does no harm to have it done twice: **Operations → Automatic tasks**
has the button **Run all tasks**. The trouble of one customer does not stop the others. What has failed is tried again
then, and only what is missing is done.

### The plan

**Operations → Automatic tasks** begins with what will be done in the next days: which invoice is issued, whose card is
charged, who gets a reminder or an overdue notice, which suspended service runs again, and what is suspended, deleted or
cancelled, which is red. Each line has
the day and the hour, the customer, the invoice and the amount. It is as true as the records are now. Once somebody pays,
the reminder and the suspension are gone from it, and an invoice that is not issued yet has no reminders in it. If a card is
kept for an invoice, only the charge is listed, since what comes after it only comes if that fails. The filter shows only
one task, a customer group, only the next run, or the next 14 days.

**Postpone** at the end of a line has wsctl do this later, on the day that you choose or after it. Tick several lines to
postpone them together. The pages of the customer, the invoice and the service then say the new day as well, and customers
see it wherever they are told what comes next. A reminder, a late fee and a charge can also be left out with **Skip once**:
the next reminder comes on its own day, the next charge at the next try, and the late fee not at all. The note is
for the log of the customer.

What can be postponed is what staff decide about: invoices, charges, reminders, late fees, suspensions, deletions,
the cancellation of unpaid invoices and orders, notices about domains, and the erasure of an account. An invoice is
postponed for the whole customer, because everything that is due in the same days stands on one. What a customer has asked
for, such as a cancellation, is changed where it was entered, and so is the day on which a suspended service runs again,
as its customer was told it. You need the same permission for it as for changing the record
itself.

### What was done

**Operations → Automatic tasks → Runs** keeps what was done each time. The bars at the top are the last 30 days: black if all
went well, red if something failed or waits for you, and grey if nothing was done. Each bar and each line of the list leads
to the page of that time.

It has what each task did, for how much and how long it took, and the records: which invoices were issued and reminded
of, which cards were charged, which services were suspended or deleted. What could not be done stands above them with the
reason, and with what became of it since: how often it was tried again, when the last time, and whether it was done then.
**Run again** has the same tasks done once more.

What was done stays for as long as **Settings → Data retention** says for the calls of other systems. Who chooses **Summary of the daily work** in their
profile gets the numbers by mail every day, once the work that began at its hour has ended.

### Each task

**Operations → Automatic tasks → Tasks** has all of them by what they are about: when each does something, for how much it
did the last time, and for how much it will the next time. Those that a rule of yours decides about have a switch. Switched
off, a task does nothing until it is switched on again, and has the rules then that it had before. The switch changes the
settings, so that it needs the same permission, and it is in [their versions](#changing-the-settings). How long accounts are
kept is only changed in the settings.

A task that is opened tells what it will do next and for whom, for how much it was done in each of the last 12 weeks, and
for which records the last times. Nothing is done by looking. **Run task** does this task alone, as after a mistake in a
setting was put right, and shows what comes of it.

### Limits

A rule with a mistake in it, or a payment provider that has not told of any payment for days, can make a task do too much:
suspend everybody in one night. **Settings → Automation** has a **Limit per run** for suspending, deleting, erasing accounts,
and cancelling invoices and orders. If there is more to do than that, none of it is done. The task waits for your approval, the page
**Operations → Status → Health** says so, and so does the summary by mail. Look at the records on the page of the task. If they are right,
**Run task** does it for all of them. **Run all tasks** keeps to the limits.

Only one daily work is under way at a time, so nobody is reminded or charged twice. What is ordered meanwhile waits for its
turn. If wsctl is stopped in the middle, the page says **Interrupted**, and the work goes on once wsctl runs again, unless it
was begun on the command line.

Programs do the same through the [API](api.md): `GET /api/staff/daily-schedule`, `GET /api/staff/daily-tasks`, `GET /api/staff/daily-tasks/remind` and
`POST /api/staff/daily-work` with `{"tasks":["remind"]}`. On the machine there is a [command](#the-daily-work-by-hand).

If the work has not been done two hours after its time, [the first page of the staff](#what-waits) says so. Nothing is invoiced then, so look
whether wsctl was running.

[Billing](billing.md) has the rules for each step.

## What is done every minute

Tickets do not wait for the daily work. Once a minute wsctl follows your [rules for
tickets](support.md#tickets-left-waiting), does what [was planned](support.md#planning-something), and
[closes](support.md#silent-tickets) those in which nobody answers any more.

It also looks whether it is time to ask the servers what services use that are [paid for by
that](integrations.md#what-services-use), which is every four hours, and publishes the [changes of
products](billing.md#changes-of-a-product) whose time has come.

## Work in the background

Mails, calls to panels and registrars, charges, and what [plugins](plugins.md#hearing-of-what-happens) do about what
happens are jobs in the database. Each process of wsctl does them beside the requests. A job that fails is tried 8 times
within about three hours. Then it is on **Operations → Status → Health** under **Failed work**, and among [what
waits](#what-waits) for those who may see it.

Each entry has a page of its own: every time that it was tried, how long that took and why it failed, what was to be done,
what the other system answered last, and the way to where that system is set up. **Operations → Records → Module calls** has
all questions and answers. If something went wrong in wsctl itself, the cause is in [the log](#watching-it), in a line with
`message="A job was given up"` and the ID of the entry as `failure`. Then

- press **Try again** once the cause is gone, such as a full server or a wrong password, or **Try all again** in the list after
  a system was away for a while. What was tried before stays with it, should it fail once more.
- or press **Dismiss** if you did it by hand or it is not needed any more.

For a service that could not be set up, both ask a little more:

- **Try again** shows how its invoice, its order and the server are now, and takes another server, package, domain, user name or
  password. Without **Notify the customer by mail**, the mail about the new service stays away.
- **Dismiss** leaves the service **Pending**. **Active** is for an account that you made at the panel by hand: say its user
  name, its domain and until when it is paid. wsctl keeps with the service what the panel knows to be its account, and creates
  none. If nothing is to come of the order, cancel it on its own page, which also pays back what was paid.

Such a service says so on its own page as well, and in **Sales → Services** under **Set-up failed**:

- **Attempts** has the last answers of its panel, with the server that was asked and how long that took.
- **Set up** and **Mark as set up** are the same two forms.
- **Test connection** says whether wsctl gets into the server now. What else has failed there is listed below it, and is
  done again together.

An entry that is not touched stays for as many days as **Settings → Data retention** says for the calls of other systems. Money that a payment provider told
of and that [could not be booked](integrations.md#payment-providers) stays until somebody has decided about it.

## What waits

**Workbench → To do** is the first page of the staff. It lists everything that somebody has to do something about:

- tickets in which the customer has written last,
- orders that somebody has to look at,
- services whose order is accepted and that have to be set up by hand,
- payouts to their bank account and cancellations that customers ask for, and disputes that the bank wants to have answered,
- quotes about which a customer has written, as long as nobody has answered,
- [permissions that a colleague asks for](security.md#asking-for-a-permission),
- invoices that are late, as one entry for each colleague who looks after some,
- domains of which the registrar says something else, to-dos that are not done, and [work that has failed](#work-in-the-background).

What is due first comes first, and then what waits longest. An entry comes by itself, and goes once the thing is done, so
nobody has to put anything into the list. It leads to the page on which it is done. Above the list each kind has a view of its
own with how many there are, and disputes, requests of colleagues, failed work and what registrars say have one only while there are some. The list
renews itself while it is open, and the number beside **Workbench** is what waits for you.

In a window that has room for it, **List with preview** at the top of the page puts the page of an entry beside the list, so that
you can do what is to be done without leaving it. `J` and `K` or the arrow keys go through the list, and **Open** leads to the
page itself. Once something is done it leaves the list, and stays beside it until you go on. wsctl remembers the choice for you
on every device. On a phone each entry opens its own page.

At first the list has what you look after and what nobody does. **Assigned to** shows that of a colleague, or of everyone.
Everyone gets only what their role may see. Whoever may change administrators can also take kinds off the list for a role, in
**Settings → Roles** on the page of a role, under **Workbench**, so that a colleague in support begins with what support needs.
They still find all of it on its own page.

Select entries to give them to a colleague who may see them, or to set a day until which they have to be done. For that you need the
permission to do the work yourself, except for to-dos. The day moves an invoice or a to-do to another day, but not the moment until
which a bank waits for an answer. Only a ticket or a to-do tells the colleague by mail. **Mark as done** takes to-dos off the list,
and **Undo** in the message below puts them back. Their own view has [more of each](#to-dos).

**Done** lists what the staff did on a day, from the activity log. Programs have the same in the [API](api.md):
`GET /api/staff/queue` and `GET /api/staff/queue/done`.

### Saved views

**Save current view** beside the views of a list keeps it under a name as you have narrowed it down. What waits, customers, orders,
services, invoices, tickets, projects and their tasks have such views. In the form you give the view a name, change its conditions and add others, and
see how many entries it has. The order of the list is kept as well. **Edit view** changes the one that is open.

A view is yours alone unless you may change settings: then you can also make one for everybody with a role, or for all staff. Everyone
finds in it what their role may see, no more. **Mine and unassigned** means the work of whoever looks at it.

Turn on **Mail me about new matches** to hear of what comes into a view. wsctl looks once an hour and writes one mail with the names
of what is new, and none while there is nothing. What is in the view when you turn it on is not new. wsctl counts the entries
of a view up to 1,000, and looks for new ones among the 1,000 that were made last.

### To-dos

The view **To-do list** has all that is to be done with who does it, how many of its steps are done, and who wrote it down. Tick a
to-do in front of its name once it is done. **Status** shows those that are done, where taking the tick away brings one back.

**New to-do** needs no more than a title. It is yours unless you choose somebody else, who gets a mail, or nobody. In **Related to**
you find what it is about by a name or a number: a customer, a service, a domain, an invoice, an order, a quote, a ticket, a project,
a payment or a server. **New to-do** in the menu on the page of a customer, a service or a ticket fills that in. Whoever may not see
such records finds the to-do only if it was given to them, and does not learn what it is about.

The page of a to-do has its steps, which you tick one by one, and what was done with it by whom. What was done is also in the history
of the record that it is about. wsctl adds what it cannot do about a domain itself, with **System** as its source, and marks it as
done once the domain says so.

### What you are told

The bell at the top of every page opens your notifications, and the number at it says how many are new. Whoever opens them has
read them. Those that were new have a red square until you close the window, and all stay for two weeks.

- **Mentions** are the notes and messages in which a colleague has named you with an `@` before your name. You get a mail about
  each as well. Colleagues do not see that you have read what they wrote.
- **Watched** is what others did to the records that you watch. **Watch** is in the menu on the page of a customer, a service, a
  domain, an order, an invoice, a quote, a ticket and a project. Whoever watches a customer is told of all that they have. What was
  done before you began to watch is not in it. Whoever watches a [ticket](support.md#watching-a-ticket) or a
  [project](projects.md) gets mails about it as well.
- **System** says how the daily work went, to whoever may read the logs, and that a [newer release](#updates) of wsctl is out, to
  whoever may do everything. It also says that a colleague [who has lost the second step](security.md#a-second-step-that-is-lost)
  waits, to whoever may let them in.

You are told nothing about records that you may not see. **Notification settings** leads to your profile, where you choose
what you get mails about.

### Who is online

Below the list stands which colleagues are online, each with the way to what they look after. The view **Customers online** in
**Customers → Customers** has the customers. Someone is online if they asked for a page in the last 15 minutes. wsctl writes down when a session was last
used, to about five minutes, and nothing about what they looked at.

### How the business goes

**Reports** has everything that can be counted, about money, about customers and sales, and about operations and support, and says
beside each report what it comes to in its usual period. Amounts in several currencies are added up there at the exchange rates of now, in your
default currency. Everyone finds only the reports that their role may see. [What each of them counts](billing.md#reports) is with
billing.

## Finding things

The field **Search everything** stands in the bar at the top of every page of the staff, and in a narrow window it is the
magnifying glass there. The key `/` opens it, and so does Ctrl+K, or ⌘K on a Mac. It shows what it finds while you type,
the arrows choose, and Enter opens. It knows

- customers and their contacts by name, company, e-mail address, phone or tax number,
- services by domain, user name or IP address, and domains by name,
- invoices, orders, quotes and tickets by number, quotes and tickets also by subject and by the name of who has no account,
- payments and disputes by the number that the payment provider gave them, and stored cards by their last four digits,
- and the pages of the staff by their names.

Parts of words are enough, and capitals and accents do not matter. Everyone finds only what their role may see, and tickets
only of their departments. Whoever may see customers also finds what a customer has by the customer: a name brings the services,
domains, invoices, orders, quotes, tickets, projects and disputes of whoever is called that, after all that says the name itself.

**Show all results** leads to one list of everything, with what fits best first, and so does Enter as long as nothing is chosen.
It says whose each thing is, how it stands, when something was last done with it, and how much it is about. Above it each kind
has a view of its own with the number of results, of which no more than 1,000 are counted.

## Making something

**New** in the bar at the top leads from every page to what you make every day: customers, orders, invoices, quotes, tickets, to-dos,
events and notes. Below stands what is there already and is only entered: a payment that came in, work or anything else to be billed, a service,
or a domain. On the
pages of a customer all of it is for that customer. Elsewhere you are asked for whom it is. The keys beside the names lead there too,
one after the other, such as `N` and then `T` for a ticket. `Ctrl+/`, or `⌘/` on a Mac, lists all keys.

In every list `J` and `K` lead to the next row and the one before, `X` selects a row, and with the shift key all rows from the one that you
selected last. `A` gives what is selected to a colleague, in **To do** and in the table of tickets. What was done and can be undone tells so
for some seconds, and `Z` undoes it.

## Changing the settings

What you **Save** on a page of rules, such as **Settings → Invoices**, waits in the **Draft**, which all administrators share.
Nothing of it holds yet: customers see the pages as they were, and the daily work goes by the rules as they were. The first
page of **Settings** and every page of rules say how much waits, and **Publish** there leads to the draft. It has a line for
each rule: where it is set, what it is **Before** and **After**, who wanted it so and when. **Undo** takes one out, and
**Discard** all of them. The rules with a tick are published together:

- A rule that does not fit another, such as services that would be terminated before they are suspended, is an error. It cannot
  be published until one of both is changed, and the others can.
- The rules of **Sign-in and security**, **Search, statistics, scripts** and **Data retention** have no tick at first. Whoever
  publishes them needs full access and [shows again who they are](security.md#before-what-weighs-much).

**Search settings** finds a rule by its name, wherever it is set. The first page of **Settings** then lists what was found with the
value, what it was **Before** if the draft has another, and the page where it is set. A switch, a choice or a number can be
changed in that list, and **Save** puts all that you changed into the draft. What takes more, such as a text in several
languages, is changed on its page, to which the name leads. Below the rules stand the other pages and the mail templates whose name
has what you look for.

Each time a **Version** of all rules is kept, with its day, whoever published it, and your **Note** on what it is about. The page
**Versions** shows for each what it changed and how it differs from what holds now. **Restore** has some or all of that as it
was, which makes a new version and leaves the old ones as they are. It changes the rules and nothing that was done by them: a mail
that has gone out and a service that was terminated stay so. **Undo** in the message after you published does the same for what
has just been changed.

Some of what is under **Settings** is no rule but a list, such as currencies, tax rules, departments, mail accounts, roles and
page texts, and the files of the look. That holds as soon as it is saved, and is in no version. The numbers of documents hold
at once as well, and are in a version. So does what the first steps
ask for, and what [another program](api.md) saves, which makes a version as well.

## What the staff plan

The other pages of **Workbench** are for the staff themselves. Everyone who can sign in as staff has them:

- **[Calendar](#calendar)** has the events that you write down, and what else happens or has to be done on a day.
- **[Notes](#notes)** are what you write down for yourself, for a role or for everyone.

### Calendar

**Workbench → Calendar** shows a month or a week. Beside the month stands everything that the chosen day has. What is
shown is up to you, by the ticks beside it:

- **Events** that the staff write down, and [planned work](content.md#network-status) at the servers.
- **To-dos and deadlines**: what [waits for you](#what-waits) and has to be done by a day. Invoices that are late are not
  there, as they are in the queue by customer.
- **Automatic tasks**: what the [daily work](#the-daily-work) has done on a day, and what it will do in the next 14 days. That is
  told by what is known now, so it changes as customers pay and order.
- **Renewals and expiry** of services and domains. They are only there once you tick them, and only for who may see services.

An **event** takes a day or several, with times or without, and can come again from every day to every year. What begins on the 31st
begins on the last day of a shorter month. The times are on the clocks of the operator, and all staff see and change the same
events. In a week you drag an event to another day or time, and can take that back for a moment. One that comes again is changed
in its form, with all of its repetitions.

An event at a server can be **published under "Network status"**, if you may change issues. It is planned work from then on: customers
read of it, get a mail if you say so, and it is changed on its page under **Operations → Network issues**. In the calendar it stays where it
was.

Other calendar programs, on a phone say, get the calendar at your **iCal address**, which **Show** makes under **Subscribe**
beside the month. It has the events, the planned work and what waits for you by a day, from a month ago to a year ahead. Whoever has the
address reads that without signing in, so give it to nobody. **Revoke address** ends it, and the next one is another.

The address answers only in the [networks from which staff get in](security.md#how-long-and-where). If you have entered some, a
calendar service that fetches it from its own servers gets nothing. A program on a computer or phone in one of these networks does.

### Notes

**New note** in **Workbench → Notes** takes a title and a text in Markdown, with lists and tables. Under **Readable by** you
choose who reads it: only you, one role, or all staff. With **Editable by its readers** they can change its title and text as well, and
tick its boxes. Who reads a note, what it is about, whether it is pinned and when it is deleted is only decided by whoever wrote it, and
by whoever may do everything. These can always read and change it. Notes that a colleague wrote for themselves are in nobody else's list:
those who may do everything find them by that colleague's name under **Author**. The log says nothing of them.

- **About** names a customer, a service, a server or another record. The note is then on the page of that record too, for all who
  may read the note. The menus of customers, services and tickets have **New note** as well, which fills this in.
- A line that begins with `- [ ]` has a box. You tick it where you read the note, and the list says how many are ticked. The arrow
  beside such a line makes a [to-do](#to-dos) of it.
- **Pin** puts a note before all others.
- Each time that the title or the text is saved, a version is kept, with its time and who saved it. **Compare** shows what it changed, and
  **Restore** puts what it said into the form. To tick a box makes no version. Whoever may change the note sees its versions, also those
  from before it was shared. Whoever may only read it sees what it says now.

## Watching it

**Operations → Status → Health** is the page to open first. It says what is not well, with the way to where you see
more: a server does not [answer](content.md#how-the-servers-are), the daily work did not run, jobs wait, no mail server
is set up, mails did not leave or [came back](mail.md#mails-that-come-back), work was given up, a panel, registrar or
payment provider does not answer, nobody has told for two days [what a service
uses](integrations.md#what-services-use) that is paid for by that, a notification does not arrive, an [API key](api.md#a-key) ends within a week or has
ended, a [key or password](integrations.md#a-key-that-ends) at another service ends within two weeks or has ended, something is in test mode, a task of the daily work has more to do than its
[limit](#limits), wsctl has not made a [backup](#backups-by-wsctl) for more than 26 hours although you
have set where they go, or somebody who may do everything signs in with a password alone. It also looks at what wsctl
stands on:

- less than a tenth of the disk is free that has `WSCTL_DATA_DIR`,
- the mail server in `WSCTL_SMTP_HOST` does not let wsctl in,
- a domain that mails come from has no record for SPF or DMARC in its DNS,
- `WSCTL_TRUSTED_PROXIES` does not name the web server in front, so that a few failed sign-ins lock everybody out,
- the clocks of wsctl and its database are a minute or more apart, which makes codes for signing in and links wrong. Let both
  machines take their time from the network.

What others have to be asked for, which are the mail server and the DNS, is asked at most every five minutes, and only when
somebody looks. wsctl cannot see whether your mails are signed with DKIM, as only a mail says where its key is.

The page has three lists:

- **Failed work** is what wsctl [has given up](#work-in-the-background).
- **Connected systems** has every server and panel, registrar, payment provider and mail server, and whatever else wsctl
  speaks to: how it is now, when it was heard of last and how long its answer took. The bars are the half hours of the last
  day: black if it answered, red if it did not at least once, and grey if wsctl had nothing to ask it. Servers are asked
  every minute, and the others whenever there is something to do there. **Check again** asks all of them at once.
- **This installation** has what wsctl looks at in itself, what is wrong first, and then the versions of wsctl and PostgreSQL,
  how large the database and the attachments are, how much of the disk is free, when the daily work ended the last time, when
  wsctl made its last backup, and when it was last [updated](#updates) and from which version. wsctl cannot know of the backups
  that you make [by hand](#backups-by-hand).

Whoever may do everything also sees there when a [newer release](#updates) is out. **Copy as JSON** and **Download (JSON)**
hand on what is found and measured, for example to somebody who helps you. It has the names of your servers, your mail server,
your domains, your notifications and the API keys that end in it, with those of their owners, but no secrets and nothing of
your customers. It also tells where you are weak, such as how many administrators sign in with a password alone, so do not put
it where everybody reads it.

**`/healthz`** answers 200 when the database can be reached and the tables are there, and 503 otherwise. It does not tell
whether mails leave or panels answer.

**The log** goes to the standard output, so that systemd keeps it: `journalctl -u wsctl`. Outside of a terminal each
event is one line of names and values:

```text
timestamp=2026-12-20T13:43:49.553Z level=INFO fiber=#190 message="Sent HTTP response" http.span=6ms http.method=GET http.url=/healthz http.status=200
```

Addresses are there without what is behind the question mark. `--log-level` after `serve` changes how much is written.

**Operations → Records** has everything that happened in one list, the latest first: what people and wsctl did (**Activity
log**), what other systems were asked (**Module calls**), which mails were sent (**Sent mails**), and
[which came in](mail.md#what-became-of-a-mail) (**Received mails**), which work was given up (**Failed work**), and at what
wsctl itself has failed (**Errors of wsctl**). You can search all of them at once, or only one, and leave out what went
well or what is of other days.

**What belongs together** is on the page of each entry, below **From the same cause**. When a customer pays, wsctl books the
payment, asks the panel for an account and sends a mail, perhaps minutes later, if the panel did not answer at first.
Whoever opens one of these entries finds the others: from a mail to the payment that led to it, and from a call that failed
to whoever ordered what it was for. Each record that the daily work deals with is a cause of its own.

**What happened to one record**, such as a service whose panel did not create it, is in all of these under its ID. What
happened to an invoice is also among what happened to the services and domains on it.
[The API](api.md) has it as one list, the latest first: `GET /api/staff/history/Service/<ID>` says who did what with the
service, what its panel was asked, which mails went out about it, and which work for it was given up. It
answers the same for a `Customer`, `Domain`, `Invoice`, `Order`, `Quote`, `Ticket`, `Project`, `Payment` or `Server`. With
`?only=deeds` it leaves out what other systems were asked, as the page of a service does.
`GET /api/staff/timeline` has everything of everyone, by days or by words, and `GET /api/staff/timeline/<ID>` one entry
with all that it says, such as what a panel has answered, and what else has the same cause. Whoever may not read the logs
gets from a history only what was done, as far as they may see such things. That a mail was sent, with its subject, is
there only for whoever may read that mail.

**A code** such as `4f2a1b3c` is what people see when wsctl itself fails. Enter it in the search at the top of the pages: it
leads to the page of that error, which says at which page or call it was, for which customer, with which browser and in
which version of wsctl, how often the same has happened there and to how many customers, and what else belongs to it.
**Copy** has all that you need to report it. The cause is only in the journal, as it can name anything:
`journalctl -u wsctl --grep=code=4f2a1b3c`.

**[Notifications](notifications.md)** tell a program, a chat or an address of failed payments and whatever else you want to
know of at once.

**OpenTelemetry**: with the [variables for it](configuration.md#watching-it), wsctl sends traces, metrics and its log to
a collector, over HTTP and in protobuf. These metrics are its own:

| Metric                         | What it tells                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------ |
| `http.server.request.duration` | How long requests take, by method and status                                               |
| `wsctl.job.duration`           | How long jobs take, by kind and by whether they were done, will be tried again or given up |
| `wsctl.call.duration`          | How long panels, registrars and payment providers take, by host and whether they answered  |
| `wsctl.answers`                | How many answers were made, and how many could be given again                              |
| `wsctl.change.checks`          | How often the database was asked what has changed                                          |

Queries are sent without their values. The addresses of visitors and the IDs of records are sent, so the collector holds
personal data.

An alarm is worth having for three things: `/healthz`, jobs that were given up, and a day without the line of the daily work.

## On the command line

### How it is

`status` tells which version runs and from which commit, the version of PostgreSQL, whether the tables are up to date,
when the daily work ended the last time, how many jobs wait, and what **Operations → Status → Health** finds:

```bash
sudo -u wsctl bash -c 'set -a; . /etc/wsctl/wsctl.env; cd /opt/wsctl; exec node src/main.ts status'
```

`doctor` tells what wsctl [needs to run](installation.md#check-it), and if it has all of that, the same findings. Neither
changes anything, so both can be run at any time. With `--json` they answer in JSON on the standard output, and whatever
else there is to say goes to the standard error:

- `status --json` has `program` with the versions, `migrations` with the number of those that are `applied` and the names of
  those that are `pending`, or `unknown` as a newer version made them, and, if there are neither, `findings`, `fine` and
  `vitals` as the page has them.
- `doctor --json` has `checks`, a list of what was looked at, each with its `name`, whether it is `ok`, and what it `says`.

### The daily work by hand

`work` does the daily work at once. With the names of tasks it does only those, and with `--dry-run` it does nothing and
lists what it would do, and for whom:

```bash
sudo -u wsctl bash -c 'set -a; . /etc/wsctl/wsctl.env; cd /opt/wsctl; exec node src/main.ts work remind --dry-run'
```

```text
remind: Send reminders and overdue notices (2)
  2026-0131 (Lena Fischer)
  2026-0140 (Yuki Tanaka)
```

With [Docker](installation.md#with-docker), that is `docker compose exec wsctl wsctl work remind --dry-run`.

`work --help` has the names of all tasks. While wsctl does the daily work by itself, the command is refused with the
code 65. Mails, and calls to panels and registrars, are only ordered by it as they are by the page, so wsctl has to run
for them to happen. What the command has done is in **Operations → Automatic tasks → Runs** as well.

With `--json` it answers in JSON on the standard output. `work --json` has `run`, with how much was `done` and how much has
`failed`, and `counts` with the same for each task and with how many milliseconds it `took`. `work --dry-run --json` has
`due`, a list with the `count` of each `task` and the first 50 of its `subjects`.

### Moving in

`import` takes over the customers of another system, with all that belongs to them, from CSV files. [From another
system](moving-in.md) says how.

### How commands end

A command that cannot do its work says why in a line, or in one line for each thing that is missing, and ends with a code:

| Code | Meaning                                                                                                                  |
| ---- | ------------------------------------------------------------------------------------------------------------------------ |
| 0    | It was done. For `status` and `doctor`: all is well                                                                      |
| 1    | wsctl runs, but there is something to look at. For `work`: something has failed. For `import`: something is refused      |
| 64   | The command was typed wrong                                                                                              |
| 65   | It is not possible, such as `rollback` without an update before, or `recover` with an unknown address                    |
| 69   | The database does not answer, or something else listens on the port. It may help to try again later                      |
| 70   | wsctl has made a mistake, or an update failed. `--log-level debug` shows where. `serve` writes it into the log by itself |
| 78   | Something is missing or set up wrong. For `status`: the tables are not up to date                                        |
| 130  | It was stopped                                                                                                           |

`receive` has [codes of its own](mail.md#from-the-mail-server) for mail servers.

## Exports

**Reports → Exports** puts together tables for a spreadsheet: of customers, services, domains and orders, of invoices, their
lines, credit and debit notes, payments and refunds, and of quotes, billable items and commissions of affiliates. An export has a name, the columns that you choose and up to five filters. It is kept, and its file has what is
there on the day it is downloaded. **Order in the file** says which column comes first: drag them, or use the arrow keys on
the grip. **Preview** shows the first rows while you choose, and how many there are. Each filter asks one column for a text that it
contains, a value that it is, a number or an amount that it reaches or does not exceed, or a day on or after, or on or before,
which it falls. An amount is compared in whole units of the currency of its row. A row is in the file when it passes all filters.

Drafts and pro forma invoices are no invoices yet, so that a file of invoices leaves them out and no sum contains them. For a
file of drafts, filter by **Status**, and for one of pro forma invoices by **Pro forma invoice**. **Total** is what an
invoice was written for, **Credit and debit notes** what changed about that since, and **Balance due** what is still to be paid.
In a file of credit and debit notes, the amounts of credit notes are negative, so that they add up with the invoices of the same
days. A file of lines has those of debit notes as well, and what credit notes took back of each. There is no export of tickets,
as not everybody [sees all of them](support.md).

The file is written for the spreadsheet of whoever downloads it: in their language, with their decimal sign, and with a
semicolon between the fields where the decimal sign is a comma. Days are written as 2026-12-31, which every spreadsheet reads
as a date, and amounts without their currency, which has a column of its own. The file is UTF-8 with the mark by which Excel
knows it. A text that a spreadsheet would take for a formula begins with an apostrophe.

Saving, changing and removing an export are in the **Activity log**. Downloading it is not. Who may not see the records of a
kind, such as invoices without **See** of billing, finds no exports of it. Making, changing and removing one needs **Change** of
that part, and the books belong to billing too.

## Reports by email

**Send regularly** above the reports, a report or an export has them go out by themselves: every day, on a day of the week, on
a day of each month, or on the first day of each quarter, at an hour of your time zone. One mail can have any number of
reports and exports. It says what each comes to, such as the net income of last month, and has a CSV file of each. A report is about the
time that you choose, which is the time since the last mail at first: yesterday, the last 7 days, the last month or the last quarter. An export has
what is there at that moment.

The mail goes to colleagues, and to any other addresses, such as that of your accountant. Staff find links to the reports in
it, and the others only figures and files. The files are written in the language of your settings and for the spreadsheets of
your country. All files of one mail together have up to 10 MB. What would be more is left out, and the mail says so.

Below the reports, **Sent regularly** lists all of it, with when it goes out next and when it did last. There you change it,
send it now, or pause it. What would have gone out in a pause is not sent afterwards, and what was due several times while
wsctl did not run goes out once.

Whoever sets it up needs **Change** of the settings, and must be allowed to see every report and every record that goes out. The same
is true of each colleague who gets it. Whose role no longer has one of them gets no more of these mails, which the list says beside
their name. **Operations → Records → Sent mails** has each of them without its figures and files. An export that goes out regularly cannot be deleted.

## Books for your accountant

**Reports → Books** has every month with its entries, each with its postings, and writes them as files that accountants import. **Settings →
Books** says first which account of your chart of accounts each kind of money goes to: what customers owe and what they
have paid in advance, credit that you give away, revenue for each tax rate, and, if you like, for a rate in one country, revenue without tax and under reverse
charge, the tax, where the money of each payment provider arrives, money that staff entered under another name or only
noted, and the fees that providers keep. All accounts have the same number of digits.

An invoice whose tax rate has no account cannot be booked, and wsctl does not guess. Its month says **Account missing**, with the rate, the
country of the buyer, and **Set account**, which takes the number there and then. Until then the month has no files and cannot be handed over.

A rate can have an account for each country, such as one for 21 % in Belgium and one for 21 % in the Netherlands, as the
one-stop shop of the European Union wants them apart. It gets what is charged to buyers of that country at that rate, and the account
for **Everywhere** gets the rest.

Once a month is over, press **Mark … entries as handed over**, and give your accountant the files of this handover, which have
exactly these entries. wsctl knows from then on what the accountant has. What comes into that month later, such as a transfer that arrived on the 31st
and was entered on the 2nd, shows as **Later entries**: the month then has a file of these entries alone, so that nothing is booked
twice. Mark them as handed over in the same way. The files of each handover can be had again at any time, with the same entries and
the same accounts, even if you have changed the accounts since. **Undo handover** in its menu takes back one that was a mistake. Marking and
undoing need **Change** of billing.

**Custom period** writes the files of any other days, such as a quarter.

The postings come from the same entries as the statements of account, so the two agree:

- An invoice or a debit note moves what it charges to what customers owe, from its revenue, its tax, and what it does not
  tax, on the day on which it is issued. A credit note moves it back on its own day. What an invoice sells of credit is no
  revenue. Drafts and pro forma invoices are in no books.
- Money moves from where it arrived to what customers owe, as far as invoices got it, to their credit, as far as it became
  credit, and to the account of noted money for the rest. A fee moves from where the money arrived to the fees.
- Credit that pays an invoice, or that an invoice gives back, moves between what customers owe and their credit. Credit
  that you give or take moves between that and the account for credit given.

Each month has two files:

- **Journal**, a CSV file as the exports are written: day, document, description, debit account, credit account, amount and
  currency, one posting in each row and in every currency. Programs for accounting import it with a mapping of the columns.
- **DATEV**, a batch of postings (_Buchungsstapel_) in the format that DATEV publishes for its import of CSV files, with the
  consultant and client numbers and the first month of your fiscal year from **Settings → Books**. Its revenue accounts take
  the tax out by themselves, so they get revenue with its tax, and no tax account. Revenue on an account for another country of
  the European Union has that country and its rate in the fields that DATEV has for them, and revenue under reverse charge the VAT number
  of the buyer. It has the days of one fiscal year,
  only what is booked in euros, as DATEV would need the rate of each day for other currencies, and no document with two
  taxes, which one account cannot take out. The month lists all that it lacks, with the reason. The [API](api.md) says so too, with what the
  documents in it come to together. Book the rest by hand. Its texts are German, and its signs those of Windows-1252, which DATEV reads
  by default. All customers share the account of what they owe, as wsctl does not number them as debtors.

No other format is written.

## Where files are kept

Files of tickets and of projects, attachments of mails, files to download, pictures, files of accounts, pictures of
staff, and the logos and fonts of the look lie on the machine in `WSCTL_DATA_DIR`, until you choose a bucket for them on
**Settings → File storage**. Any object store that speaks the API of Amazon S3 will do: S3 itself, MinIO, Ceph,
Backblaze B2, Cloudflare R2, Wasabi and others. wsctl signs its requests as AWS describes it for Signature Version 4,
and sends files larger than 8 MiB in parts.

A bucket needs the address of the service, its region (most services without regions take `us-east-1`), the name of the
bucket, and keys that may write, read, list and delete there. Most services other than AWS want **Bucket in the path**.
With a **Name prefix** such as `wsctl/`, the bucket can hold other things too. The bucket and the prefix stay as they
are once saved, since the files are there. Before wsctl saves a bucket, it writes a file there, reads it back, lists the
bucket and removes the file. The secret key is [sealed with your key](configuration.md#the-secret-key). All of this
needs a role with **Everything**.

Each kind of file has one home: this server or a bucket. New files go there at once. Those that lie elsewhere follow in
the background, twenty at a time. Each is copied first, then its record says where it is, and only then is the old copy
removed, so a move that breaks off loses nothing. The page counts for each kind what is still to move. A file that
cannot be moved is tried again like all [work in the background](#work-in-the-background), and is then in **Operations →
Status → Health**. **Move again** on the page, or the next daily work, goes on from where it stopped.

Let wsctl have the bucket, or at least its name prefix, to itself. The daily work removes what nobody refers to there
after a day, among the names that wsctl gives, which look like `0190a9b8-6c1e-7f3a-9d2b-4e5f60718293`. Other names it
leaves alone. A bucket can only be removed when no file lies in it and no kind goes into it.

With every kind in a bucket, processes on [several machines](#several-processes) need no directory that they share.

## Backups

Three things belong together:

1. **The database.** It has everything but the files.
2. **The directory `attachments` in `WSCTL_DATA_DIR`**, with the files of tickets and projects, attachments of mails, the files that customers
   can download, pictures, and the logos and fonts of the look. Files in [buckets](#where-files-are-kept) are not there:
   keep copies of them as the service allows, many keep versions of what is changed or deleted.
3. **The secret key.** Keep it somewhere else than the other two, since with all three one can read the passwords of your
   panels.

### Backups by wsctl

On **Operations → Status → Backups**, wsctl makes a backup of the first two once a day, after the daily work, and sends
it to a server by SFTP or into a bucket of the [file storage](#where-files-are-kept). **Settings** on that page says
where they go. Before wsctl saves it, it writes a file there, reads it, lists it and removes it again, and **Test**
does the same without saving. wsctl keeps each backup for as many days as you choose, and the newest in any
case. **Back up now** makes one at once. Only administrators who may do everything see the page. Each backup there has a
button to download it, and each download is in the activity log.

A backup is made in four steps: the export of the database, the connection to the place, writing, and verification.
For the last one, wsctl reads the whole backup again from where it lies and compares it with what it has written. Only
then does the page call it verified. A copy that differs is removed. If a step fails, the page says which one, what the
other side answered, how much was written until then, and how often it has failed since the last good backup. What is
known of a backup, also of one that failed, stays in the list for as many days as the backups do.

A backup is one tar archive, named after the moment at which it was made, such as `wsctl-20261221T030000Z.tar`:

- `database.dump` is the whole database as `pg_dump --format=custom --no-owner` writes it. It holds everything: customers,
  invoices, tickets, the hashes of passwords, and the secrets that wsctl keeps sealed, such as the passwords of panels and
  the keys of payment providers and buckets.
- `attachments/` holds the files that lie on this server. Files in buckets are not in it.

It does not hold the [secret key](configuration.md#the-secret-key). Without the key, the sealed secrets in a backup cannot be read; with the key and a backup,
anybody can read them. So keep the key elsewhere, and guard the backups as you guard the server.

wsctl has [`pg_dump`](installation.md#what-you-need) make the dump. It gets the password of the database in its environment, where other users of the machine cannot see it.

For SFTP, wsctl signs in with a key of its own. **Create key** shows the line that goes into `~/.ssh/authorized_keys` of
the user on that server. Enter the fingerprint of the server as `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` shows
it there, so that the backups reach no other server. The folder has to exist. In a bucket, backups lie under `backups/`
after the name prefix of the bucket, apart from the files of wsctl. That bucket cannot be removed while backups go
there.

A backup that fails is tried again like all [work in the background](#work-in-the-background), and is then in
**Operations → Status → Health**. Until it is whole, it is called `wsctl-unfinished.tar` on an SFTP server. If the
connection breaks off, that file can stay there, and the next backup replaces it. The old backups are removed after a
new one is made. If that fails, it is tried again by itself, without another backup.

### Backups by hand

Without wsctl, or more often than once a day, as root. With `umask 077` nobody else on the machine can read them:

```bash
umask 077
sudo -u postgres pg_dump --format=custom wsctl > /var/backups/wsctl.dump
tar --create --gzip --file=/var/backups/wsctl-files.tar.gz --directory=/var/lib/wsctl attachments
```

With [Docker](installation.md#with-docker), in the directory of `compose.yaml`:

```bash
umask 077
docker compose exec --no-TTY database pg_dump --username=wsctl --format=custom wsctl > /var/backups/wsctl.dump
docker compose exec --no-TTY wsctl tar --create --gzip attachments > /var/backups/wsctl-files.tar.gz
```

Save the database first and the files after it, as wsctl does. Then no file is missing that the database knows. A backup is
as old as the last time one was made. If you cannot lose a day of payments, let PostgreSQL archive its log as well, for
recovery to a point in time.

### Restore

1. Stop wsctl, so that it does not work on an old state.
2. Restore the database into an empty one, and the files. From a backup that wsctl made:

   ```bash
   umask 077
   restore=$(mktemp --directory)
   tar --extract --file=wsctl-20261221T030000Z.tar --directory="$restore"
   sudo -u postgres createdb --owner=wsctl wsctl
   sudo -u postgres pg_restore --no-owner --role=wsctl --dbname=wsctl < "$restore/database.dump"
   cp --recursive "$restore/attachments" /var/lib/wsctl/
   chown --recursive wsctl: /var/lib/wsctl/attachments
   rm --recursive "$restore"
   ```

   From a backup by hand:

   ```bash
   sudo -u postgres createdb --owner=wsctl --encoding=UTF8 --template=template0 wsctl
   sudo -u postgres pg_restore --dbname=wsctl < /var/backups/wsctl.dump
   tar --extract --gzip --file=/var/backups/wsctl-files.tar.gz --directory=/var/lib/wsctl
   ```

   With Docker, from a backup that wsctl made. The third line empties the database:

   ```bash
   docker compose stop wsctl
   docker compose up --detach --wait database
   docker compose exec --user postgres database sh -c 'dropdb --force wsctl && createdb --owner=wsctl wsctl'
   backup=wsctl-20261221T030000Z.tar
   tar --extract --to-stdout --file="$backup" database.dump |
     docker compose exec --no-TTY database pg_restore --no-owner --username=wsctl --dbname=wsctl
   docker compose run --rm --no-deps --no-TTY --entrypoint tar wsctl --extract attachments < "$backup"
   ```

3. Put the secret key into `/etc/wsctl/wsctl.env` as it was when the backup was made. With Docker, that is `.env`, unless it is
   the one in `secret-key` already.
4. Before you start wsctl, think of what happened after the backup. wsctl does not know it any more:
   - Invoices that were issued since then are gone, and their numbers would be given again. Choose higher ones on
     **Settings → Numbers of documents** as soon as wsctl runs. PayPal refuses numbers that it has seen before anyway.
   - Payments that the payment providers took since then are missing. Enter them by hand, with the same provider and its
     reference: if the provider tells wsctl as well, the payment is booked only once.
   - Accounts and domains that were made since then exist at the panel and the registrar, but not in wsctl.
5. Start wsctl. Jobs that were waiting when the backup was made are done now, so a mail may go out a second time.

**Try a restore** before you need one, on another machine. Give that copy no way to the world: it would send mails, call your
panels, registrars and payment providers, and take the messages out of your mailboxes. Cut it off from the network, or only
look at the database. The tests of wsctl restore a backup that it made, but only yours shows that yours can be restored.
Enter the day of it in the settings of **Operations → Status → Backups**, and the page shows when you did it the last time.

## Updates

The numbers of a version are its line and its fixes: 0.1.3 is the third release with fixes only of the line 0.1. Read [what
has changed](https://github.com/nmnmcc/wsctl/releases) before you go to another line.

With [Docker](installation.md#with-docker), one command brings the newest version of your line:

```bash
cd /opt/wsctl
docker compose run --rm update now
```

To go to another line, write it into `.env` first, as `WSCTL_VERSION=0.2`. A whole number, such as `WSCTL_VERSION=0.1.3`, holds that
version. `docker compose up --detach` alone brings what `.env` says too, but stops wsctl for as long as the update takes, and leaves
it stopped if that fails.

From the files of a release, put the new one beside the one that runs:

```bash
cd /opt
curl --location https://github.com/nmnmcc/wsctl/releases/download/v0.1.1/wsctl-0.1.1.tar.gz | tar --extract --gzip
sudo -u wsctl bash -c 'set -a; . /etc/wsctl/wsctl.env; cd /opt/wsctl-0.1.1; exec node src/main.ts migrate'
ln --symbolic --force --no-dereference wsctl-0.1.1 wsctl
systemctl restart wsctl
```

From the source, take its newest state:

```bash
cd /opt/wsctl
git pull
pnpm install --frozen-lockfile
pnpm build
sudo -u wsctl bash -c 'set -a; . /etc/wsctl/wsctl.env; exec node src/main.ts migrate'
systemctl restart wsctl
```

In all three it is `migrate` that brings the tables up to date, those of the [plugins](plugins.md#tables) after those of
wsctl. It does nothing if they are, so to add or update a plugin is an update too. It may run while wsctl does:

1. Everyone can go on reading. Whoever wants to write waits until it is done.
2. It makes a [backup](#go-back) of the database and of the files.
3. It changes the tables. If anything goes wrong, all of it is undone, the command says why, and the version that runs goes on
   as if nothing had been.
4. Then the version that ran ends by itself, with code 78, as it does not know the new tables. What it was in the middle of
   fails, and is not half done.

Pages that are open meanwhile stay as they are, with what was entered there, and the next page that somebody goes to is of
the new version. For that, wsctl keeps the scripts and styles of its last four builds in `WSCTL_DATA_DIR/builds`.

`serve` changes no tables by itself: as long as a migration is missing, it names it and does not start. **Operations →
Status → Health** and `status` say when the last update was, from which version it came, and the name of the backup. It
is in the [activity log](#watching-it) as well.

### By itself

With Docker, wsctl can take the fixes of its line as they come. Write this into `.env`, and then `docker compose up --detach`:

```ini
COMPOSE_PROFILES=updates
```

Once a day the container `update` does what `update now` does. The activity log says that wsctl did it and not one of you, and from
which backup it can go back. If an update fails, the version before goes on, and `docker compose logs update` says why.

The images of the versions before stay on the machine, so that the way back is short. They take about a gigabyte each. `docker
image prune --all --filter until=720h` removes those that nothing has used for a month.

This is off unless you want it, and no setting on the pages: that container can do everything on the machine, as it speaks to
Docker, so only whoever has the machine turns it on. It has no network, and it runs nothing but Compose with your `compose.yaml`.

### Go back

A backup before an update lies in `WSCTL_DATA_DIR/backups`, in a directory named after the moment, such as
`wsctl-20261221T030000Z`. It has `database.dump` and `attachments/`, like the [backups that wsctl makes each
day](#backups-by-wsctl), and the three newest are kept. Its files are the same ones as those in use and need no space of
their own, but they are on the same disk: it is a way back from an update, and does not replace a backup somewhere else.

`rollback` puts everything back as it was at the moment before the last update, the database and the files. Then start the
version that it names. With Docker, that is a line in `.env`, which also keeps the same update from coming again by itself:

```bash
cd /opt/wsctl
docker compose stop wsctl
docker compose run --rm wsctl rollback
echo WSCTL_VERSION=0.1.3 >> .env
docker compose up --detach
```

From the files of a release:

```bash
systemctl stop wsctl
sudo -u wsctl bash -c 'set -a; . /etc/wsctl/wsctl.env; cd /opt/wsctl; exec node src/main.ts rollback'
ln --symbolic --force --no-dereference wsctl-0.1.0 /opt/wsctl
systemctl start wsctl
```

From the source, the commit of the version before stands beside its number:

```bash
systemctl stop wsctl
cd /opt/wsctl
sudo -u wsctl bash -c 'set -a; . /etc/wsctl/wsctl.env; exec node src/main.ts rollback'
git checkout <commit>
pnpm install --frozen-lockfile
pnpm build
systemctl start wsctl
```

It says to which version it goes and as of when, and asks first, unless you add `--yes`. What was done since the update is not in
the data any more, so go back soon or not at all, and think of what a [restore](#restore) leaves to you. What you give up is
not lost: it is kept as another backup, whose name the command ends with. If the database cannot be put back as a whole,
nothing changes.

The database has to belong to the user of wsctl, as [installed](installation.md#install-it), and hold nothing else.

### New releases

**Workbench → To do** and **Operations → Status → Health** tell those who may do everything when a release is newer than the
version that runs, with a link to what is new. Each process that serves asks `api.github.com` for the newest release of
`nmnmcc/wsctl` when it starts and then once a day. GitHub learns from where wsctl asks, and nothing else about the
installation. What it answers is kept in memory, not in the database. To have GitHub asked nothing, switch off **Ask
GitHub about new releases** in **Settings → Automation**: from the next question on, no request is made at all.

Until 1.0.0 nothing is promised to stay as it is, neither the API nor the database. A migration need not carry data over,
and one that is already there may be changed as well.

## Several processes

One process uses one core. [Installation](installation.md#several-processes) shows how to start more and how to share the
requests among them. What they must agree on is in the database:

- Each job is done by one of them, and the daily work once.
- A change that one of them makes is seen by the others at once.

- [Attempts to sign in](security.md#limits), and what else has a limit, are counted together. So it does not matter which of
  them a visitor comes to.

Two things are for each process itself. It opens its [own connections](configuration.md#the-database). And on several machines,
`WSCTL_DATA_DIR` has to be one directory that all of them share, unless every kind of file lies in a
[bucket](#where-files-are-kept).

For an update, migrate once, while they run. Each of them then [ends by itself](#updates), and starts again as the new version.

## Locked out

If nobody can sign in any more, because the password, or the authenticator with the recovery codes, is lost:

```bash
sudo -u wsctl bash -c 'set -a; . /etc/wsctl/wsctl.env; cd /opt/wsctl; exec node src/main.ts recover ada@example.com'
```

This removes two-step sign-in from the administrator with that address and prints a link to choose a new password, which
works for an hour. Other administrators can be [helped by a colleague](security.md#a-second-step-that-is-lost).

If staff get in [only from certain networks](security.md#how-long-and-where), and none of them is left, `unlock` in place of
`recover ada@example.com` lets them in from everywhere again.

## When something is wrong

| What you see                                          | Where to look                                                                                                        |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| wsctl does not start                                  | [`doctor`](installation.md#check-it) says what is missing. So do the last lines of the log                           |
| `/healthz` answers 503                                | Is PostgreSQL running? The log says how it refuses wsctl                                                             |
| The log says that wsctl has made a mistake            | The trace beside it says where. Please report it at [GitHub](https://github.com/nmnmcc/wsctl/issues)                 |
| Links in mails lead nowhere, or every page is missing | Is `WSCTL_URL` the address in the browser, with its path? Does the web server pass on the path?                      |
| Sign-in is refused for everybody after a few errors   | `WSCTL_TRUSTED_PROXIES` does not name the web server, so all visitors count as one                                   |
| No mail arrives                                       | **Settings → Mails**: is **Send mails** on, and does the test arrive? Then **Operations → Records → Sent mails**     |
| Messages to the support address make no tickets       | **Settings → Mail** says whether the mailbox can be read. **Operations → Records → Received mails** has what came in |
| A paid service is not set up                          | **Set-up failed** in **Sales → Services**, and the page of the service. Is the product set up **When paid**?         |
| A payment is at the provider and not in wsctl         | **Operations → Records → Module calls**, and [the notifications](integrations.md#if-notifications-do-not-arrive)     |
| A customer was not invoiced                           | Is the day within the days of **Invoice renewals**? Is there an open cancellation? Did the daily work run?           |
