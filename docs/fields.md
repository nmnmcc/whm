---
title: Custom fields
description: Ask customers what you need to know at the sign-up, the order and the ticket, keep it with them, and use it in mails, campaigns, invoices and at the panel.
order: 7.7
---

A custom field is something that wsctl does not ask by itself: the tax office of a customer, the name of the project that a
server is for, the version of a program that a ticket is about. You give it a name and a kind, and wsctl asks it, checks it,
keeps it and shows it.

| Fields of    | You define them in                          | They are asked                | They are kept with       |
| ------------ | ------------------------------------------- | ----------------------------- | ------------------------ |
| customers    | **Settings → Custom fields**                | at the sign-up or later       | the account              |
| a product    | **Order fields** on the page of the product | at the checkout               | each service of it       |
| a department | its page under **Settings → Departments**   | when a ticket is opened there | [the ticket](support.md) |

**Settings → Custom fields** lists all of them, those of products too, and says how many customers, services or tickets have
filled each one in.

## A field

- **Name** and **Description** are what people read, in as many languages as you like, as the names of products are.
- **Key** is how everything else names the field, such as `tax_office`: placeholders, modules, links and
  [the API](api.md). It follows the name until you write another, is there once among the fields of customers, of one
  product or of one department, and cannot change once the field is saved, as a mail or a program would not find it any more.
- **Type** says what can be filled in: a line or several lines of text, a link, a password, a choice, a tick box or a
  country. Each choice has a value for programs and a text for people, and the table says how many have chosen it. Once
  something is filled in, the kind cannot change any more.
