---
title: Projects
description: Work for customers in projects, with tasks, time worked, files and messages, and the billing of that time.
order: 8.5
---

A project is work that takes longer than an answer: a website that is built, a move from another provider, a server that is
set up. It has a title, a status, someone who is responsible for it and a due day, and it is for a customer or for nobody
yet. Its tasks say what is to be done, the time worked on it becomes billable items, and its page keeps what was written and
added there.

Projects are switched off in a new installation. Switch them on under **Settings → Projects**. An operator who does not want
them never sees anything of them: no menu entry, no part on the pages of customers, tickets and invoices, and no report.

## Who sees a project

The role of someone says under **Settings → Roles** what they may do with projects. Who may see projects sees those that they
are responsible for, that they have a task of, or that they watch, and who may see all projects sees all of them, and can
narrow the list down to their own under **Support → Projects**. To work on what they see, with tasks, time, messages and
files, takes a permission to change projects. Starting projects, editing them, deleting them and billing their time are
permissions of their own. Whoever may edit projects also changes the time and the files of others. Everyone else changes
their own.

A project that comes from a ticket starts from **New project** under **Related** on the page of the ticket. It is linked to
the ticket, and its customer is the one of the ticket. The pages of a customer, of a ticket and of an invoice show their
projects.

## Status and tasks

wsctl gives the statuses **Open** and **Done** by itself. Under **Settings → Statuses of projects** you give them other names and
colours, and add your own, each of which means that a project is open or done. A status that is removed hands its projects
to another one.

Tasks stand in an order that you can change, each with someone who does it and a due day. The progress of a project is how
many of its tasks are done. **Save tasks as list**, in the menu of a project, makes a task list of them, and a new
project can begin with one, or take one later. Under **Settings → Task lists** you write such lists yourself. Each task of a
list is due some days after the list was taken, or has no due day.

## Time

**Start timer** on a project or a task begins to count, and **Stop timer** ends it. Everyone has one timer at most: a second
one is refused until the first one stops, also if both are started at the same moment. Time can also be entered afterwards,
up to a day at a time and never in the future, for yourself, or for others by whoever may edit projects.

**Bill time** makes billable items of time that has ended, one for each task, at a rate per hour in the currency of the
customer, so a project without a customer has no time to bill. The rate under **Settings → Projects** is the one that
the form offers, converted for customers who pay in another currency. The minutes of each task are added up and become
hours that are rounded up to a hundredth, so that no minute is given away. The items are invoiced at once, with the next
invoice of the customer, or when staff decide, as [billable
items](billing.md#work-by-the-hour-and-whatever-else-you-are-paid-for) always are.

Time that was billed cannot be changed or removed any more, and a project with billed time cannot be deleted. The database
itself refuses it. Once the billable item is deleted, the time can be billed again.

### Hours that were accepted

Hours that a customer accepts [in a ticket](support.md#billing-from-a-ticket) become a project that is linked to the ticket. It
begins with the rate that they accepted, and **Agreed limit** says what they pay at most, before taxes: more than that cannot be
billed on it. Further hours that they accept in the same ticket raise the limit, as long as the project is open, and the
last rate that they accepted is the one that the form offers. **Billed so far** says how much of it is used up. Such a
project stays with its customer.

## Messages, files and mails

A **note** is for staff alone. Whoever is named in it with an `@`, such as `@Ada Lovelace`, gets a mail and watches the
project from then on. A message that the customer reads too is marked so, and they find it on the page of the project, if
you show them messages. They get no mail about it: **Write mail**, in the menu of a project, writes a mail from
your [templates](mail.md), with the title, the status and the due day of the project at hand.

Files are kept like the files of tickets, with the same limits of size and type, under **Settings → Support**.

Whoever watches a project gets a mail about everything that others do there. The person responsible, whoever has a task, and
whoever is named watch it by themselves. **History** on the page of a project lists every change, as the log does.

## What customers see

Under **Settings → Projects**, **Projects visible to customers** lets each customer see their own projects, with their status,
due day and progress, under **Projects** in their account. You choose what else they see: the tasks, the time worked, the
files, and the messages to them. Notes of staff are never among them, and the projects of others are not there for them.
The contacts of an account see the projects if the owner lets them, as with the other parts of the account.

## Reports

Under **Reports**, **Projects** lists the projects that were begun in a period and how far they are, **Time worked** adds up
the time of each person on each project and how much of it was billed, and **Income from projects** what customers paid for
that time, less what credit notes took back.

## What it does not do

- There are no dependencies between tasks, no Gantt charts and no estimates. A task is done or it is not.
- Customers cannot write in a project or add files there. They write a ticket, which staff can link to the project.
