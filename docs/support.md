---
title: Support
description: How tickets work, what staff can do with them, and what customers see of it.
order: 8
---

A customer writes a ticket in their account, a visitor writes one under **Support**, and either can do it
[by mail](mail.md#tickets-by-mail). Everything about it is in one place then: the messages, the files, the notes of your staff,
and what happened to it.

## Who sees a ticket

Every ticket is in one department. Whoever belongs to departments sees the tickets of those, and the ones that they were
given. Whoever belongs to none sees all of them. The mails about a ticket in **Operations → Records** and at its customer are
for the same people. Mails that came in and are in no ticket are for those of the department that they were written to. Customers see their
own tickets, and a visitor sees the one whose link was in their mail. Right after writing without an account, they also see it
in the page that the form leads to, until it is merged with another one.

If visitors no longer have that link, the address of the ticket without its key, such as `/tickets/3UEDQ5LK`, asks for their
e-mail address and sends another one there. Without a number they get a mail for each of their tickets that is not closed. The page
never says whether there are any. Such a link is good for 24 hours, and the former ones end. The next mail about the ticket has
one that stays.

Whoever makes an account with the same e-mail address later has these tickets in it, as soon as they have [confirmed the
address](security.md#whose-an-address-is).

The requester gets every answer by mail, in the language in which they read wsctl. A **note** is only for staff, and no
customer ever sees it. Whoever is named in it with an `@`, such as `@Ada Lovelace`, gets a mail with the note, if they
see the ticket.

## In which order they stand

**Support → Tickets** opens with those that need a reply. Beside them are your own, those that nobody takes care of,
those that wait for the customer, all open ones and the closed ones, each with how many there are.

**Split** has the list at one side and the ticket that is open at the other: its messages, the field for your answer, its
properties, and what you need to know of the customer. Nothing is opened for you in a narrow window, where the list is alone
and each ticket has its own page. `J` and `K` lead to the next ticket and to the one before. A ticket that you have dealt with
stays open until you go on, even if it is not in the list any more. **Open** leads to the page of the ticket, with its history, its
fields and everything that can be done with it. **Table** shows more about each ticket and works on
several at once. What the list is narrowed down to stays the same in both.

Tickets that are pinned stand first. Then comes the one whose answer is [due](#when-an-answer-is-due) first, and where
none is due whoever has waited longest. Somebody who writes again does not lose their place: what counts is the first
message that nobody has answered. If the last message shall count, turn off **Keep the place in the queue** under
**Settings → Support**. Open tickets that do not wait for staff come after those that do, and closed ones stand by their
last message. The field beside the search puts them in the order of their last message, or of their priority. The list renews
itself while it is open.

**Due** says until when you are to answer, in red once that has passed. **Auto-close** has the day on which a ticket
[closes by itself](#silent-tickets) unless the customer writes.

The API has more to look at them by. `GET /api/staff/ticket-desk` says how many tickets wait and since when the first one
does, how many of these you take care of and how many nobody does, and how many are late. `GET /api/staff/ticket-desks`
says for each colleague what they have open, how many answers they have given today, and how soon their first answers of the
last seven days came; it needs the right to see the report **Answers**.

What you look for again and again can be a [view](operating.md#saved-views) of its own. Over the API (`POST /api/staff/views`) a view
of tickets can ask more than the page does: what a [rule](#tickets-left-waiting) can ask, all of it or any, and besides that
whether you take care of a ticket or watch it.

Tick some tickets in the **Table** to work on them all at once: hand them over with a note, set their status, give them tags or take some
away, pin, merge, close or delete them. When you delete unwanted mail, you can also block its senders: wsctl ignores mail
from them from now on, as **Settings → Unwanted mail** shows.

Whoever answers a ticket that nobody looks after yet looks after it from then on, whether the answer comes from the page, by
mail or from a program. **Assigned to** below the field says so, and there you can choose somebody else. A note changes nothing about that, and neither does an automatic
answer.

## Finding them again

**Tags** are words of your own by which you find tickets again, whatever their department or status is. You write them under
**Properties**, and the list can be narrowed down to each of them. **Tickets by tag** under **Reports** counts them over any span
of days.

## Watching a ticket

**Watch**, in the menu of a ticket, sends you a mail about everything that others do there: messages of the customer, answers,
notes, and every change. The same is at [the bell](operating.md#what-you-are-told). It shows your colleagues that you watch it. It ends when you say so, or when the ticket goes to a
department that you do not see. Under **Participants** in the same menu you say who else watches it.

## What customers do in a ticket

Whoever writes chooses the department among all that there are, each with its description. **Contact support** at the end of
the page of a service or of an invoice leads to a ticket that says already what it is about. Beside each priority stands until
when the first answer comes, if [customers see that](#when-an-answer-is-due). Visitors are not asked how urgent it is: their
tickets have the priority **Medium** until your staff change it.

Whatever your [statuses](#statuses) are called, a ticket is one of three things to whoever asked: **Reply needed**, **In
progress** or **Closed**. In their list, the tickets that wait for the customer come first. Customers can look at those of each
kind, of a department, about a service or of a year, and search for a number or for words from the subjects and the messages. What
only staff see is not searched, such as notes and [mails from others](#mails-from-others).

The page of a ticket says who looks after it, until when the answer comes and when the ticket closes by itself. **History** has
what became of it: that it went to another department, who took it over, with which tickets it was merged, and who closed or opened it
again. What staff do among themselves is not there. A closed ticket has a button that opens it again, and a new message by mail
does the same.

Under **Copies to**, customers name contacts of their account or anybody else, up to 20 people, when they write or later.
Each gets a copy of the next answers by mail and can reply to it, but gets into neither the account nor the page of the
ticket. Nobody hears anything before staff have written. Those whom [a mail named in Cc](mail.md#tickets-by-mail) or
whom your staff added stand there too, and customers can remove them. The list says of each where they come from: a contact, a
mail, the account or your staff. Visitors cannot name anybody, as nobody knows
whether the address under which they write is theirs.

What a customer has written and not sent is still there when they come back to the page:
[their browser keeps it](security.md#texts-that-were-not-sent). Files have to be chosen again.

## What a department asks

A department can ask for more than a subject and a message, such as the name of a server or the version of a program:
its [custom fields](fields.md), on its page under **Settings → Departments**. They are asked when a ticket is opened there, by a
customer, by a visitor, by your staff and through [the API](api.md), and checked in the same way everywhere. Visitors
are asked what customers are asked, and see as little of what is marked **Staff only**.

A mail cannot answer them, and is not turned away for it: a ticket that is opened by mail begins with empty fields, also the
required ones, until somebody fills them in.

The fields stand beside the conversation, on both sides, and both can change them at any time with **Edit**: customers and visitors
their own, staff all of them. Customers have to fill in the required ones once they save them. Each change is under **What has
happened**, with the names of the fields, but never with what they hold. Whoever may change tickets can look at a
[password](fields.md#passwords) that was filled in there.

When a ticket moves to another department, that department's fields are asked from then on. What was filled in for the
former department stays with the ticket, and both sides see it apart, but nobody can change it any more. If the ticket moves
back, it is asked again as it was. When tickets are merged, the one that is left takes over the values of the other for each
field that it has none of. A ticket that is split off a message starts with empty fields.

## Writing

Messages are written in [Markdown](https://commonmark.org/help/), on both sides. The buttons beside the field set its marks, quote
an earlier message, and show how the text will look. Mails show the same. HTML has no meaning in a message, and stays the text
that it is. Links can only be followed in what your staff write. In what a customer writes, the address stands there as text,
so that nobody takes it for yours.

A message that came by mail is shown as it was written, as nobody thinks of Markdown there.

In an answer, **Canned replies** and **Help articles** below the text open one search for both. It looks at names, categories
and texts. Beside what it finds, you see what goes into the answer:

- A canned reply, from **Support → Canned replies**, has a text in as many languages as you like. A ticket gets the one in its own
  language, or else the one in yours. What stands for the placeholders in this ticket is in it already, on a grey ground. Where the ground is empty, the ticket has
  nothing for that placeholder.
- An article becomes a link to it. Only those are found that the requester can open. Before you type anything, you see the ones
  that are read most.

The arrow keys go through the list, and Enter puts what you see where the cursor was. The page **Canned replies** counts how often
each was used.

A placeholder, such as `{{name}}` or `{{ticket}}`, becomes the name of the requester, the number of the ticket and the like.
You use them in canned replies and in signatures. You can also type one into an answer, and it is filled in once that is sent. In
code they stay as they are.

A link to your store says more than an address. Below an answer with a link to a product, its customer sees the name, the price in
their currency and the button that leads there. A link to the domain search with a whole name, such as
`https://my.example.com/domain-search?name=example.com`, shows whether the name can still be had, what it costs, and the button
that puts it into the cart. In the mail, both are links.

A custom field is a placeholder by its key, such as `{{fields.server_name}}`. It becomes the value of the ticket, or if the
ticket has none, that of its customer, or else nothing. Passwords and what is only for staff are no placeholders, as nobody
should send them by accident. A canned reply, a rule or a plan with a placeholder that wsctl does not know is not saved, and
the form says which one it is. In an answer such a word stays as you typed it.

Everybody has a **signature** in their profile, which is put below each of their answers. There they also say where they want to
be **once they have answered a ticket**: still there, back at the list, or at the first ticket that waits. Beside a list, the
ticket stays.

Below the text you say which status the ticket gets with the answer and who takes care of it from then on. **Send and close**
closes it. A note changes neither. Whoever is about to leave a page on which something would be lost that is typed and not
sent, such as a file, is asked first.

Whether the latest message stands at the top or at the bottom is a setting, for both sides: **Settings → Support**.

## The customer beside the ticket

Beside a ticket stands what you may see of its customer elsewhere: the services and domains, what is unpaid, the credit, how
many other tickets are open, and the [notes that are kept in sight](#notes-about-a-customer). **Related** has what the ticket
has led to: paid work that was proposed, billable items and projects, and the invoices that the customer says are wrong. Whoever
may help customers with signing in can also compare the [telephone PIN](security.md#on-the-phone) there.

An answer can go out together with a note to your colleagues, which the customer never sees. The API takes both in one call, as
the `note` of `POST /api/staff/tickets/{id}/replies`.

## Opening a ticket for somebody

Staff can write first, to a customer or to somebody without an account. In the API they can say at once who gets copies, who
takes care of the ticket, by which words it is found again, and a note for their colleagues. If the message is `internal`,
such as for what somebody said on the telephone, it is a note itself: nobody gets a mail, the ticket waits for your staff, and the
customer hears of it once somebody answers. A ticket also says how it came (`source`): from the pages, by mail, on the
telephone, from your staff, or from wsctl for something to do by hand.

## Drafts

What you write in a ticket is saved while you write, and **Draft** above the field says when that was last done. You can leave
the ticket and come back to it, on another device as well. Files are not saved. The draft is gone once you have answered, and
what nobody has touched for 90 days is deleted. In the API it is `PUT /api/staff/tickets/{id}/draft`.

## Taking an answer back

An answer waits for half a minute before it is sent. Until then **Undo** takes it back, on whatever page you are by then, and the
text is in the field again. Files have to be added once more. You can close the page in the meantime, and give the ticket to
somebody else: the answer goes out all the same. If somebody files the ticket differently while the answer waits, it stays as
they have filed it. A note stands in the ticket at once.

If somebody else writes in the ticket in this time, be it the customer or a colleague, the answer is not sent, as it may be wrong
by then. The same happens if they have done something in the ticket since you began to write, or if it cannot be sent for
another reason. The ticket then shows what is new beside your text. You can change the text and send it, save it as a note, or
delete it. If it was on its way already, you also get a mail that says so.

In the API, `PUT /api/staff/tickets/{id}/sending` sends an answer in this way, and `DELETE` of the same address takes it back. One
that goes to the usual address (`POST /api/staff/tickets/{id}/replies`) is sent at once.

## Two who answer at once

If a colleague has the ticket open as well, **Online** beside the conversation says who, and whether they are writing an answer
or a note. Whoever has not been heard of for two minutes counts as gone. **Take over** moves what they have written into your
own field, below what stands there. It is a note if one of the two was meant as one. A draft that somebody has left behind can
be taken over in the same way.

A program that shows tickets to your staff says that somebody has one open with `PUT /api/staff/tickets/{id}/presence`, every
minute or so, and gets back which colleagues have it open as well. In the list of tickets, `isNew` says for each of your staff in
which of them something was written since they had it open.

## Mails from others

A mail from somebody who has no part in a ticket stands in it, but only staff see it. Below it you **Accept** or **Decline** it, and
the link **Whole mail** shows what came. The files of a mail that is declined are deleted, and its text stays among the
[received mails](mail.md#what-became-of-a-mail). [Mail](mail.md#mails-from-others) says when this happens.

## Billing from a ticket

**New billable item**, in the menu of a ticket of a customer and under **Related** beside it, is there for whoever may change
billing. You say what the work was, what one of it costs and how many it were, or take all that from a product. The form says
which taxes the customer pays and what it comes to with them, and when it would be invoiced: with the next invoice of the
customer, at once on an invoice of its own, or when staff decide. It becomes a
[billable item](billing.md#work-by-the-hour-and-whatever-else-you-are-paid-for), which can be changed in
**Billing → Billable items** until it is invoiced. **Related** leads to it, and the **Log** of the ticket shows who billed what.

While projects are switched on, the work can also be billed **By the hour, as a project**: hours at a rate become a
[project](projects.md#hours-that-were-accepted), on which no more is billed than they come to.

**Bill after the customer has accepted** is chosen at first, so that nobody pays for what they did not want. You can add what
belongs to the work and until when it is done. The customer gets a mail, and the ticket waits for their reply. In the ticket
they read the price with taxes, and on which invoice it will be as far as that is known, and accept or decline it. In an
account with several people, that takes the permission for quotes. Nothing is billed for what is declined, or not accepted
within 14 days. Until there is an answer, you can withdraw it under **Related**.

You get a mail about the answer, as whoever proposes something watches the ticket from then on. When tickets of the same
customer are merged, what was proposed goes along. When a ticket goes to another customer, it is removed, and only the log
still names it. The form with which you give the ticket away says so before.

## A customer at a glance

The page of a customer answers what one needs to know while they are on the telephone. Its head has their state, their
address and their number, which write a mail and call them where a program does that. Below are what they owe, their
credit and when they last signed in, then what they have and what is open: services, domains, invoices, tickets and
orders. What there is nothing of has only its name and the way to the first of it. **New order** and [**View as
customer**](security.md#staff-in-the-account-of-a-customer) are at the top, and the menu beside them has everything else that can be done.

The **Customer details** are in parts, such as **Contact** and **Billing**, and each is changed by itself. If two of you
change different parts at the same time, both changes stay.

Every service, domain, order, invoice, quote, payment, billable item, project and ticket says below its heading whose it is,
with the state of the account, what is owed, and the notes that are kept in sight. If the window is wide enough, the button
at the end of that line keeps the facts about the customer open beside the page, and beside the next ones too.

## Notes about a customer

Under **Notes** among the pages of a customer, staff write for each other what the next one should know, such as that a
customer pays only by bank transfer. Each note has who wrote it and when. Customers never see them. A note that is **kept in
sight** stands on every page of the customer and of everything that belongs to it, such as a service or a ticket, until
somebody takes the tick away. Whoever is named in a note with an @ gets a mail with it, as in a note in a ticket, and finds it
at [the bell](operating.md#what-you-are-told). Who is named only once a note is changed gets it then.

## Files of an account

Under **Files** among the pages of a customer, staff keep files with the account, such as a contract, each with a title and,
if you want, the service that it is about. The **Status** says who sees it:

- **Only staff** is for you alone.
- **Shared** puts it into the account of the customer.
- **To be signed** does so too, and asks the customer by mail to sign it, if you want by a day.
- **Signed** needs nothing any more.

Customers find these files under **Mails and files** of their account, if they may read its mails. There they download what
is to be signed, and upload it again with the signature. Then both are **Signed**. They can also send other files, up to 50
a day, of the types and the size that you accept in tickets. Staff who want to hear of changes of customers get a mail about
each of them.

What staff add can be of any type, up to the **Maximum size of files to download** in the settings. Files of accounts lie
where the other files of wsctl lie, and can have [a bucket of their own](operating.md#where-files-are-kept).

## Changing what is there

- **Hand over** gives a ticket to a department and to somebody there. Beside each colleague stands whether they are online and
  how many tickets they look after that are not closed, among those that you see. You can leave them a note, which only staff
  see, and go on watching the ticket. Whoever gets it is told by mail, unless they have turned that off. When the ticket is to
  be answered does not change.
- **The status, the department, the priority, the tags, the service and who looks after it** are under **Properties**, beside
  the conversation. A change holds as soon as you have made it. For a few seconds **Undo** takes it back. If a ticket goes to a
  department and to a person that are not yours, you see it no more, so wsctl asks before.
- **Edit subject** is in the menu of the ticket.
- **Participants**, in the same menu, has everybody who has to do with it: whose ticket it is, up to 20 addresses that get
  copies of the answers, the colleagues who watch it, and who may close it. Another customer or contact is for mail from an
  address that wsctl does not know. Whoever had the ticket before has no access to it any more. What they wrote stays, and has
  their address on it instead of their name.
- **Words can be blacked out**, for example a password that somebody has written. **Black out words** is in the menu at each
  message, and in the one of the ticket. Select them in the text of the message, and add the selection. They vanish wherever they stand in
  the ticket: in its subject and its messages, in the log of the mails that went out with them, and in the mails that came in, which quote
  what was written before. Before you do it you see in how many messages and mails that is. It cannot be undone. The log
  says who did it and when, but not what the words were. Customers see a black bar in their place, and that the message was
  edited. Mails that were sent already are sent, and files stay as they are.
- **A message or a whole ticket can be deleted**, with its files and its mails. This needs the permission to **Delete** in **Support**, and
  cannot be undone. To delete several, tick them in the list and choose **Delete**. There you see them once more, with what goes with
  them, and you can block their senders. Closed tickets stay for as long as you like, so closing is usually enough.

**Open as PDF**, in the menu of the ticket or beside it once the ticket is closed, makes a document of it to print or to keep: what was said to each other, with
the names of the files that came along, in the language of whoever asked. Notes of the staff are not in it, and neither are
mails that wait to be admitted.

What was changed, by whom and when is beside the ticket under **Log**, and in the **Activity log**.

At the top of a closed ticket stands how long the first answer took, how long the ticket was open, how good the help was if
somebody said so, and on which day it is deleted if **Data retention** has an age for tickets. **Reopen** opens it again, and
so does any answer of the customer.

With a keyboard, `W` watches a ticket, `P` pins it, `S` plans an action, `M` merges it with another one, and `B` makes a new
billable item. The menu of the ticket shows them.

## Statuses

wsctl sets three statuses by itself: **Unanswered** for a new ticket and once its requester has written again, **Answered**
once staff have, and **Closed**. They can have another name and colour, but cannot be removed. Under **Settings → Statuses** you
add your own, such as the two that are there from the beginning, **On hold** and **In progress**. You put them in the order in
which people choose among them, and see how many tickets have each. wsctl does not need to know what you call a status, only
what it means:

| Meaning              | What wsctl does with such a ticket                                                 |
| -------------------- | ---------------------------------------------------------------------------------- |
| Needs reply          | It is among the waiting ones, and among [what waits](operating.md#what-waits)      |
| In progress          | It is among the open ones                                                          |
| Waiting for customer | It is among the open ones until it [has been silent for too long](#silent-tickets) |
| Closed               | It is in no list but that of its status                                            |

A [reply is due](#when-an-answer-is-due) only while a ticket needs one.

If you remove a status, you choose the one that takes its place: at tickets, in rules, in what is planned, in saved views and in
the conditions of [notifications](notifications.md#conditions). Before you do, you see how many of each name it.

## When an answer is due

Under **Settings → Reply times** you say within which time your staff answer:

- **Time to reply** has one time for the first answer in a ticket of high, medium and low priority, and one for each answer after
  that. Type `4` for four hours or `0:30` for half of one: only working hours count. What a department leaves blank is as it is for
  all, which stands there in grey. Without a time, no answer is due. Beside each stands how many answers were due in the last 30
  days, and how many of them came in time.
- **Working hours** are those in which somebody is there on each day of the week. They are on the clocks of your time zone, also when
  these are changed for summer. Until you say something else, somebody is always there.
- On **rest days** nobody is there, or only for some hours. Each has a name.
- **Reminders** say how long before or after an answer is due somebody gets a mail about it. That is whoever takes care of
  the ticket, or the whole department if nobody does; always the whole department; or one person, such as whoever leads the team.
- **Customer area** says whether customers see until when they get an answer, and whether customers and visitors see your
  hours.

In the API, all of this is one record, `PUT /api/staff/reply-times`.

An answer within four hours, asked for on a Friday an hour before you close, is due on Monday three hours after you open.
The time runs from the first message that nobody has answered, and a note of your staff is no answer. What was promised stays: other
hours, other times or another department change nothing for somebody who waits already. Only another priority does,
from the moment at which they wrote. While a ticket is put off, or waits for the customer, nothing is due in it.

Somebody who still waits after an answer was due counts as one that came too late. A ticket that was closed without an answer
does not count.

## Tickets left waiting

Under **Settings → Rules for tickets** you say what happens with tickets that nobody has to look at first, such as those in which
nobody has written for some minutes. wsctl looks once a minute. A rule asks for some of these, and is about a ticket if all of
them are so, or any of them, as you choose:

- its department, status, priority, tags and language, and how it came: from the pages, by mail, on the telephone, or from staff
- the group of its customer, the product that it is about, and how many of their tickets are open
- words in its subject or in what the requester has written
- whether somebody takes care of it, or one of some people does, whether staff have answered in it, and whether an answer
  was [due](#when-an-answer-is-due) before now
- for how long nobody has written in it, or how long ago it was opened, by the clock or by the hours of your staff

Each of these can also be turned around, such as “none of these departments”. A rule that does not ask for the status is about all
tickets that are not closed. Each condition is a line with what it is about, how it is meant, and with what it compares. A time
is a number of minutes, hours or days, or of minutes and hours in which your staff are there.

A rule can change the department, the status and the priority, add tags, pin the ticket to the top of the list, set a
[custom field](#what-a-department-asks), leave a note, answer the requester, and tell people by mail: those whom you choose, the
whole department, or both. It can give the ticket to one person, or to somebody of its department: **in turn**, to whoever has
waited longest for one, or to **whoever takes care of the fewest**. These two leave a ticket alone that somebody takes care of
already. If nobody belongs to the department, everybody who sees it counts.

A rule or a plan can set a field of the department that the ticket is in by then, but no password. For a rule, that is one
department: the one that it moves the tickets to, or the only one that it is about. The value has to fit the field when the rule
or the plan is saved, and again when it is done. A field cannot be changed so that such a value would not fit it any more:
change the rule or the plan first. If a field is removed, rules and plans do the rest of what they say.

- A rule does its work **once per ticket**, and again only after somebody has written there. A note does not count.
- It is about tickets that were **opened after the rule was made**, so a new rule does not write to everybody who has ever
  asked something.
- Its answers have no name on them but that of your company, and no signature. [Placeholders](#writing) work.
- Rules are followed one after the other, and each looks at what the one before has left. Drag them into another order by the
  grip before their names. With the keyboard, press the grip, choose a place with the arrow keys and press it again.
- A rule that is **switched off** in the list rests. When you switch it on again, it is about the tickets that are opened from
  then on.
- The list says of how many tickets each rule was in the last 30 days, and when it has last done something.

**Trial** below a rule shows what it would have done with the tickets that were opened in the last 7, 30 or 90 days, before you
save it. It does nothing to them and sends no mails. You see each ticket with the moment from which on the rule would have been
about it, and with the first reply of your staff, so that you know whether the rule would have been faster. **Saved version** says
which of them the rule as it is now was about, and **Mails** how many mails would have gone out: to those whom the rule tells, and
one with each answer. What nobody knows of the past is left out, such as the status that a ticket had then, and the trial names
it. You see only the tickets of your departments, and need the permission to work on tickets.

## Planning something

Beside each ticket, staff can plan the same things for a later time: after some hours, or at a certain moment. “Close this in
three days, unless the customer writes” is one. Its **Condition** is **Always**, **Unless the customer replies first** or
**Unless the ticket changes first**. What wsctl itself does in the meantime does not count.

What is planned for the same moment happens in the order in which it was planned. If something does not work, wsctl
tries it again for an hour before it gives up, and what comes after it waits. The ticket shows what is planned, what was
done, what was dropped, and what has failed and why.

## Silent tickets

A ticket whose status **waits for the customer** closes by itself once its requester has been silent for long enough. They get a mail
that says so, with the way back: any answer opens it again. **Close silent tickets** under **Settings → Support** says after how
many hours. Without it, nothing closes by itself. The ticket says when that is, to your staff and to whoever asked.

## Numbers

Each ticket has a number by which people name it, also in the subjects of mails. At first it is a code that nobody can
guess. Under **Settings → Support** you write a pattern of your own, such as `HELP-{{year}}-{{number}}`. It can have
capital letters, digits, hyphens, the year, the month and the day, and needs `{{number}}`, which counts up, or
`{{code}}`. Whoever knows a number cannot read the ticket with it. Visitors need the whole link, and customers sign in.

## Departments

**Settings → Departments** has all of them, in the order in which people choose among them. Drag one to another place, and
switch off **Public** for one that nobody can choose on your website, so that it only takes mail. Below, tick which departments
each colleague belongs to. They see the tickets of those, and whoever belongs to none sees all tickets.

Open a department to say of it:

- its **Email**, which answers come from, and **Further addresses** whose mail becomes tickets of it as well. Each address
  belongs to one department,
- **who can write** to it: everyone, or customers only,
- whether a mail that answers no ticket opens a new one (**New tickets by mail**). Without it, mail only answers tickets, and
  whoever writes a new one by mail is told to use your website,
- its **Fields**, which whoever opens a ticket there is asked,
- within which time its tickets are answered. What you leave open is as under **Settings → Reply times**, whose page shows
  these times as well. An answer that somebody waits for already is due when it was,
- whether new tickets are **confirmed** by mail. A visitor finds their way back by the link in it,
- **who can close a ticket**. If that is left to staff, customers have no button for it. A single ticket can be different, under
  **Properties**,
- after how many hours a ticket is **closed without a reply**, if that is not as **Settings → Support** says for all,
- whether whoever asked is **asked for an opinion** once their ticket is closed.

Beside it are the colleagues who belong to it, and how it did in the last 30 days: how many tickets were opened, how many
answers came in time, how long the first ones took, and what those who asked thought of it.

Whoever deletes a department says which one takes its place, and sees before what names it, as with a [status](#statuses). The
other one gets its tickets, its staff, its addresses and the mailboxes that are read for it. It gets its fields too, with
everything that was filled in, and asks them from then on. A field that both ask alike under the same key becomes one, and one
whose key means something else there gets another, such as `server_2`.

## Opinions

Customers can say of every single answer whether it was useful, and take that back. **Support by department** under **Reports** shows
which part of them was. If a department asks for an opinion, they can also say how good the help of each colleague was once their ticket is
closed, from very bad to very good, and write what else they think. They get a mail about it, once per
ticket, and only if staff have answered. Whoever closes the ticket themselves has the question before them, and gets no mail.

The opinion is beside the ticket, and can be changed for as long as the ticket is closed. **Opinions about staff** under
**Reports** shows how each colleague does, **Opinions about tickets** what was written, and **Low scores** each score of one or
two with the last answer of the colleague who got it. **Answers by administrator** counts what each colleague answered in each
month.

## Merging and splitting

**Merge tickets**, in the menu of a ticket, makes one ticket of two. You choose the other one among the open tickets of the same
customer, or find any by its number, its subject or a name, and say which of the two stays. The form shows what it holds
then. It takes in all messages, files and notes, its projects and what was billed in it, and belongs to whoever asked
there. Its status is that of the ticket in which something was said last, and it counts as opened when the first of the two
was. The number of the other one is not lost: links with it, and mails that answer it, lead to the ticket that is left, and
the page shows it under **Former numbers**. When you tick several tickets in the list and merge them, the oldest stays.

If the two had different requesters, only the requester of the one that stays can see the ticket. The other one's messages have
their address on them, and paid work that was proposed there is deleted.

**Split ticket**, in the menu at a message, is for a customer who asks about something else in the middle of it. You choose
which other messages move along, and the new ticket gets its own number, subject, department and priority. It is up to you
whether the requester is told.