- **Required** fields cannot be left empty by customers, neither on the pages nor through the API. A required box has to be
  ticked. Staff can leave everything empty, as they may not know it yet. A ticket that comes [by mail](#fields-of-departments)
  begins without them.
- **Staff only**: customers neither see it nor learn that it is there, unless you have it printed **On invoices**.
- **In use** is off for a field that you do not need for now. Nobody is asked it, and it is on no page, in no mail and on no
  invoice. What was filled in is kept, and is there again once you switch the field on. A field that a
  [rule for tickets](support.md#tickets-left-waiting) sets stays on until the rule does something else.

New fields stand behind the others. The buttons beside a field move it up or down.

If you remove a field, everything that was filled in for it is gone as well. A field that a campaign or a follow-up
[names in its conditions](mail.md#conditions) cannot be removed before. One that a
[rule for tickets](support.md#tickets-left-waiting) sets can: the rule then does the rest of what it says.

### Patterns

A line, a text and a password can have a **Pattern**, a regular expression that the whole value has to match, such as
`[A-Z]{2}[0-9]{6}`. The syntax is that of [RE2](https://github.com/google/re2/wiki/Syntax). It has no back-references and no
look-around, and a pattern with those is refused when you save it. In return, checking a value takes time in proportion to its
length. A pattern that repeats something hundreds of times would still make each character costly, so it is refused as well:
how long a line can be is a setting of its own. So nobody can stop wsctl with a value made for that.

Once there is a pattern, **Test value** takes an example and says whether it fits, before you save anything.

### Passwords

A password is sealed as [every secret](security.md#secrets), and nobody sees it by accident: the pages only show that one is
there, and it is in no mail, no notification, no list and no file of personal data. Staff see it when they ask for it, and the
activity log keeps that they did. For that they need the permission **Sign-in and contacts** with a customer,
**Passwords and transfer codes** with a service, and **Change** of **Support** with a ticket.

The passwords of a ticket are deleted 30 days after it was closed, as nobody needs them any more by then. Whoever opens it again
later fills them in anew.

## Fields of customers

**Ask at sign-up** puts a field into the sign-up and the first order. Others are in the profile, where customers fill in and
change all of theirs later, and on the form of staff. The list of customers finds them by what is filled in.

A link can fill the sign-up in with what you know already. Put `field` with the key and the value into the address, as often as you
need:

```text
https://billing.example.com/register?field=tax_office:Berlin&field=newsletter:yes
```

Any value ticks a box. A password is never taken from an address, as addresses are kept in the history of browsers and in logs.

One field can be the one that is marked **Origin of customers**. Its answers make up the [report](billing.md#reports) of
that name.

## Fields of products

**Order fields** on the page of the product has them at the left, after those that wsctl asks by itself, and **Preview** shows
what the checkout asks with them.

They are asked at the checkout, for each product in the cart, and not while a product is configured: browsers keep the
cart, and what is typed here can be a password. For the same reason, whoever fills them in before signing in at the
checkout is asked once more afterwards. Customers see the values with the service, but cannot change them, as the
service was set up with them. Staff can, on the page of the service, where they also fill in what is marked **Staff
only**. Nothing at the panel changes by that.

- The driver of the [panel](integrations.md#panels) is given every value by its key, passwords included. Those that come with
  wsctl take the host name and the SSH key of [servers](#servers), and use no field that you add yourself.
- The fields of an add-on are always only for staff.
- When a service becomes [another product](billing.md#changing-a-plan), what was filled in goes along to the fields that have the same key and the
  same kind there. The rest is forgotten.

### Servers

A product of the kind **Server** asks what a server needs, on its page in the store and not at the checkout. The **Host name**
takes the place of the domain. Where customers may have [several](integrations.md#quantities) with a service each, they write one
host name on each line, up to ten, and every one is a server of its own.

**Signing in** is with a **Public SSH key**, or with a password. The key goes to the panel as the server is made, and
stands on the page of the service. wsctl takes keys of the kinds `ssh-ed25519` and `ssh-rsa`, those of RSA from 2048 bits. Every
server also gets a password that wsctl chooses, for the console. Nobody types one at the order: whoever may
[sign in to the panel](security.md#people-and-accounts) for the account has it shown on the page of the service, once they have
[shown again who they are](security.md#before-what-weighs-much).

The key is asked for only where it reaches the server: at [panels that take one](integrations.md#panels), and at products without
a panel, which you set up yourself. Everything else is signed in to with the password.

A new product of that kind also begins with two fields for the prefixes of its name servers, `ns1_prefix` and `ns2_prefix`, such
as `ns1` and `ns2`. They are fields like all others: change them, or remove them if you do not need them.

## Fields of departments

They are asked when a ticket is opened in the department, of visitors as well as of customers, and stand beside the
conversation, where both sides can change them. A mail cannot answer them, so a ticket that is opened by mail begins with empty
ones. When a ticket moves to another department, what was filled in for the former one stays with it.
[Support](support.md#what-a-department-asks) says more.

## What registries ask

Some registries give out a domain only if they learn more than its [contacts](integrations.md#contacts): why somebody may have a
name of `.us`, the legal form behind one of `.ca`, `.uk` or `.es`, the number that entitles to one of `.com.au`. These fields work
like yours, but you do not define them. They come with the registrar of the extension, with their texts in every language, and
[the registrars](integrations.md#what-registries-ask) say for which extensions there are some.

- Customers are asked at the checkout, once for each domain, and staff when they [order for a
  customer](billing.md#orders-that-staff-place). Here staff cannot leave out what is required either, as the registry would
  refuse the domain.
- A field can be required because of another one: the number of a company once a company is chosen as the legal form.
- What was answered stays with the domain, and goes to the registrar when it is registered or transferred. Both sides see it on the
  page of the domain.
- Staff change it there with **Edit**. If the domain is registered, the registrar is told at once, together with the contacts
  that the registry has. The form names what a registry does not let anybody change: that is only noted in wsctl.
- If you give a domain another registrar, that one may ask other fields. A domain that waits to be registered and lacks
  one of them is in **Operations → Status → Health** until staff have filled it in and chosen **Try again**.

## Where the values go

- **Mails**: `{{fields.tax_office}}` is what the customer filled in, in every mail to customers, and `{{serviceFields.project}}`
  what was filled in for the service that a mail is about, such as in **Service ready**. See [Mail](mail.md#change-a-text).
- **Answers to tickets**: `{{fields.server_name}}` is what the ticket has, or else what its customer has. It works in canned
  replies, in signatures, and in what [rules and plans](support.md#tickets-left-waiting) write. Those can also set a field.
- **Campaigns and follow-ups** can mean only those who filled something in, or chose [one of some values](mail.md#conditions).
- **Invoices** have the fields that you mark as **On invoices**: those of customers below their address, those of a product
  below each line for a service of it. [Custom fields on invoices](billing.md#custom-fields-on-invoices) says which answers
  an invoice has. The [e-invoice](billing.md#e-invoices) carries them too.
