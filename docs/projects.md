---
title: Projects
description: Work for customers in projects, with tasks, time worked, files and messages, and the billing of that time.
order: 8.5
---

A project is work that takes longer than an answer: a website that is built, a move from another provider, a server that is
set up. It has a title, a status, someone who is responsible for it, the day on which it begins and the one on which it is
due, and it is for a customer or for nobody yet. It can name the service of the customer that it is about, and the address of a draft, where the customer sees how far the
work is before everybody does. Its tasks say what is to be done, the time worked on it becomes billable items, and its page
keeps what was written and added there.

Projects are switched off in a new installation. Switch them on under **Settings → Optional features**. An operator who does not want
them never sees anything of them: no menu entry, no part on the pages of customers, tickets and invoices, and no report.

## Who sees a project

The role of someone says under **Settings → Roles** what they may do with projects. Who may see projects sees those that they
are responsible for, that they have a task of, or that they watch, and who may see all projects sees all of them. To work on what they see, with tasks, time, messages and
files, takes a permission to change projects. Starting projects, editing them, deleting them and billing their time are
permissions of their own. Whoever may edit projects also changes the time and the files of others. Everyone else changes
their own. The mails about
a project in **Operations → Records** and at its customer are for the same people.

**New project** asks for all of it at once: what it is, what it costs, and its tasks. One that comes from a ticket starts
from **New project** under **Related** on the page of the ticket. It is linked to the ticket, and its customer and its
service are those of the ticket. The pages of a customer, of a ticket and of an
invoice show their
projects.

## The list of projects

**Support → Projects** begins with the projects that go on, that which is due first before the rest. The views above the list
show your own, those that wait for their customer, those that are overdue, those with something that is not billed yet, and
those that are done. A project waits for its customer while a task of theirs is still to be done. Each line says how
many tasks are done, how long was worked, whose timer runs, and what is not billed yet: the price of the project, or the
chargeable time at the rate of the project. Search finds a title, a customer, or the number of a linked ticket.

**Tasks** beside the title has what is still to be done on all projects that go on. Tick a task off, or start and stop
your timer, without opening its project. Narrow the list down to a person, to what the customer does, to a project, or to
what is due soon.

