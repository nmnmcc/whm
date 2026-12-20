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
given. Whoever belongs to none sees all of them. Customers see their own, and a visitor sees the one whose link was in
their mail.

The requester gets every answer by mail, in the language in which they read whm. A **note** is only for staff: it goes to
nobody, and no customer ever sees it.

## Writing

Messages are written in [Markdown](https://commonmark.org/help/), on both sides. The buttons above the field set its marks, quote
an earlier message, and show how the text will look. Mails show the same. HTML has no meaning in a message, and stays the text
that it is. Links can only be followed in what your staff write. In what a customer writes, the address stands there as text,
so that nobody takes it for yours.

A message that came by mail is shown as it was written, as nobody thinks of Markdown there.

Staff can also insert:

- **a canned reply**, from **Support → Canned replies**,
- **a placeholder**, which becomes the name of the requester, the number of the ticket and the like once the message is sent.
  They also work in canned replies and in signatures. In code they stay as they are.

Everybody has a **signature** in their profile, which is put below each of their answers. There they also say where they want to
be **once they have answered a ticket**: still there, back at the list, or at the ticket that has waited longest.

Whether the latest message stands at the top or at the bottom is a setting, for both sides: **Setup → Settings → Support**.

## Two who answer at once

If something happens to a ticket while you have it open, the page says so, above the field in which you write, and lists what
it was. Until you have seen that, whm does not take your answer, so that nobody answers a question that was taken back, or
gives the answer that a colleague has just given. What you have written stays in the field.

Programs that use the [API](api.md) can have the same: they send the last entry of `events` that they know as `seen`.

## Changing what is there

- **The subject, the service, the department, the priority and who looks after it** are under **Handling**.
- **Give to another customer or contact** is for mail from an address that whm does not know. Whoever had the ticket before has
  no access to it any more. What they wrote stays, and has their address on it instead of their name.
- **A message can be edited**, for example because there is a password in it. It is replaced in the ticket, and in the log of
  the mails that went out with it. Customers see that it was edited, and when. Mails that were sent already are sent.
- **A message or a whole ticket can be deleted**, with its files. This needs the permission **Delete tickets and messages**, and
  cannot be undone. Closed tickets stay for as long as you like, so closing is usually enough.

What was changed, by whom and when is beside the ticket under **What has happened**, and in the **Activity log**.

## Merging and splitting

**Merge** makes one ticket of two. The older one takes in all messages, files and notes, and belongs to whoever asked there.
Its status is that of the ticket in which something was said last. The number of the other one is not lost: links with it, and
mails that answer it, lead to the ticket that is left, and the page shows it under **Former numbers**.

If the two had different requesters, only the requester of the older one can see the ticket. The other one's messages have
their address on them.

**Split into two tickets** is for a customer who asks about something else in the middle of it. You choose the messages that
move, and the new ticket gets its own number, subject, department and priority. It is up to you whether the requester is told.
