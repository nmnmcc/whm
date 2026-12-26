---
title: Your look and your words
description: How pages, mails, invoices and quotes get your colour, your logo, your order and your words.
order: 7.5
---

Customers should see your company, not the program that it uses. What makes the difference is in **Settings → Look**.

## Colour, shades and corners

You choose one **Colour**, and wsctl makes all others from it: for buttons, links and surfaces, for light pages and for
dark ones, and with more contrast for people whose system asks for that. So every text can be read, whichever colour you
take. A very light colour becomes darker on a light page for that reason.

**Shades** says how far the others may go from your colour, and **Corners** how round buttons, fields and panels are.
Beside the form stand pages of your own installation as visitors would see them, and a mail, in the light and in the dark, on
a wide screen or on a telephone. They follow the colour while you choose it. All else is in them as soon as you have saved
it into the draft, and nobody but staff sees any of it before you publish. What the pages have on them, and the page for the
time of a maintenance, are shown beside their forms in the same way.

## Logos, icon and typeface

| File                            | Where it is seen                                                       | Types          |
| ------------------------------- | ---------------------------------------------------------------------- | -------------- |
| **Logo**                        | At the top of the pages, in the place of your name                     | SVG, PNG, JPEG |
| **Logo on dark pages**          | The same place, for whoever reads light text on a dark page            | SVG, PNG, JPEG |
| **Logo in mails and documents** | At the top of mails, invoices and quotes                               | PNG, JPEG      |
| **Icon**                        | In the tab of the browser, and on the telephone of who keeps the pages | SVG, PNG       |
| **Typeface**                    | All pages                                                              | WOFF2          |

None of them is necessary. Without a logo your name stands there, and the icon is its first letter in your colour. A file has at
most one megabyte. The logo is shown up to 40 pixels high, so a PNG should have at least 80.

wsctl looks into each file and does not trust its name. An SVG may only have shapes and text: with a script, or with
something that it fetches from elsewhere, it is turned down.

A file that you choose waits in the draft like any other change, and the preview shows it at once. **Undo** brings back the one
that visitors see. The files of earlier versions are kept, so whoever goes back to a version has its logo again. A file
that no version and no draft has is removed after a day.

The files are in the [directory for attachments](configuration.md), and belong into your backup like the others there.

## A style sheet of your own

If that is not enough, your **Own style sheet** takes CSS. It is served by your installation as a file of its own, and comes after
everything else, so it has the last word without `!important`. The colours and fonts are custom properties such as
`--main`, which you can read and set. The names of the classes are no promise: an update may
change them, so look at your pages after one.

It is only for the pages for customers. The pages for staff never get it, not even the one for signing in. If something goes
wrong, the way back is always open. Pictures and fonts from other addresses do not load.

## What the pages have on them

**Settings → Pages and menus** lists what your pages are made of, beside a picture of them. Choose a part in the list or
press on it in the picture: there it gets a frame, and what you can write for it stands below. The switch takes a part off the pages,
and it keeps what you wrote. All of this waits in the draft until you publish it.

These stand around every page:

