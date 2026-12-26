---
title: Mail
description: Which mails wsctl sends and to whom, how to change their texts, and how mails to your support address become tickets.
order: 7
---

wsctl sends its mails through a [mail account](#mail-accounts) that you choose on the pages, or else through the mail
server in `WSCTL_SMTP_HOST`. Without either it writes them to the log and sends nothing. What was sent, and what was not
and why, is in **Operations → Records → Sent mails**. A mail that the server did not take is tried again for about three
hours, and then is in **Operations → Status → Health**.

So that your mails arrive, the domain of the address they come from needs the records for SPF, DKIM and DMARC that your
mail server asks for. wsctl does not sign mails itself. **Operations → Status → Health** says when a domain has no
record for SPF or DMARC.

**Settings → Mails** begins with the way that they take: from which address and through which server, when the last one
was sent, and how many of the last seven days did not get away. **Send test mail** sends you one on that way, and shows
what the mail server says if it does not take it.

Switch off **Send mails** there to stop all of them, for example while you move your customers to wsctl. It acts at
once. Until you switch it on again, mails are only written down in **Operations → Records → Sent mails**, as **Held
back**. They are not sent later. The codes to sign in and the links to choose a password are held back as well. Only the
test still arrives.

## What is sent, and to whom

| Mail                                                                      | When                                                                                                                                                   |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Welcome to a new customer                                                 | Somebody has registered                                                                                                                                |
| Invitation to an account                                                  | Staff made an account, or added a colleague                                                                                                            |
| Invitation to somebody else’s account                                     | Somebody is to be a member of an account                                                                                                               |
| Invitation declined, New invitation asked for                             | [Whoever was invited](security.md#people-and-accounts) does not want to, or came too late. It goes to whoever sent the invitation                      |
| Confirm the e-mail address, Reset the password                            | As the names say                                                                                                                                       |
| Address for signing in changed                                            | Staff have changed it, or somebody took a change back. It goes to the address that counts no more                                                      |
| Address for signing in changed by its owner                               | As the name says. It goes to the old address, with a link that [takes it back](security.md#whose-an-address-is)                                        |
| Sign-in changed                                                           | A way to sign in was changed, a recovery code used, or a browser let in without the second step                                                        |
| Second step of sign-in ends                                               | Staff [take it away](security.md#a-second-step-that-is-lost) in a day                                                                                  |
| Code for signing in                                                       | Somebody wants to [sign in without the password](security.md#signing-in), or has forgotten it                                                          |
| No codes by mail                                                          | Somebody asked for one who has [switched them off](security.md#signing-in)                                                                             |
| Code for a new account                                                    | Somebody wants to [make an account](security.md#who-can-make-an-account) with an address that nobody has here                                          |
| Code for a call                                                           | Staff [check who is on the phone](security.md#on-the-phone) and send them a code to say                                                                |
| Too many wrong passwords                                                  | [As the name says](security.md#wrong-passwords), once in a day at most                                                                                 |
| Too many wrong codes for the second step                                  | [The same](security.md#wrong-passwords). Somebody knows the password then, or reads the mails                                                          |
| Sign-in with a new browser                                                | Somebody signed in with a browser that they had not used before, or not since they were signed out everywhere                                          |
| Permissions requested by a member                                         | A member [asks to do more](security.md#asking-for-more) in the account. It goes to the owner                                                           |
| Permissions given, Permissions declined                                   | The answer to that. It goes to the member                                                                                                              |
| Accounts merged                                                           | Staff have [made one account of two](billing.md#two-accounts-of-one-customer)                                                                          |
| Accounts split again                                                      | Staff have [split two accounts](billing.md#two-accounts-of-one-customer) that had been one for some days                                               |
| Account offered to a member, Offer of an account declined                 | [An owner wants to hand the account over](security.md#who-owns-an-account). The first goes to the member, the second to the owner                      |
| Account closes on a day                                                   | Staff have [chosen a day](billing.md#closing-an-account) on which the account closes, and want the customer to know                                    |
| Account closed                                                            | The day has come, or [the owner closed the account](security.md#who-owns-an-account)                                                                   |
| File to be signed                                                         | Staff want the customer [to sign a file](support.md#files-of-an-account)                                                                               |
| Address of the account changed, New owner of the account                  | As the names say                                                                                                                                       |
| Order confirmation                                                        | An order was placed                                                                                                                                    |
| New invoice                                                               | An invoice was issued on which something is left to pay                                                                                                |
| Payment reminder, Overdue notice                                          | [By your rules](billing.md#a-renewal-from-invoice-to-suspension)                                                                                       |
| Payment under way                                                         | [One was begun that takes some days](billing.md#payments-that-take-some-days), such as a bank debit                                                    |
| Payment received, Automatic payment failed                                | An invoice was paid, or a kept card was declined                                                                                                       |
| Nothing kept to charge                                                    | [An invoice to be charged has nothing kept for its provider](billing.md#the-payment-provider-of-a-service-and-of-an-invoice)                           |
| Card ends                                                                 | [A kept card is in its last month](billing.md#kept-payment-methods)                                                                                    |
| Several invoices to be paid at once                                       | Staff ask for one payment of several invoices                                                                                                          |
| Credit note, Debit note                                                   | [Something corrects an invoice](billing.md#correcting-an-invoice)                                                                                      |
| Payment refunded, Payment turned into credit                              | Money went back, and staff chose to tell the customer                                                                                                  |
| Payment recorded, Payout recorded                                         | Staff have [entered money](billing.md#paying) that came or was paid out, and chose to tell the customer                                                |
| Service ready, Service suspended, Service active again, Service ended     | The panel has done it                                                                                                                                  |
| Password of a service                                                     | [A service is ready](billing.md#one-service), or staff have changed its password. It has a link that shows it once                                     |
| Temporary access to a website                                             | A customer [lets somebody else into the control panel](integrations.md#somebody-else-in-the-control-panel). It goes to the address that they entered   |
| Consent to forwarded mail                                                 | A customer [forwards mail to somebody outside the account](integrations.md#mail-to-somebody-else). It goes to them                                     |
| Included amount used up                                                   | A service has used 80 percent, or all, of what [a month includes](billing.md#paying-by-use)                                                            |
| Limit of use reached                                                      | What a service has used [costs as much](billing.md#paying-by-use) as the customer has set, if it does not stop for that                                |
| New prices                                                                | [A price change](billing.md#new-prices-for-what-runs) was planned with a mail, on the day that was set for it                                          |
| Service changed                                                           | A change of plan, term or options was made                                                                                                             |
| Cancellation received                                                     | Somebody has cancelled a service, or staff have done it because the customer wants that                                                                |
| Service about to end                                                      | Staff have [a service end](billing.md#the-end-of-a-service) for another reason, on a day that is still to come                                         |
| Service with a last day ahead                                             | It [ends by itself](billing.md#a-last-day) in so many days as **Remind of the last day of a service** says. Once for each last day                     |
| Moved to another customer, to the old one and to the new one              | Staff have [given something to another customer](billing.md#another-customer-takes-over) and chosen to tell both                                       |
| Domain offered to another customer, Offer of a domain declined            | A customer [hands a domain over](billing.md#a-domain-that-a-customer-hands-over). The first goes to the address that they entered, the second to them  |
| Domain registered, Domain transferred, Domain renewed                     | The registrar has done it                                                                                                                              |
| Request received, Reply to a ticket                                       | A ticket was opened, staff answered                                                                                                                    |
| Ticket closed without an answer                                           | [Nobody has answered staff](support.md#silent-tickets)                                                                                                 |
| Question how good the help was                                            | A ticket was closed, if [its department asks](support.md#opinions)                                                                                     |
| Message that was not accepted                                             | A mail [from a mailbox](#from-a-mailbox) was refused                                                                                                   |
| Update of a network issue                                                 | Staff told how an issue goes on, and [chose to mail it](content.md#mails-about-the-network)                                                            |
| Planned work ahead                                                        | Work on the network begins in seven days, and again when it begins tomorrow                                                                            |
| Summary of a network issue                                                | It was published first. Goes only to those who want summaries                                                                                          |
| Confirmation of an address for the waiting list                           | A visitor wants to wait for a [product that is sold out](billing.md#products-that-are-sold-out). It has a link that confirms the address               |
| Product from the waiting list available                                   | Something is kept for whoever has waited longest. It says until when                                                                                   |
| Confirmation of an address for network news                               | A visitor wants mails about the network. It has a link that confirms the address                                                                       |
| Quote                                                                     | Staff sent it                                                                                                                                          |
| Quote of a cart                                                           | A customer had [a quote made of a cart](billing.md#a-quote-that-a-customer-makes). Goes to the address that they named, or to the owner of the account |
| Quote that ends soon                                                      | It can be accepted for so many more days as **Remind of open quotes** says. Once for each last day                                                     |
| Quote accepted                                                            | The customer accepted it, or staff did so and chose to tell them. It says what is due when                                                             |
| Answer about a quote                                                      | Staff have written about a [quote](billing.md#quotes)                                                                                                  |
| Message about a project                                                   | Staff have written to the customer about a [project](projects.md) whose messages they see                                                              |
| Task that waits for the customer                                          | A [task was given to the customer](projects.md#tasks-for-the-customer), or opened again                                                                |
| Answer to a task                                                          | The customer has confirmed such a task or given it back. It says what they ticked and wrote                                                            |
| Commission paid out                                                       | A commission became credit                                                                                                                             |
| Affiliate’s figures of the month                                          | [Something came through their link](billing.md#affiliates) in the last month                                                                           |
| To staff: new order, To staff: message in a ticket, To staff: failed task | Somebody should look                                                                                                                                   |
| To staff: cancellation requested, To staff: account details changed       | A customer did that. Staff who do it themselves cause no mail                                                                                          |
| To staff: file from a customer                                            | A customer [has uploaded a file](support.md#files-of-an-account). Staff who do it for them cause no mail                                               |
| To staff: quote answered                                                  | The customer has accepted a quote or does not want it. Staff who note that themselves cause no mail                                                    |
| To staff: message about a quote                                           | A customer has written about a quote, or wants to have it changed or offered again                                                                     |
| To staff: something to do                                                 | A domain needs work by hand, as no registrar does it                                                                                                   |
| To staff: summary of the daily work                                       | The daily work that began at its hour has ended                                                                                                        |
| To staff: reports that are sent regularly                                 | It is the hour of a [mail with reports](operating.md#reports-by-email). It also goes to the other addresses that it has                                |
| To staff: what is gathered for a day                                      | It is 07:00 or 18:00 for somebody who wants some mails [as a digest](#what-is-sent-and-to-whom)                                                        |
| To staff: ticket given to someone                                         | A colleague has chosen who looks after a ticket                                                                                                        |
| To staff: answer due                                                      | An answer is due soon, or was, and you want [reminders](support.md#when-an-answer-is-due)                                                              |
| To staff: answer not sent                                                 | Your answer waited to be sent, and [something came in between](support.md#taking-an-answer-back)                                                       |
| To staff: ticket left waiting                                             | [A rule](support.md#tickets-left-waiting) says so                                                                                                      |
| To staff: news in a watched ticket                                        | Something has happened to a [ticket that they watch](support.md#watching-a-ticket)                                                                     |
| To staff: named in a note                                                 | A colleague has named them with an `@`                                                                                                                 |
| To staff: mail to a ticket from someone who has no part in it             | It [waits for the staff](#mails-from-others)                                                                                                           |
| To staff: server no longer available, or available again                  | wsctl [looks at the server every minute](content.md#how-the-servers-are)                                                                               |
| To staff: mail came back                                                  | A mail to somebody outside of the staff [could not be delivered](#mails-that-come-back)                                                                |
| To staff: stopped campaign                                                | wsctl has [paused a campaign](#campaigns), or could not begin it                                                                                       |
| To staff: disputed payment                                                | A customer [disputes a payment](billing.md#disputes-and-payments-taken-back)                                                                           |
| To staff: decided dispute                                                 | A dispute is won or lost. The mail says what that means for the payment                                                                                |
| To staff: failed refund                                                   | A provider tells that a refund it took has failed, such as one to a closed account                                                                     |
| To staff: e-invoice delivered or failed                                   | An e-invoice, credit note or debit note [went through Peppol](billing.md#delivery-through-peppol), or could not                                        |

**Customers** get mails in their language. In **Contacts** they see in one table who gets what: the address of the account,
its members and its contacts below each other, and invoices, services, domains, support, affiliate programme and general
beside each other. A tick counts at once. Who hears of the [network](content.md#network-status) is chosen on its page. Mails about signing
in go to the person alone, and so are not in the table.

In **Mails and files** of their account they read again what was sent to it and to its contacts. Each mail stands there once,
with everybody who got it, what it is about and how that stands now. It is found by its subject, by an address, by its kind or
by its year. **Send again** [makes it anew](#send-a-mail-again), with its invoice or quote, for those who get mails of its kind now, up
to 20 times a day. It is not there for a mail that would not be true any more, such as a reminder of an invoice that is paid.
The mail about what [moved to another customer](billing.md#another-customer-takes-over) names it as it was then, whatever
the other one has made of it since.
Mails about signing in are there too, for the person who got them and for nobody else, and cannot be sent again. What was
secret in a mail is not kept.

With **Choice of mails by customers** in the settings, the owner of an account can take a tick from its address too, as soon
as somebody else gets that kind. If nobody else gets it any more, it goes to the address of the account again, so that no mail
is lost. What staff write to somebody by hand goes there in any case. Without the setting the address gets everything.

**Staff** choose in their profile what they get mails about: messages in tickets, new orders, cancellations and changed
details of customers, failed tasks, servers that no longer answer, mails to customers that come back, work on domains that is left to them, a summary of the daily work, differences
at registrars, and [too many failed sign-ins](security.md#block-list). Everybody reads
them in their own language, and only hears of what their [role](first-steps.md#9-colleagues) lets them see. **Settings → Event
notifications** shows [who gets which](notifications.md#who-is-told-of-what), beside what programs and chats are told.

For each of these they choose **At once**, **Digest** or **Off**. The digest is one mail a day, at 07:00 or 18:00 of their own time,
with the subject and the address of everything that was gathered since the last one. A day on which nothing happened has none. What names
somebody, happens to a ticket that they watch, or reminds of an [answer that is due](support.md#when-an-answer-is-due) always comes
at once.

- A message in a ticket goes to all who work for its department, and to whoever works for all departments. Once someone has the
  ticket, it goes to them alone.
- The address of the department is told of each message too, for teams that share a mailbox.
- What nobody among the staff would get goes to the **Company e-mail address**, so that nothing is missed.

The mails about invoices, credit notes, debit notes and quotes have the document with them, as PDF, and its
[e-invoice](billing.md#e-invoices) for an account that receives XRechnung, unless you [switch that
off](customizing.md#invoices-and-quotes-as-pdf). Every mail ends with the name and the address of your company and
the links of your pages. Your [logo](customizing.md#mails) is the only picture in them, and wsctl does not track who
opens them.

A mail is written at the moment when it goes out. What is no longer true by then is not sent, such as the reminder of an
invoice that was paid a minute ago.

## Change a text

**Settings → Mail templates** shows the mails in the order in which a customer gets them, on the days that your settings
say, and how many of each were sent in the last 30 days. **Edit days** leads to those settings. An empty square is a mail
that is switched off or that the settings leave out. **All** is a list of every mail, in which you can look for words: it
finds them in the name and in the text of each language. Tick some there to switch them off or on, or to restore their
default text.

Each mail has a text for each language, and beside it stands how it arrives: with **HTML**, as **Plain text**, and in the
**Inbox**, where the subject and the first words are all that there is. Names and numbers are made up until you choose
one of the last ten mails of its kind in the list above. Then they are those of that customer, as they are now. The list has only
mails that your role may read, and none with a link or a code that let somebody in. Passwords are dots. Until you change a text, it is the one that comes with wsctl. **Send test mail** sends what is in the form to your own
address. The menu at the top has **Restore default text**, and **Switch off**, which stops a mail for everyone, so think
twice about those with a code to sign in or a link to choose a password. The mails with a link that lets somebody in, and
those that warn of a changed sign-in, address or owner, are changed only by a role with **Everything**.

wsctl keeps what a text was: **Earlier texts** says who changed it when. Open one, and it stands beside the text of
today, passage by passage. Tick what you want back and save. **Compare with default text** does the same with the words
that come with wsctl. When an update of wsctl brings other words for a text that you have changed, the list says **New
default text**. Look at them there and take over what you like. **Keep own text** says that you have seen them.

The mails of wsctl are records. The subject says what has happened, and stands above the mail as its title. Then come the
values, each with its name, and at the end a button to the page where the reader goes on. Nobody is greeted or thanked. A
sentence is only there where a value is not enough, such as when the reader may have to act because somebody else has signed in.

That is also how you change them:

- **Subject** is what a list of mails shows. **Title** stands above the mail. Leave it empty, and that is the subject.
- **Values** has a row for each value, with its name and what it says. Drag a row by its grip to put it elsewhere, or press the
  grip, choose a place with the arrow keys and press it again. **Shown** says whether the row is always there, or only if there is a
  value: a service without a domain needs no row for one.
- **Text** is for sentences, before or after the values, and **Button** leads to the page of the mail. Each can be added and
  taken out.

To have wsctl fill something in, type `{` in a field or press the plus at its end, and choose. Beside each name stands what
it is in the mail that you see.

A [template of your own](#custom-templates) is one text, which can be a letter all the same, and so is what stands under **Text**.
Texts are plain, without HTML. Words in double braces are replaced. This is the whole of it:

```text
Service: {{product}}{{#domain}}, {{domain}}{{/domain}}
Due date: {{dueOn}}

{{link}}
```

- `{{product}}` becomes the name of the product.
- What stands between `{{#domain}}` and `{{/domain}}` is only sent if there is a domain, and between `{{^domain}}` and
  `{{/domain}}` only if there is none.
- Every mail knows `{{greeting}}`, `{{name}}`, `{{company}}` and `{{signature}}`.
- Some words are lists, such as `{{#lines}}` in the mails about orders, invoices and quotes. What stands between it and
  `{{/lines}}` is said once for each entry, and there you can insert what an entry has, but no other list:

```text
{{#lines}}
- {{description}}: {{amount}}
{{/lines}}
```

- [Custom fields](fields.md) are named by their key: `{{fields.tax_office}}` is what the customer filled in, and in mails about a
  service `{{serviceFields.project}}` is what was filled in for that. One that is empty or not there says nothing, and passwords
  and what is only for staff never do. `{{#fields.tax_office}}` and `{{/fields.tax_office}}` keep a sentence for those who filled it in.

A text with a word that the mail does not know is refused, so a typing error never reaches a customer.

### How a text becomes a mail

The lines of a text decide how the mail looks. None of this needs a mark of its own:

| A line that only has                                                             | becomes                                                                                                                                                      |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `# ` and some words, as the first line of all                                    | the title of the mail, where that is not to be its subject. In a mail about a ticket the subject is that of the ticket, and the title says what has happened |
| a name, a colon and a value, such as `Due date: {{dueOn}}`                       | a row in which the name stands in front of the value                                                                                                         |
| a name, a colon and what somebody gets in with, such as `Password: {{password}}` | the same in letters that nobody mixes up. One press on it marks all of it, to be copied                                                                      |
| `{{items}}`                                                                      | a table with what each line costs at its end. `Total: {{total}}` in the line below is its last row                                                           |
| `{{code}}`                                                                       | the code in large letters                                                                                                                                    |
| `{{message}}`, in mails about tickets, quotes and projects                       | the message as its page shows it, with its links, lists and code. A line above it says who has written it                                                    |
| `{{link}}`                                                                       | a button that says what it leads to, such as **View invoice**                                                                                                |

Within a sentence, each of them is a word like any other. Whoever reads mails without HTML gets the text just as it is written
here, with the address in full.

Lists of mails show the beginning of a mail beside its subject. wsctl makes that of your text as well: of what it says up to the
button, without the greeting. It is above the mail beside your text. A password or a link that lets somebody in is never in it, as
it also stands on the screen of a locked telephone.

### Sender, copies and files

Each mail can have its own sender, people who get a copy, and up to ten files that go along. They are below its text, under
**Sender, copies and files**.

- Your mail server has to accept another **Address of the sender**. Answers go to that address as well, except for mails about
  tickets.
- The readers see who is under **Copies to**, but not who is under **Blind copies to**. When a mail goes to a customer and to their contacts,
  each address gets one copy, in the language of the customer.
- Copies come without passwords and without links with which someone gets into an account.
- An address whose [mailbox wsctl reads](#from-a-mailbox) gets no copies, because they would become tickets.

### Around every mail

In **Settings → Mails** are the texts that stand above and below every mail to customers, and the **Signature**. That ends every
mail that wsctl sends to customers, or stands where a text says `{{signature}}`. Each can be in any language. Without a
signature of yours the mails of wsctl have none, and `{{signature}}` becomes a greeting with the name of your company.

Below every mail to customers are the name and the address of your company, the links of your pages, and a link to
[the state of the network](content.md#mails-about-the-network) for whoever may see that. If [customers choose which mails they
get](#what-is-sent-and-to-whom), a link leads the owner of an account there.

**Copy of every mail** is an address that gets all that wsctl sends, for an archive. Your tests are not among it.

## Write to customers

- **Write mail** on the page of a customer is for one of them. The same on the page of a service, a domain or an invoice
  is for its customer, and the text can insert what there is to say about it. A mail about an invoice has its files with
  it, as the mails of wsctl do.
- [Campaigns](#campaigns) in **Customers → Mailings** are for many: for all, or for those who meet conditions, such as
  everybody on one server. They go out in portions that you can stop.
- [Follow-ups](#follow-ups) are there too. They go out by themselves, some days before or after something.
- Tick some in **Customers → Customers**, and **Write mail** goes to those.
- **Write to customers** in the list of orders is for those who placed the orders that you chose there.

The text can insert the same words as a template. In a mail to a customer these are lists of their services, their domains and
the invoices that they still have to pay.

A mail to one customer goes to the owner of the account and to the contacts who get copies of such mails. Under
**Recipients in the account** you can tick others or fewer instead. It says there who does not see in the account what the mail
is about, such as an invoice: they get it all the same if you tick them. News and offers still go only to an owner who wants
them. Under **Attached files of the account** you choose files that you keep in the account, under **Files** of the
customer.

### Send a mail again

Every mail that a customer got is under **Mails** of the customer, and among **Operations → Records → Sent mails**. **Send
again** makes it anew from what it was about: choose who of the account gets it and in which language, and see it before it
goes out. A contact can have it if they get copies of such mails or may see in the account what it is about: a mail about an
invoice does not go to somebody who is there for support only. It has the files that it had, as they are now. Mails with a link that lets somebody in, such as those for a new
password, cannot go again, as nobody else may have that link: those who need one ask for a new one.

Here and in **Operations → Records → Sent mails** everybody finds the mails that tell of what they may see: those about
invoices, payments and quotes need **Billing**, those about services and domains **Services**, those about orders **Orders**, and
those about the account and signing in **Customers**. Mails about a ticket or a project are for whoever sees that one.

### Mails that come back

A mail server that takes a mail and cannot deliver it after all writes a report to the sender. wsctl understands these reports
if it [reads the mailbox](#from-a-mailbox) of the address from which it sends, or is [handed](#from-the-mail-server) what
arrives there. Otherwise a mail that came back counts as sent, as wsctl cannot know better.

- The mail is then **Came back** in **Operations → Records → Sent mails**, with what the server said, and so it is with
  the notices of a domain and in a [campaign](#campaigns).
- Whoever chose **Mails to customers that came back** in their profile gets a mail about it, unless another mail to the same
  address came back within the last 30 days. It names the address and leads to the mail, which opens for whoever may
  read it. Mails of campaigns are only counted there.
- **Operations → Status → Health** says how many came back in the last seven days.
- The event **Mail came back** can [tell a program](notifications.md).

wsctl still sends to such an address, as only you can find out whether it is wrong or the mailbox was full. Ask the customer
for another one: nobody reads the invoices that go there.

A report is known by its form, which RFC 3464 describes, and by the ID of the mail that it is about. What servers write in
other forms, and reports of mails that wsctl did not send, are **Ignored** among the received mails. That a mail is only late
is not noted.

### Custom templates

What you write again and again, write once: **New template** in **Settings → Mail templates** makes one, which then
stands under **Custom**. Say first what it is about, as that decides what you can insert: a customer, a service, a domain,
an invoice or a project. It can begin with the texts of another template, such as those of **Service ready** for a product
with a welcome of its own. Then choose it under **Template** when you
write a mail, and change what is different this time. Its sender, its copies and its files go with the mail. Whoever may
change the setup can also keep what they just wrote with **Save as template**, named by its subject.

**Template** also offers the texts of the messages of wsctl that fit, such as **Payment reminder** for a mail about an
invoice, in the words that you gave them. Only their text is taken.

A template about a service can also welcome customers or take leave of them. Choose it at the product: as its welcome it takes
the place of **Service ready**, as its farewell the one of **Service ended**. The page of the template says under **Use**
which products have it.

### News and offers

Mark the mail with **News or offer** if it is one. Then only those get it who have said that they want such mails, and
each has a link to unsubscribe. The law of many countries demands both. Closed accounts never get any of these mails.

Customers choose how many they want: **All**, **One per quarter** or **None**. The link in each mail leads to that choice without
signing in, and it is in their profile and in yours of them. The button with which a mail program unsubscribes ends all of them
at once. The choice is about news and offers alone, as invoices and what concerns a service have to arrive.

Whoever wants one per quarter gets the first that is sent in it, and is passed over by all others until the next quarter begins, in
the time zone of your company. A follow-up that they miss that way does not reach them later. Once an account has another
address, a link that went to the one before can still end the news, and nothing else.

Each customer gets the text in their language, and where that is missing, the first one. **Send test mail** sends you the text
of one language with your own name in it.

### Conditions

Campaigns and follow-ups say whom they mean in the same way. What you leave empty makes no difference, and of several ticks in
one list one has to apply:

- the status of the account, its group, the country of its address, its language, and the days between which it was
  registered,
- services: of which products, with which running add-ons, on which servers, in which billing cycles and statuses, and how
  many of them, at least and at most; zero for both means those who have none,
- domains: with which extensions, in which statuses, and how many,
- [custom fields](fields.md) of customers: that one is filled in or ticked, or has one of some values.

Every condition must apply. To mean those who have Starter and no Business, add two conditions on services. Below the
conditions stands how many customers they mean at the moment.

A group, a product, an add-on, a server or a custom field that a condition names cannot be deleted while a follow-up or a campaign that has not
begun names it.

### Campaigns

**Customers → Mailings** has all mails to many in one list: first what is on its way or planned, then the follow-ups, then the
drafts and what was sent, with whom each is for, who has written it, how many are done and how many failed.

A campaign is a draft until you send it, and until then you can change everything on its page. Its figures say how many customers
the conditions match, and how many of them get no mail:

- **Skipped** are those who want no news, or have had their one of this quarter, if the mail is one, and those whose last mail [came back](#mails-that-come-back).
  They are in again as soon as a later mail arrives at their address.
- **Left out** are those whom you have taken out by hand. Press the number of **Recipients** to see everybody by name, look for
  somebody, and leave them out or take them in again. The conditions stay as they are.

The button with the number of mails asks once more before anything goes out: it says in how many portions and how long that takes,
and in which language each customer reads the mail. Enter a **Start time**, or leave it empty to begin in two minutes. Until
it begins, **Back to draft** takes it back, and nobody has got anything. What is not saved yet has to be saved before.

When it begins, wsctl settles who gets it: those whom the conditions mean at that moment. Who becomes a customer
afterwards does not get it, and who closes the account, does not want news any more or gets other news for the quarter before it
is their turn is skipped.

It then goes out in portions: **Customers per portion**, and after **Minutes between portions** the next. The page of
the campaign shows a square for each customer and when each portion went out, how many are waiting, on their way, sent, came back,
failed and skipped, and for each customer the language, the portion, what became of the mail and why it failed. You can **Pause**, or
**End early**, after which nobody else gets it. While it is paused, you can change the portions before you press **Resume**, and
have the mails that failed sent once more. **Send failed mails again** does that also when a campaign is over. Nobody gets a mail
twice. **Duplicate** starts a new draft with the same conditions and text, so a campaign can be sent again to whoever is meant then.

What the campaign has brought about stands there too. Whoever answers the mail writes to a department, and the ticket that
comes of it stands beside their name, for staff who may see it. If the mail was one with news, those are counted who have ended the
news within 14 days. wsctl does not find out who has opened a mail or followed a link in it.

A campaign pauses by itself if too many of its mails do not arrive, as mail servers think less of a sender whose mails often
reach nobody. That is its **Failure limit** in percent, which counts once ten mails or more are through; without one it goes on
whatever happens. The page then says what the mail server answered, and after **Resume** it counts anew.
It also pauses if the next mails cannot be prepared, and one that cannot begin at its time is a draft again. The staff who want to
know of failed tasks get a mail with the reason each time.

### Follow-ups

A follow-up goes out with the [daily work](operating.md#the-daily-work), a number of days

- after somebody has registered,
- after an order with services that you name was accepted,
- before a service that you name is renewed, or
- after a service that you name has ended, whether it was deleted or cancelled.

Each customer gets it once for each such event: once per order, once per renewal, once per service that ended. It applies
from the day on which you turn it on; what happened before is not made up for, also when you turn it off and on again. If
the daily work did not run for some days, the next one sends what was due on them.

The page of a follow-up says who gets it in the next 60 days, on which day and for which service, as far as that is known today: of
a service only the next renewal counts. **Skip** leaves out one of these mails, and until its day has passed you can take it
in again. Below them stand the mails that went out, with what became of each and the ticket in which somebody has answered.
**Switch off** and **Switch on** need no form. While you fill in the form, the same list shows whom your conditions mean.

A follow-up that names services can still have conditions on the customer: to win back those whose service has ended and who
have no other, add a condition on active services with zero for both.

To keep a list of addresses at a service for newsletters instead, let wsctl [tell a
program](notifications.md#what-is-sent-and-what-never-is) when an account is made, changed or closed.

## Mail accounts

**Settings → Mail** has the accounts at mail servers that wsctl uses, for two things:

- **Tickets for department**: wsctl reads the mailbox and makes [tickets](#from-a-mailbox) of what arrives.
- **Send all mails from this account**: everything that wsctl sends goes out through it, from its address. Only one
  account does this. It takes precedence over `WSCTL_SMTP_HOST`.

An account can do both. The form begins with the address: from the DNS of its domain wsctl sees whether Google or Microsoft
keeps the mailbox, or which servers the domain names for it, and fills in what it can. You can change all of it.

Before an account is saved, wsctl signs in at its servers, so that one which does not work is not there.
**Test** does it again at any time, sends you a mail if wsctl sends from the account, and reads its mailbox.
As links to sign in go out through these accounts, only a role with **Everything** changes them.

| Provider                      | What you enter                                                                                                                                           |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A mail server with a password | Its servers under **Reading (IMAP)** and **Sending (SMTP)**, or one of them, and the password                                                            |
| Google                        | The client ID and the client secret of an OAuth client. Its type is web application                                                                      |
| Microsoft 365                 | The tenant, the client ID and the client secret of an app registration                                                                                   |
| Another provider with OAuth 2 | Its servers, its addresses for the consent and for tokens, the scopes, the client ID and the client secret                                               |
| Mailgun, SendGrid, SparkPost  | The password of an SMTP user, or an API key that may send, and the region where the provider has one. The domain of the address has to be verified there |

wsctl seals passwords, keys and tokens with the [secret key](configuration.md#the-secret-key). Nobody sees them again on
the pages. POP3 is not supported.

The page of an account has when something last went well, how each of the last 30 days went, and the last test. Of a mailbox
that wsctl reads it says how many mails came today, how many of them were not accepted, and when it is read next. Its last
mails are listed with the ticket that each has become, or with the reason why it did not. Of the account that sends it says
how many mails left today and how many came back in 30 days. Below are the mails that nobody got, and the
records of its domain for SPF and DMARC, with the text of one that is missing where wsctl can know it.

If the password or the client secret ends some day, enter that day as **Valid until**. wsctl tells the staff [two weeks
before](integrations.md#a-key-that-ends).

### Google and Microsoft

These let a program into a mailbox only if its owner consents. The form shows the address to which people come back from there,
such as `https://my.example.com/api/mail-accounts/consent`. Enter it at the provider exactly like that.

- **Google:** in the Google Cloud console, enable the Gmail API, and make an OAuth client for a web application with that
  address as redirect URI. The scope is `https://mail.google.com/`. If the app is internal to your Google Workspace, it needs
  no review. The consent for an external app that is still in testing ends after seven days.
- **Microsoft 365:** in Microsoft Entra, register an app with that address as redirect URI of the platform web. Give it the
  delegated permissions `IMAP.AccessAsUser.All`, `SMTP.Send` and `offline_access`, and make a client secret. To send, the
  mailbox needs authenticated SMTP, which is off in many organizations. A client secret ends after two years at the latest:
  enter that day as **Valid until**, and **Replace** the secret before it.

Save the account, then press **Sign in at the provider** and sign in there **as the mailbox**, not as yourself. wsctl
renews the consent by itself from then on. If the owner takes it back, the account shows what the provider said, and you
sign in once more. The same is necessary after a change of the address or the client ID.

## Tickets by mail

Customers can write to your support address, and can answer mails about tickets. wsctl makes a ticket of each message,
or adds it to the one that it answers.

There are two ways for that. They can be used at the same time, for different departments:

- wsctl takes the messages out of [a mailbox](#from-a-mailbox). This needs nothing but the mailbox.
- Your mail server [hands them over](#from-the-mail-server). Then they are in wsctl at once, and the mail server tells a
  sender why a message was refused.

### From a mailbox

Make a mailbox for the department that nothing else reads, and add it as a [mail account](#mail-accounts) with **Tickets
for department**. wsctl looks into it every two minutes, and takes out up to 50 messages in one go.

**Every message is deleted from the mailbox** once wsctl has it in its database. Whatever arrives there is for the
department, even if it was written to another address. If the department has no address yet, it gets that of the
mailbox.

- If wsctl was interrupted, a message is neither lost nor in wsctl twice.
- A message that wsctl does not accept is in **Operations → Records → Received mails** all the same. If it is too large
  or empty, if the department is for **Customers only** or takes no **New tickets by mail**, or if the ticket is closed,
  its sender gets a mail that says so, at most three within a day.
- If the mailbox cannot be read, wsctl asks again less and less often, at least once an hour. After five times the staff
  get a mail, and the account shows what the server said.
- If a single message cannot be read or filed, it stays in the mailbox, and the others do not wait for it. wsctl tries
  it again by itself for about three hours. After that it is in **Operations → Status → Health** as **Take in a
  mail**, and the staff get a mail about it. Press **Try again** there once the cause is gone, or answer the message in
  the mailbox and delete it.
- If the mail server does not delete a message that wsctl has, the staff get a mail as well. wsctl goes on reading the
  mailbox, and takes in no message twice.
- wsctl does not write to the mailbox when there is something new in a ticket, as it would only read that itself. The
  staff are told at their own addresses.

### From the mail server

1. Give the department its address in **Settings → Departments**, and further ones if it has several.
2. Let your mail server pass the messages for these addresses to `wsctl receive` on standard input. It needs the same
   variables as `wsctl serve`, and should run as the same user, as it stores attachments.

A script, such as `/usr/local/bin/wsctl-receive`:

```bash
#!/bin/sh
set -a
. /etc/wsctl/wsctl.env
exec /usr/bin/node /opt/wsctl/src/main.ts receive
```

With Postfix, a transport of its own runs the script as the user `wsctl`:

```ini
# /etc/postfix/master.cf
wsctl unix - n n - 4 pipe
  flags=DRhu user=wsctl argv=/usr/local/bin/wsctl-receive

# /etc/postfix/main.cf
transport_maps = hash:/etc/postfix/transport
wsctl_destination_recipient_limit = 1

# /etc/postfix/transport
support@example.com wsctl:
```

Run `postmap /etc/postfix/transport` after that and reload Postfix. The address has to be one that Postfix takes mail for. If
a script in `/etc/aliases` starts the command instead, Postfix runs it as `nobody`, who can read neither the file with the
variables nor store anything.

wsctl also tells the address of the department about a new message. If everything for it goes into wsctl, that mail
comes back, and wsctl ignores it. The staff are told at their own addresses in any case.

The exit code tells the mail server what became of the message. The command says nothing of what is broken, as the mail server sends on
to the sender what it says. Look with [`doctor`](installation.md#check-it), or add `--log-level debug` for as long as you need it.

| Code | Meaning                                                                                                                  |
| ---- | ------------------------------------------------------------------------------------------------------------------------ |
| 0    | It is in a ticket, or was [ignored](#what-became-of-a-mail)                                                              |
| 65   | It cannot be read, is larger than 32 MiB, is empty, or does not say who sent it                                          |
| 67   | No department has this address                                                                                           |
| 75   | Try again later, for example because the database is not there                                                           |
| 77   | The department is for **Customers only**, and the sender is none, or the ticket is closed and mails do not open it again |
| 77   | The department takes no **New tickets by mail**, and the message answers no ticket                                       |

### How wsctl reads a message

- An answer is known by the number of the ticket in its subject, such as `[#TK2NJGA4]`, or else by what its headers say that it
  answers. It is added at once if its sender has a part in that ticket. From anyone else it
  [waits for the staff](#mails-from-others).
- It opens a closed ticket again. Switch off **Reopen closed tickets by mail** in **Settings → Support** to have it
  refused instead. Its sender is told to write a new message.
- A message that answers no ticket opens a new one, unless the department takes no **New tickets by mail**. Then its
  sender is told to write on your website.
- A message from the address of a customer, or of a member who may use support, belongs to their account, once they have
  shown that [the address is theirs](security.md#whose-an-address-is). If the member is limited to [one
  website](security.md#how-far-a-member-gets), an answer to a ticket about something else waits for a decision, like that of a stranger.
- Mails about tickets begin with the line "Please write your answer above this line", in the language of the reader. What
  stands below it is left out, with the words by which a mail program introduces what it quotes. If somebody answers below
  the quotation, or passes a mail on, nothing is lost: the text is taken as it is.
- Automatic answers, mailing lists and reports about mails that did not arrive are ignored, so that two programs do not write
  to each other without end.
- Attachments of a type or size that you do not allow are left out. The text is taken all the same.
- A confirmation goes to the sender, for at most five tickets within an hour.
- With **Copies to Cc addresses of mails** in the settings, these people get the answers as well and can write to the
  ticket, up to 20 of them. They hear nothing before someone of the staff has answered. This works only for mails of which your
  mail server notes in `Authentication-Results` that DMARC has passed: anybody could write under the address of a customer
  otherwise, and have your answers sent to themselves. Customers can also name such people
  [on the page of the ticket](support.md#what-customers-do-in-a-ticket).

### What became of a mail

**Operations → Records → Received mails** has every mail that came in, with its whole text, and what became of it:

- **New ticket** and **Answer** lead to the ticket. There, **Whole mail** leads back, for example to what was left out below
  an answer.
- **Held**: its sender [has no part there](#mails-from-others).
- **Ignored**: a program wrote it, it says that a mail of yours [came back](#mails-that-come-back), it came from an address of your own, it is [unwanted](#unwanted-mail), or its sender has
  written ten mails within 15 minutes already.
- **Refused**: the mail server has told its sender why, or a mail has. The files of such a mail are not kept.

A mail that was ignored or refused can still become a ticket. On its page, choose the customer whom it is from, or take its
sender for a guest, and then the department and who takes care of it. The department is the one that the mail was sent to.
If the sender is not known in the account, **Save the sender as a contact** has wsctl recognise them from then on, with no
rights in the account. Otherwise they get only copies of this ticket. **Block sender** ignores what the address sends from
then on.

Whoever works for some departments finds only the mails to those, and the ones in tickets that they see. A mail that was
written to no department is for those who work for all of them.

Mails leave the log after the time that **Settings → Data retention** has for them, except those that still wait. What is in a ticket stays there.

### Mails from others

Someone answers from another address, or a colleague to whom they have passed the mail on. wsctl cannot know whether
they may write there. So it puts the mail into the ticket where only the staff see it, and tells them. On the page of
the ticket you can

- **Accept** the mail, so that everyone in the ticket sees it,
- **Accept and send copies**, so that its sender gets the answers from now on and can write to the ticket,
- **Decline** it, or **Block sender**.

The same happens to a mail of a customer if your mail server notes in `Authentication-Results` that DMARC has failed, as its
sender is probably forged.

### Unwanted mail

**Settings → Unwanted mail** has filters: the address of a sender, everyone at `@example.com`, the beginning of a
subject, such as the mark of a spam filter, or words in the subject or the text. A mail that matches one is ignored, and
stands in the log with the filter that applied. **Block sender** in a ticket adds a filter for an address. Capital and
small letters are the same to a filter, and the answers of your staff to mails of wsctl are always taken. Filters are
for mails only: whoever is blocked can still use the pages.

### Staff answer by mail

Whoever gets a mail about a message in a ticket can simply answer it. The answer goes to the customer under the name of the
administrator, as if it was written on the page, and the ticket is **Answered**. It stands there as it was written, without
the signature, as the mail has one of its own.

Mails about a note in which you are named, about what colleagues did in a ticket that you watch, and about a mail that waits
cannot be answered in this way: the customer knows nothing of them. An answer to one of these waits in the ticket like a mail
from a stranger.

Such a mail has a mark in its headers that only wsctl can make, and that the answer repeats. It is good for one
administrator and one ticket, for 30 days. So an answer only counts as one of the staff if

- it answers the mail that wsctl sent to this administrator, from the same address,
- the administrator can still sign in, and may see the ticket,
- it goes to the department that the ticket is in, and is not a mail that was passed on.

Anything else from that address is treated like a message from a stranger, so that it waits in the ticket. The department needs
an **E-mail address** for this, as answers go there.

**wsctl believes that a message is from whom it says.** Your mail server has to check that, with SPF, DKIM and DMARC,
and to turn away what fails. Otherwise anyone could write into the tickets of a customer whose number they know.
