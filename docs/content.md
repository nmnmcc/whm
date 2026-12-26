---
title: Help, news and network status
description: How help articles, files to download, pictures, news and the state of your network reach readers, and who sees them.
order: 9
---

Under **Help** customers find articles, and files that they can have. Both stand in the same categories. What staff
write there can be in all seven languages of wsctl, and whoever has no text in their own gets the one in the language of
your company.

## Categories

A category is made first, as everything else stands in one. All of them stand beside the articles under **Support → Help
articles**, each with the number of its articles, and choosing one shows only those. A category can be within another one. Drag
them by their handles into the order that readers find them in, or move them with the arrow keys once a handle has the focus and
the space bar was pressed.

The pencil beside a category leads to its name, its place and its readers. If a change shows articles or files to others than now,
the form says how many. A category that has something in it can only be deleted if you choose where that goes: its articles, its
files and the categories within it.

Readers see the outermost categories, each with its five articles that are read most. The page of such a category has everything in
it, with a part for each category within.

## Who sees it

Each category, article and file says who can see it:

| Who                 | What that means                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------ |
| Everyone            | Also visitors and search engines                                                                 |
| Signed-in customers | Customers and their contacts. A visitor who follows a link to it signs in first and gets it then |
| Only staff          | Nobody finds it, and whoever has the address is told that nothing is there                       |

Nobody sees more of what is in a category than of the category itself: an article for everyone is for customers only as long as it
stands in a category that is.

## Articles

A new article is written in one language, and is a **draft** that nobody but staff sees. **Publish** shows it to its readers, and a
time under **Published from** does that by itself. Until then it is **planned**. Take the time out, and the article is a draft again.

What you save of an article that readers see already is **unpublished**. It has a mark at its language, readers go on seeing the
text before it, and **Publish** has them see everything that was written since, in all languages at once. **Undo** drops what was
written in one language.

The list has a view for each state, and says of each article in which languages there is a text.