- **Announcement**: a text above every page, such as an offer. With a **Last day** it is gone by itself on the day after.
- **Menu**: the pages that everyone may see, and links to addresses of your own, such as a blog, in your order. **Find
  domain** is only there once you sell a [domain extension](first-steps.md#8-domains).
- **Footer links**: the addresses of your terms and of your privacy policy, and more links, such as a legal notice. The first two
  are there as soon as you enter them, also with the switch off, as whoever orders agrees to them.
- **Social accounts**: each shows as the sign of its network.
- **Text at the foot** of every page. Like the announcement it is prose: an address in it becomes a link, and markup stays
  what it is, letters.

The start page is what visitors see first who are not signed in. Drag its parts into the order that you want: your headline and text,
panels of your own, the search for a domain with what your extensions cost in a year, a list of all products with their
prices, the state of your network, the latest news, and where to get help. A panel has a title, a text, and a link if it
should lead somewhere. The list says how much there is in each part, and one without anything is not on the page.

Each text can be written in several languages. A visitor reads theirs, or else the language of your company.

The list of products has a column for what a month costs and one for a year. What is not sold for either stands in the first one with
the time that it is for. Beside each product are the first three lines of its [comparison table](#plans-side-by-side), or its
description where there is none.

Customers who are signed in see [an overview of what they have](billing.md#the-first-page-of-customers) there instead.

## The store

**Products** in the menu leads to the list of everything that is on sale, with a tab for each product group. Above it, visitors
choose where they are, in which currency they read prices, and whether these are **With taxes** or **Without taxes**. As long as
they have not chosen, the country is that of your company, and the prices are as you have entered them. Their browser remembers the
choice for a year. Below the list stands which taxes come to the prices or are in them. Customers who are signed in see
the currency and the taxes of their account.

Below the products are the add-ons and options that cost something, with the products that they go with.

## Plans side by side

The tab of a group shows its products beside each other, with a switch between the billing cycles that they are sold for. What they
are compared by is up to you:

1. Choose **Edit product group** beside the group in **Products → Products**. Its **Comparison table** has a column for each
   product, also for those that are drafts or hidden, and a row for each feature.
2. **Add feature** makes a row, such as **Storage** or **Daily backups**. Switch it on for the products that have it, and
   enter an **Amount** where there is more to say than that, such as **10 GB**. Without an amount, a tick stands there. What is not
   switched on is shown as not included.
3. The tabs above the table choose the language that you write in. Where a language has no text, customers read that of the
   language of your company, which stands in the empty field.

What the panel decides, you need not enter. Where the products are set up with packages, the table offers a row for each
limit that packages have: disk space, traffic, websites, mailboxes and databases. wsctl reads such a row from the panel, marks it with
**Package**, and says it in the language of each customer. It asks again every night, so that the store promises what the panel gives.
If a group of servers has different packages of one name, the store says the least of them. Until the panel has told, and for a
product without a package, you enter the amount yourself. A group that [**Import packages**](integrations.md#panels) makes has these
rows from the start.

Every product has the same lines in the same place. Those in which the products differ come first, then those that all of them
have alike, and a feature that none of them has is not shown. A product that moves to another group starts anew there, as that
one compares by something else. If you remove a feature from the group, it goes from all its products. The page **Content** of a
product shows what the table says of it.

The order is that of **Products → Products**; from small to large is the easiest to read.

The page of a product begins with what it has. Below that customers choose, part by part: the domain, what the product offers,
how often they pay, and the add-ons. A new domain is looked for right there, and one is taken from the results. Domains that
somebody has already can be transferred in the same step, or stay where they are.

Beside the form stands the order as it is configured: what is due now, and what comes when after that. **12-month total** opens what
all of it costs in the first year, item by item, beside the same in another cycle, and on which days it is paid. Renewals are told
with the taxes of today. **Checkout** goes on at once, and **Add to cart** is for whoever wants more than that. The cart opens in
front of every page, with one line for each thing that is paid for. What is taken out can be put back for some seconds.

The checkout is one page: who the order is from, for whom domains are registered, the promotion code and how it is paid, with
the order and its sum beside. Whoever has an account signs in on the same page. What cannot be ordered any more says so there.
For a domain that somebody else has taken in the meantime, other names are offered in its place, and nothing is charged before
all of it can be ordered. A promotion code that is not valid keeps nobody from ordering without it.

## Say it in your words

Every text on the pages for customers and on invoices can be yours, from the label of a button to the note below a
field. Under **Settings → Page texts**, search for the text under **All**, and write your own. It shows
at once, and the language keeps the text of wsctl wherever you have none. Clear the field to go back.

Some texts have places like `{{1}}`, where wsctl puts a name, a number or an amount. Yours needs the same ones, in any
order, and wsctl turns it down otherwise. A text that depends on a number is there once for each form that the language
has, such as "1 year" and "2 years".

The page has two languages beside each other: the default one of your company and another. Whoever changes a text writes it in
all languages at once, and an empty field keeps the default text. Besides **Own** there are views for texts that lack your words in one
of the two languages, for those whose default text has changed since you wrote yours, as an update of wsctl can do, and
for those whose places no longer match.

What forms say about a field that is filled in wrongly cannot be changed. The texts of mails have pages of their own, which
[Mail](mail.md#change-a-text) describes.

## Close the pages for a while

**Settings → Maintenance** closes the pages for customers from a **Start** to an **End**. Without a start they close as soon
as you save, and without an end they stay closed until you press **Open the pages**. What you save there holds at once and
does not wait in the draft. **Close now** closes them until you open them, with the text that stands in the form.

As many hours before the start as **Announcement** says, all pages for customers say when they will be closed, with your
text. With 0 they do not. In the meantime visitors read the start, the end, your text in their language and your
e-mail address, or are sent to the address in **Forward to**. Programs and search engines are told that it is for a while
(status 503) and when to come back, so nothing gets lost there.

Staff who are signed in see all pages as before, with a note that others do not. So you can try out what you have changed. The
API, jobs, mails, payments and the health check go on. **Past closings** has the last 20, with how long each took.

## Search engines

Products, their groups and articles have **In search results**: a title and a description for search engines, in each language.
Without them, the name and the beginning of the text stand there.

The rest comes by itself. wsctl makes a map of all pages that everyone can read at `/sitemap.xml`, and `/robots.txt`
names it. Each page says which address is its own, where it is in the other languages, and what is on it: products with
their prices, articles, news, and your company with its accounts elsewhere. If wsctl runs below a path, such as
`https://example.com/billing`, name the map in the `robots.txt` of your website, since search engines look for that only
at the top.

Who wants none of this switches it off under **Settings → Search, statistics, scripts**. The pages tell search engines
then not to list them.

## Statistics and a chat

Also under **Settings → Search, statistics, scripts**:

**Statistics** counts visits with Google Analytics, Matomo or Plausible. Give the measurement ID, the address of Matomo
and the ID of the site there, or the address of Plausible and the domain by which it knows the site; wsctl writes the
script. When a customer who is signed in has paid an order, the next page that they open tells the service once: the
number of the order, the amount and what was bought, and nothing about who bought it. Google Analytics gets a purchase,
Matomo an e-commerce order, and Plausible the goal "Purchase" with revenue, which you set up there with that name.

A **Third-party script**, such as that of a chat, takes the code that the maker gives you, without `<script>` around it,
and the hosts that it loads from and talks to, one per line. The pages let it use exactly these hosts and nothing else.
If it writes styles into the page, as many chats do, say so: the pages otherwise do not allow that. With **Pass on name
and e-mail address**, a chat can greet customers by name: its code finds the name in
`document.currentScript.dataset.wsctlName` and the e-mail address of the account in
`document.currentScript.dataset.wsctlEmail`. It learns nothing while staff act for a customer.

What runs **Only with consent** is asked about in a window that names each service, where it sends to, and what it learns:
the pages visited, paid orders, or the name and e-mail address. The settings show that window beside the form. An answer
counts for exactly that. If a service learns more later, or talks to another host, visitors are asked again.

Both run on the pages for customers, and never on those of staff. A script can do on a page what the browser may do there, so
they do not run either in a browser in which somebody is signed in as staff, nor on pages whose address lets somebody in, such
as the one to choose a new password. To see them at work, open the pages in a private window. With **Ask visitors first**, they run only once a visitor has
agreed, in a sheet at the bottom of the page that names them and links to your privacy policy. **Privacy choices** in the foot of
every page asks again; whoever takes back their consent gets the page again without them. The browser keeps the answer, and asks
again when what runs is something else.

## Prices on your own website

Your own website can show the prices of the store, search for domains and lead to the sign-in. Under **Settings → Website
widgets**, choose a widget: the price, the name or the description of a product, a table of the prices of domains, a form to
search for domains, or the links to sign in and to create an account. Beside it stand a **Preview** with the prices of
today and the code to copy into your pages: the script, which belongs once into each page, and the widget itself.

The script asks the store from the browser, so only the addresses that you name there under **Own websites** get its
answers, once that is published. The list says whether their pages have asked yet, how often in the last 30 days, and when
the last time was. The script writes text only, never markup, in the language of the page as far as wsctl
has it, and the currency is the usual one unless `data-wsctl-currency` names another. The price is that of the shortest
period, unless `data-wsctl-cycle` names another, such as `annually`. The block of a product can show its name or its
description as well, with `data-wsctl-name` or `data-wsctl-description` in place of `data-wsctl-price`. The form and the
links are plain HTML and need no script.

## Mails

Mails have your logo and your colour too, in light and in dark mail programs. Most programs show a picture only after the
reader has agreed, and the name of your company until then. The logo comes from the address of your installation, which has to be
reached from outside for that. How to change what mails say is in [Mail](mail.md#change-a-text).

## Invoices and quotes as PDF

Documents are black on white, whatever colour your pages have. The address of the customer stands where the window of an
envelope is, and two short lines at the edge say where to fold the sheet. Beside it are the facts, such as the days, the
period of supply, the tax number of the customer and the [custom fields](fields.md) that invoices print. The foot of
every page has your name, address, tax number, number in the trade register and e-mail address.

**Settings → Documents** has what is printed on every invoice and quote besides its figures:

- **Paper**: A4, Letter, or the one that is usual where the reader is. It is Letter for customers in North America and in some
  countries of Central and South America, and A4 for all others.
- **Width of the logo** in millimetres. The logo is the one for mails and documents, or that of the pages if it is no SVG.
  It is made narrower if it would be higher than 25 mm. Without a logo your name stands there.
- **Text at the top**, on the first page beside the logo. Without one the address of your installation and your e-mail
  address stand there.
- **Text at the foot** of every page, below your tax number. Many countries want the court of registration or the
  directors on the letters of a company. That belongs there.
- **Bank account on documents**: the foot of invoices, corrections and statements names your bank account from
  **Settings → Company**, with what a transfer has to refer to, as long as something is to be paid.
- **Name of the file**, for example `{{company}}-{{number}}`. What cannot be in the name of a file becomes a hyphen.
- **PDF attached to mails**, or only a link to the page.

Each text can be written in several languages, and the document takes the one it is written in. Whatever you change here
shows on all documents, also on those of the past, since wsctl keeps what an invoice says and draws it when somebody asks
for the file.

The **Preview** beside the form draws the first page of an invoice, a quote or a credit note as it would be printed with
what the form says, before anything is saved. It takes the newest one, and the list above it has the last 20. As long as
there is none, or for staff who may not see billing, the document is made up.

Who files invoices or passes them on takes many in one: **Invoices as one PDF** in the menu of **Billing → Invoices** asks for the days,
the payment method and the status, and says how many there are. One file can have 500.