Both lists keep what you have narrowed down as a [view](operating.md#saved-views).

## The page of a project

**Overview** has all that you need while you work: the tasks, the messages, and beside them how the project stands. What you
change under **Properties**, such as the status, who is responsible, the due day and the billing, holds at once, and
**Undo** takes it back. **Costs** adds up what was billed, what is not billed yet, and what a timer that runs has come
to until now. Above the tasks a line shows what was done last, what is due next, and when it is billed.

**Time** lists all that was worked, with what it comes to, and adds up what you see. Narrow it down to a person, a task, or
to what is not billed yet. **History** has every change, as the log does.

## Status and tasks

wsctl gives the statuses **Open** and **Done** by itself. Under **Settings → Statuses** you give them other names and colours, put
them in order, and add your own. Each means that a project is open, waits for the customer, or is done. One that waits for the
customer is still among the open ones, but is not late. A status that is removed hands its projects to another one.

Tasks stand in an order that you can change, each with someone who does it and a due day. The progress of a project is how
many of its tasks are done.

A new project can begin with a task list. Each task of a list is due so many working days after the project begins, or has
no due day. The page for a new project lays them out at once: choose the list and the start, and change every name and day
as you like. The project itself is due with its last task then. If you change the start again, the days move along, except
those that you have written yourself. Working days are those on which [somebody is there](support.md#when-an-answer-is-due).
Until you say otherwise, that is every day.

**Save tasks as list**, in the menu of a project, makes a list of its tasks, and **Add tasks from list** adds those of one
to a project that is there already, counted from today, or from its start if that lies ahead.

Under **Settings → Task lists** you write such lists yourself. Besides its tasks a list says:

- **Billing**: how the projects are billed that begin with it. The fixed price is that of the linked product, if that
  costs something once. Without one you write a price into each project. All of it can be changed in the project.
- **Responsible**: somebody, or whoever has the fewest open projects. If several have as few, it is
  whoever has waited longest for one.
- Who does each task. As long as nobody is named, it is whoever is responsible for the project.
- **Linked product**: whoever orders this product, for example the move of a website, gets a project.

Such a project begins as soon as the order is accepted, on that day, with the name of the list as its title and the
service from the order. If the list has a fixed price, the project is paid **With the order**, and nothing more is billed
for it. If it is billed by the hour, the time that you work is billed on top of what the product costs. You can change
both on the page of the project. While projects are switched off, none begins. If the order
is withdrawn later, the project stays until you close or delete it.

### Tasks for the customer

A task can also be given to the customer: a design to look at, or a new website that may go online. Choose **Customer** under
**Assigned to** and write what they should go through, one line each. That needs a customer, and that you show them tasks.

They get a mail, and find the task on the page of the project and on their home page. There they tick the lines, say when they would like
it to happen, and confirm the task, which is done then. Not every line has to be ticked. Or they give the task back and say
why, and it is a task of whoever is responsible for the project. What they ticked and wrote is a message of the project, and they
get it by mail.

## What a project costs

**Billing** says what the customer pays, when a project begins and at any time later on its page:

- **Fixed price**: one amount for all of it, however long it takes. It becomes a [billable
  item](billing.md#work-by-the-hour-and-whatever-else-you-are-paid-for) with the title of the project, once. That is
  invoiced as soon as you set the project to a status that means done, or at once, with the next invoice, or when you decide. If
  you change or remove a status under **Settings → Statuses**, nothing is billed by that.
- **By the hour**: the time that is worked, at a rate per hour. Without one, it is the rate under **Settings → Optional features**,
  converted for customers who pay in another currency.
- **Free of charge**: nothing is billed.
- **With the order**: the project has begun with an order of the customer, which was the price of it. Nothing more is
  billed.

**Agreed hours** says for how long the work was planned. By the hour, no more is billed than these hours come to at the
agreed rate, before taxes.

A price that was billed cannot be changed any more, and its project cannot be deleted. Once the billable item is deleted, it
can be billed again. Saying what a project costs takes the permission to bill projects. Whoever may only create projects
begins them by the hour at the usual rate. A project without a customer has neither a price nor a rate, as it has no
currency. If a project goes over to another customer, its price or rate is converted to their currency.

## Time

The button at the end of a task starts a timer, and stops it again. **Start timer** in the menu of the project counts time that
belongs to no task. Everyone has one timer at most: when you start another one, here or in another project, the first one
ends. While a timer runs, the time and the costs on the page go on with it. One that is stopped within half a minute has
counted nothing.

**Enter time**, on the page **Time**, is for whatever nobody has timed. Say how long you have worked on a day, as `1:15`,
`75 min` or `1.25`, or when you began and ended, up to a day at a time and never in the future. Everyone enters their own
time, and whoever may edit projects also that of others. What you write under **What was done** is only read by staff.
Time that is not **Chargeable**, such as for a mistake of your own, counts as worked and is never billed.

**Bill time** makes billable items of time that has ended, one for each task that you choose, at a rate per hour in the
currency of the customer. Only a project that is billed by the hour has it, and only with a customer. The form offers the
rate of the project. The minutes of each task are added up and become hours that are rounded up to a hundredth, so that no
minute is given away. You see the taxes, the total and the day of the invoice before you send it. The items are invoiced at
once, with the next invoice of the customer, or when staff decide, as [billable
items](billing.md#work-by-the-hour-and-whatever-else-you-are-paid-for) always are.

Time that was billed cannot be changed or removed any more, and a project with billed time cannot be deleted. The database
itself refuses it. Once the billable item is deleted, the time can be billed again.

### Hours that were accepted

Hours that a customer accepts [in a ticket](support.md#billing-from-a-ticket) become a project that is linked to the ticket. It
is billed by the hour at the rate that they accepted, and has the hours as agreed ones. **Agreed limit** says what they
pay at most, and **Costs** how much of it is used up. Further hours that they accept in the same ticket at the same
rate are added, as long as the project is open. Hours at another rate become a project of their own.

## Messages, files and mails

A **note** is for staff alone. Whoever is named in it with an `@`, such as `@Ada Lovelace`, gets a mail and watches the
project from then on. What you write is a note, unless you choose **To the customer** above it. If you show them messages,
they get such a message by mail, find it on the page of the project, and can answer there. Files can come with both, and
customers never see those of a note. **Write mail**, in the menu of a project, writes a mail from
your [templates](mail.md), with the title, the status and the due day of the project at hand.

Files are kept like the files of tickets, with the same limits of size and type, under **Settings → Support**.

Whoever watches a project gets a mail about everything that others do there, its customer included. The person responsible, whoever has a task, and
whoever is named watch it by themselves.

## What customers see

Under **Settings → Optional features**, **Projects visible to customers** lets each customer see their own projects under **Projects** in
their account, as soon as they have one: the status, who is responsible, the service and the draft, the due day, the progress, the
tickets that it came from, and the fee. That is the price of all of it, or the rate and the limit, what was billed so
far, and the day of the next invoice with any of it.

You choose what else they see: the tasks, the time worked, the files, and the messages to them. **Visible to customer** on the
page of a project says it for this one alone, whatever the settings say later. Tasks cannot be hidden as long as one waits
for the customer. Where they see messages they also
write some, and where they see files they add their own, with the same limits as in tickets. Notes of staff are never among
them, and the projects of others are not there for them. The members of an account see the projects if the owner lets them,
as with the other parts of the account.

## Reports

Under **Reports**, **Projects** lists the projects that were begun in a period and how far they are, **Time worked** adds up
the time of each person on each project and how much of it was billed, and **Income from projects** what customers paid for
that time and for fixed prices, less what credit notes took back.

## What it does not do

- There are no dependencies between tasks, no Gantt charts and no estimates. A task is done or it is not.
