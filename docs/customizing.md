---
title: Your look and your words
description: How pages, mails, invoices and quotes get your colour, your logo and your texts.
order: 7.5
---

Customers should see your company, not the program that it uses. What makes the difference is in **Setup → Look**.

## Colour, shades and corners

You choose one **Colour**, and whm makes all others from it: for buttons, links and surfaces, for light pages and for dark
ones, and with more contrast for people whose system asks for that. So every text can be read, whichever colour you take. A very
light colour becomes darker on a light page for that reason.

**Shades** says how far the others may go from your colour, and **Corners** how round buttons, cards and fields are. Beside the
form you see what comes out, in the light and in the dark, before you save it.

## Logos, icon and typeface

| File                            | Where it is seen                                                       | Types          |
| ------------------------------- | ---------------------------------------------------------------------- | -------------- |
| **Logo**                        | At the top of the pages, in the place of your name                     | SVG, PNG, JPEG |
| **Logo on dark pages**          | The same place, for whoever reads light text on a dark page            | SVG, PNG, JPEG |
| **Logo in mails and documents** | At the top of mails                                                    | PNG, JPEG      |
| **Icon**                        | In the tab of the browser, and on the telephone of who keeps the pages | SVG, PNG       |
| **Typeface**                    | All pages                                                              | WOFF2          |

None of them is necessary. Without a logo your name stands there, and the icon is its first letter in your colour. A file has at
most one megabyte. The logo is shown 40 pixels high, so a PNG should have at least 80.

whm looks into each file and does not trust its name. An SVG may only have shapes and text: with a script, or with something that
it fetches from elsewhere, it is turned down.

The files are in the [directory for attachments](configuration.md), and belong into your backup like the others there.

## Mails

Mails have your logo and your colour too, in light and in dark mail programs. Most programs show a picture only after the
reader has agreed, and the name of your company until then. The logo comes from the address of your installation, which has to be
reached from outside for that. How to change what mails say is in [Mail](mail.md#change-a-text).

## Invoices and quotes as PDF

**Setup → Documents** has what is printed on every invoice and quote besides its figures:

- **Paper**: A4, Letter, or the one that is usual where the reader is. It is Letter for customers in North America and in some
  countries of Central and South America, and A4 for all others.
- **Width of the logo** in millimetres. The logo is the one for mails and documents, or that of the pages if it is no SVG.
- **Text at the top**, on the first page beside the logo, and **Text at the foot** of every page. Many countries want the court of
  registration, the directors or a tax number on the letters of a company. That belongs there.
- **Pay to**: your bank account, or whatever else people need who do not pay on the pages. It stands on invoices that are not paid
  yet, and on no others.
- **Name of the file**, for example `{{company}}-{{number}}`. What cannot be in the name of a file becomes a hyphen.
- **Mails carry the PDF**, or only a link to the page.

Each text can be written in several languages, and the document takes the one it is written in. **See a sample** prints a made-up
invoice with what was saved last. Whatever you change here shows on all documents, also on those of the past, since whm keeps what
an invoice says and draws it when somebody asks for the file.

Who files invoices or passes them on takes many in one: **Billing → Invoices → Many as one PDF** asks for the days, the payment
method and the status, and says how many there are. One file can have 500.
