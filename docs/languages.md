---
title: Languages and places
description: How wsctl chooses languages, formats and time zones, how to write your own texts in several languages, and how addresses work.
order: 10
---

Pages, mails and documents are in English, German, French, Brazilian Portuguese, Japanese, and Chinese in simplified and in
traditional characters. All of them are complete. [Contributing](contributing.md#add-a-language) says how to add one.

## Who gets which language

A customer who is signed in gets the language of their account, on the pages and in mails and documents. A visitor gets the
first of these that wsctl has:

1. the one that they chose on the page, which the browser keeps for a year,
2. the one that the browser asks for,
3. the **Default language** in **Settings → Company**.

A link can name a language: `https://my.example.com/store?language=de`. Use that on your website if it is in German. Search
engines find each page in all languages by such addresses.

Every administrator has a language of their own, in their profile. Tickets and notes are shown as they were written.
wsctl translates nothing.

An invoice keeps the language that it was written in, also if the customer chooses another one later.

## Formats, time zones and currencies

Numbers, dates and money are written as it is usual for the language and the region together, so that English is written in
one way for a customer in India and in another for one in Ireland. The region is that of the address, or the one that the
browser names.

A moment, such as the time of a message, is shown in the time zone of the reader: that of their account, or else of their
browser, or else yours. Days, such as the one when an invoice is due, are days in your **Time zone** for everyone.

A visitor sees prices in your default currency and can choose another one that you have. `?currency=USD` in a link does that
too. With an account, the currency is that of the account.

## Your own texts

Names of products, descriptions, announcements, help articles, further instructions for a bank transfer, names of departments and the
like have a field for each language. Fill in those that your customers read. Who reads a language that is missing gets the
text in your default language, or else in one that is there.

So write every text at least in your default language.

Of a product and of a [help article](content.md#translations), wsctl also tells which translation is
[outdated or incomplete](billing.md#texts-of-a-product-in-each-language).

Mail templates are different: each language that you leave alone keeps the text that comes with wsctl.

## Names and addresses

A name is one field. People write it as they do, in any script, and with one part or with five. Only for domains do
registrars want two parts, so wsctl proposes them there and lets the customer correct that.

An address has the parts that are usual in its country, under the names that people use there, and in their order: a
prefecture in Japan, a state in India, no postcode in Hong Kong. Nothing but the country and one line is demanded, since
wsctl cannot know every place. Where a country has a list of states, provinces or prefectures, the address names one of
them from that list or none, so that tax rules for one of them find it.

A tax number is stored as it was entered. If it is a VAT number of a European country and you have switched on the
[authority](billing.md#reverse-charge) that knows it, wsctl asks that one whether it is valid.

## Documents

Invoices and quotes are PDF files in the language of the customer, on A4, or on Letter where that is usual. They can hold
names in every script for which the server has a font of the Noto family. Each character is drawn with the first font that
has it: Noto Sans, then Noto Sans CJK, then the others.

## Writing from right to left

None of the languages is written from right to left so far. The pages are made so that one could be added.
