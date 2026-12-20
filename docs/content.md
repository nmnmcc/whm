---
title: Help and news
description: How help articles, files to download, pictures and news are written and ordered, and who sees them.
order: 9
---

Under **Help** customers find articles, and files that they can have. Both stand in the same categories. What staff write there
can be in all seven languages of whm, and whoever has no text in their own gets the one in the language of your company.

## Categories

**Help categories** are made first, as everything else stands in one of them. A category can be within another one. In each place
the small **positions** come first, and what has the same one is sorted by name.

## Who sees it

Each category, article and file says who can see it:

| Who                  | What that means                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------ |
| Everyone             | Also visitors and search engines                                                                 |
| Whoever is signed in | Customers and their contacts. A visitor who follows a link to it signs in first and gets it then |
| Only staff           | Nobody finds it, and whoever has the address is told that nothing is there. Good for a draft     |

Nobody sees more of what is in a category than of the category itself: an article for everyone is for customers only as long as it
stands in a category that is.

## Articles

Texts are written in [Markdown](https://commonmark.org/help/). The buttons above the field set its marks and show how it will
look. Products, news and the state of the network have the same.

**Tags** are single words. The help lists them, with the number of articles that have each, and an article leads to the five others
that share the most tags with it.

At the end, readers say whether the article helped them. Staff see how often it was read, and how many of those who said something
it helped. A reader counts once a day. These numbers can be changed under **Numbers**, for example for an article that came from
elsewhere. While somebody writes the subject of a new ticket, whm shows the articles that may already have the answer.

## Pictures

A text can show pictures that you have added under **Pictures**, or beside the article that you write. Put the cursor where the
picture shall stand, and choose it above the text. Its name is what people hear who cannot see it, so give it one that says what
it shows. GIF, JPEG, PNG and WebP are taken, with up to 10 MB each.

A picture can be seen by everybody who has its address, also if only customers can read the text around it. In mails there is a
link in its place. Pictures at other sites become links too, as those sites would learn who reads your texts.

## Files to download

A file lies at your installation, or you enter the **address** where it is. Besides the readers above, it can be for **customers with
one of certain products** or add-ons. They have it for as long as such a service is active, and find it both in the help and on the
page of the service. Others do not learn that it exists. Contacts need access to the services of their customer.

whm counts how often each file was downloaded, once a day for each visitor.

Files can have up to 100 MB, unless you change that under **Setup → Settings → Help and news**. The web server in front of whm must
[let uploads of that size through](installation.md#put-a-web-server-in-front). To replace a file, choose another one. Its address
stays the same.

## News

News appears at the time that you enter, and not before. A draft is only for staff. Once there is news from more than one month,
readers can look at each of them, as the clocks of your company show it.

Programs can follow the news too. Each language has a **feed** in the Atom format, which every feed reader knows. Browsers and
readers find it by themselves on the page with the news, where there is also a link to it.

Under **Setup → Settings → Help and news** you choose the networks on which readers can **share** news. Below each piece of news there
is a plain link to them then. No script of these networks is in your pages, and they learn nothing of who reads them.