Texts are written in [Markdown](https://commonmark.org/help/). The buttons above the field set its marks and show how it will
look. Products, news and the state of the network have the same.

**Tags** are single words. The search finds an article by them as by its title, and an article leads to the five others that share
the most tags with it.

Beside an article stand its headings, once there are two, and the [files](#files-to-download) to which its text has links. Such a
link can be chosen above the text, under **Files to download**.

At the end, readers say whether the article helped them, and see how many have said so. It counts how often an article was read, too,
and each reader once a day. These numbers can be changed under **Views and votes**, for example for an article that came from
elsewhere.

Once somebody can read at least ten articles, their help has a list of the five that are read most.

### Translations

An article has one original, in the language that it was begun in. Every other text is a translation of it and is written beside it,
paragraph by paragraph. An empty line parts two paragraphs. If the original changes, wsctl shows at the paragraphs concerned what
they said and what they say now, and calls the translation **outdated** until you have changed these paragraphs, or have chosen **Mark
as up to date** where nothing has to change. An article with such a translation stands in the view **Outdated translation**. You
can also save a part of a translation. What is missing in it is shown to whoever goes on with it.

Readers get the outdated translation until you publish a newer one. If they should rather read the original meanwhile, choose
that for **Shown while a translation is outdated** under **Settings → Help, news and network**.

A translation can be deleted, and the original only together with its article.

### Settings for mail programs

Where a line of an article is `::MailSettings`, readers find what their mail program has to be told: the user name, the servers for
incoming and outgoing mail, and the ports. Choose it above the text, under **For readers**. Customers who are signed in pick one of
their mailboxes, and get its values to copy. The mailboxes are those that the [panels](integrations.md) tell. Everybody else reads
what is the same for all.

## The search

People find articles, files and, once they are signed in, their own tickets by the words of a question. What has them in its title or its tags
comes first.

What nobody has found stands below the list of the **articles**, for 30 days: what was looked for, in which language, and how
often. It does not say by whom, and somebody who looks for the same several times a day counts once. It tells you what to write next.

## Support hours

If the hours of the support are [shown to customers](support.md#when-an-answer-is-due), they stand in the help too, with the holidays that come next.

## Pictures

A text can show pictures that you have added under **Support → Files → Pictures**, or beside the article that you write. Put the
cursor where the picture shall stand, and choose it above the text. Its name is what people hear who cannot see it, so give it
one that says what it shows, under **Edit**. Texts that show it already keep the name that it had. GIF, JPEG, PNG and WebP are
taken, with up to 10 MB each.

The page says of each picture how large it is and where it is **used**: in how many articles, news, tickets and other texts that
staff write, drafts included. Mails that were sent and earlier versions of a text do not count. **Replace** puts another file in
the place of a picture, and every text shows that one from then on. The view **Unused** has those that no text shows, and several
of them can be deleted together. If a text shows one of them by then, it stays.

A picture can be seen by everybody who has its address, also if only customers can read the text around it. In mails there is a
link in its place. Pictures at other sites become links too, as those sites would learn who reads your texts.

## Files to download

A file lies at your installation, or you enter the **address** where it is. Besides the readers above, it can be for **customers with
one of certain products** or add-ons. They have it for as long as such a service is active, and find it both in the help and on the
page of the service. Others do not learn that it exists. Contacts need access to the services of their customer.

**Support → Files** lists them all, with a view for each kind of readers. For a file of certain products it says how many
running services give it to their customers, to staff who may see services. wsctl counts how often each file was downloaded, once
a day for each visitor. Choose the title of a file to change it.

Files can have up to 100 MB, unless you change that under **Settings → Help, news and network**. The web server in front
of wsctl must [let uploads of that size through](installation.md#put-a-web-server-in-front). To replace a file, choose
another one. Its address stays the same. The old file is kept for 30 days, and staff can download it until then under
**Versions**.

With the [daily work](operating.md#the-daily-work) wsctl looks whether each file can still be downloaded. It asks the servers of
files that lie elsewhere for their state and does not load the file. The column **Link** has what it found: **OK**, the status with
which the server refused, such as 404, **No answer**, or **File missing** for one that should lie at your installation. The
overview tells how many cannot be downloaded.

## News

Under **Support → News** you write what your customers shall know. News begins as a **draft**, which only staff see. **Publish** shows
it at once, and a time under **Published from** does that by itself. Until then it is **planned**. **Make a draft** takes it back from its
readers. The list has a view for each state, and drafts and what is planned stand first.

Each language has a tab of its own, and the boxes in the list say in which languages there is a text. Whoever reads another
language gets one that there is.

News can be for **everyone** or for **signed-in customers**. **Shown in** says where they come across it: on the **news page**, on the
**home page**, and in the **feed**, which has only what is for everyone. Whoever has its address reads it even if it is shown nowhere.

### What news tells of

**Linked to** leads from a piece of news to the product, the price change or the network issue of which it tells. It is
chosen already if you begin with **New announcement** on the page of one of them. News that is a draft or planned can wait for that:

- News of a product is published when the product goes on sale.
- News of a price change is published when customers are told of it, or on the day on which the store has the new prices.
- News of a network issue is published with the first update that you write about the issue.

If the news has a time of its own that comes first, it is published then. Only staff who may see the product, the price change or
the network issue read its name.

### What readers find

Once there is news from more than one month, readers can look at each of them, as the clocks of your company show it.

The page of each piece names whoever of your staff has written it, and some of what came shortly before and after it. From there
readers copy its address or send it by mail. Customers who are signed in switch [news and offers by mail](mail.md#news-and-offers) on and off
beside the news. The log keeps when they did so.

The list says under **Views** how often each piece was read. Each reader counts once a day.

Programs can follow the news, too. Each language has a **feed** in the Atom format, which every feed reader knows. Browsers and
readers find it by themselves on the page with the news, where there is also a link to it.

Under **Settings → Help, news and network** you choose the networks on which readers can **share** news. Below each
piece of news there is a plain link to them then. No script of these networks is in your pages, and they learn nothing
of who reads them.

## Network status

Under **Operations → Network issues** you tell what does not work and what you plan. An issue says which **server** it is about,
what of that server is **affected**, such as the web or the mail, and when it began. All else is told by its **updates**. Each
says how far you are, when it will be over, and by when you tell more. An update stays as you wrote it, so readers can follow what
happened when. What was wrong in one is put right by the next.

When [a server does not answer](#how-the-servers-are), its page has **New network issue**. The form has the server then, what of
it does not answer, and since when. Nobody but staff is told anything before you publish it. **Draft for staff only** keeps an
issue without an update, until its first one is published on its page.

Work that you plan can come from the [calendar](operating.md#calendar) as well: an event at a server is published there, and stays in
the calendar as this issue.

An issue that is **Scheduled** is over at its end. All others last until you **close** them, or until an update says that they are
resolved. They ended at the time that you enter there, or right then if you enter none. If wsctl has seen the server come back, it
suggests that time.

Once it is over, a **summary** can say what had happened and why, with the **measures** that you take so that it does not happen
again, and which of them are done. Readers see it as soon as it is published.

The page of an issue has beside its updates what became of [the mails](#mails-about-the-network), and what else happened on that
server between its begin and its end: jobs that failed for good, and the tickets of customers about their services there. Staff
see of that what they may see elsewhere. The list has also how the servers were in the last 90 days, as customers see it on the
page about the network.

Each issue has a public page of its own, whose address stays the same, so mails and answers in tickets link to it. The page about the
network has first what is wrong now, then the servers, what is planned and what is over. Customers see with each issue and each
server which of their own services are there.

Two addresses are for programs, in each language:

- A **feed** in the Atom format, in which an issue is new again with each update.
- A **calendar** with the planned work, which calendar programs can subscribe to at `/api/calendars/maintenance?language=en`. The
  link beside each piece of work has only that one in it.

**Every page** tells of what is wrong now, and from seven days before of what is planned, with a link to the page of the issue. Whoever has
read it can close the notice, and does not see it again in that browser. Visitors are told of all issues. Customers are told only
what concerns them: issues about a **server** on which they have an active or suspended service, and issues without a server.
What is wrong with the server of a service also stands on the page of that service.

Who sees the network status is a setting under **Settings → Help, news and network**: everyone, only whoever is signed
in, or only staff. Programs that read feeds cannot sign in, so there is a feed only if everyone may see it, and calendar programs
can subscribe only then. Customers hear in any case of trouble with a server that they use, and can open the page of it.

### Mails about the network

**Mail it to customers**, below each update, sends it to those who follow the network. How many that are stands beside it, and
for a new issue also in which languages they read. A summary goes out by itself when it is published first. Of planned work
wsctl tells again seven days before and one day before, with the [daily work](operating.md#the-daily-work), unless a mail about
it has gone out since.

An account follows the servers on which it has an active or suspended service, and hears of outages and planned work. An issue
without a server goes to all who have such a service. With **Notifications** on the page about the network, the owner of an account
chooses other servers, whether summaries come too, and who gets the mails: the address of the account and any of its contacts. The
page of an issue has **Subscribe** and **Unsubscribe** for that issue alone.

Visitors can follow the network as well, if everyone may see it. They enter an address, and get a mail with a link that they have to
confirm within a day, so nobody can sign up somebody else. They hear of outages and planned work of all servers, in the language in
which they signed up. Each mail has a link that ends them.

If only staff see the network status, a mail goes to those with a service on the server that it is about, and nobody chooses anything.

### How the servers were

For each server that has a **name for customers** the page shows the last 90 days, with a bar for each day, and for how much of that
time the server was there. Both come from what you have told: every issue about the server that is an **outage** counts from its
begin to its end, and planned work does not count. Outages at the same time count once. So an outage of which you tell nobody is
not in there, and one that you took back by deleting the issue is not either.

### How the servers are

wsctl can look every minute whether a server works, as long as **Check servers every minute** in **Settings →
Automation** is on. Enter at the server, under **Operations → Servers**:

- **Name for customers**: by it the network status lists the server. Without it nobody but staff sees how it is.
- **Checks every minute**: wsctl tries to connect to the host name of the server, from the machine on which it runs
  itself. Web means port 443, mail port 993, FTP port 21. What does not take a connection three times in a row counts as
  not available. The staff [get a mail](mail.md#what-is-sent-and-to-whom) when that happens and when the server answers
  again, **Operations → Status → Health** shows it for as long as it lasts, and [notifications](notifications.md) can
  tell others.
- **Status address**: an address on the server that answers with its load, with the seconds since it was started and, if
  you like, with how much of its storage is taken, in megabytes. Only the staff see the storage.

```json
{ "load": 0.42, "uptime": 1234567.8, "storage": { "used": 1400000, "size": 4000000 } }
```

On Linux, a line in `/etc/cron.d/wsctl-status` is enough to write such a file where your web server finds it:

```bash
* * * * * root (read l _ < /proc/loadavg; read u _ < /proc/uptime; set -- $(df -BM --output=used,size /home | tail -1 | tr -d M); echo "{\"load\": $l, \"uptime\": $u, \"storage\": {\"used\": $1, \"size\": $2}}") > /var/www/html/status.json
```

Visitors get what wsctl has found out, and never ask your servers themselves. If a server no longer answers at its
status address, its load disappears until it does.
