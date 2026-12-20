---
title: Performance
description: How fast wsctl is beside two other open systems, how that was measured, and what it does not tell.
order: 13
---

wsctl was measured against [Paymenter](https://paymenter.org) and [FOSSBilling](https://fossbilling.org), the two open
systems of the same kind that are best known. All three had the same customers, services and invoices, ran on the same
machine, and were asked for the same kinds of pages. The figures on this page are read from the results of the last run
whenever the site is made.

::Conditions{}

This run was a short one, on a machine that had other work as well, so a quiet one would give all three a little more. The
change to wsctl was that it finishes each page before it sends it, as it does now.

Anyone can do it again: `pnpm bench` installs all three, fills them, measures them and takes them away. How it works is in
[its own description](https://github.com/nmnmcc/wsctl/blob/main/bench/README.md).

## Pages that nobody has seen before

This is what it takes to make a page: one core for the program, and sixteen visitors who each ask for the next page as soon
as they have one.

::Comparison{tests="first"}

## Pages that are asked for again

wsctl keeps an answer for as long as it would come out the same. It finds out by itself which tables an answer was made
from, and the database says when one of them changes. So the second visitor of a page gets it without any work.

::Comparison{tests="repeated"}

## One visitor, alone

Half of the answers came within this time. Shorter is better. A human notices about a tenth of a second.

::Comparison{tests="solo"}

## A busy day

Every kind of page at once, some seen before and some not, while five invoices change in each second. Each change makes
wsctl forget what depended on invoices, which is why it is slower here than in the tests above.

::Comparison{tests="mixed"}

The same with eight cores and 64 visitors. wsctl then has eight processes, and a visitor always comes to the same one,
so some of them have less to do than others. The workers of PHP share all cores.

::Comparison{tests="mixed" cores="8"}

## What this does not tell

- **Nothing about WHMCS.** Its terms do not allow its use for work on something that competes with it, so it was not measured.
- **Nothing about orders, payments, mails and servers.** Only pages and the API were asked for.
- **Not all of it is the language or the program.** wsctl runs on PostgreSQL and the other two on MariaDB, as their
  makers intend, and each shows other things on its pages.
- **Memory is the price.** wsctl keeps its answers in memory, and a process of it needs more than one of PHP. The
  results have the figures.
- **Your network decides.** To somebody on another continent, a page that takes 5 ms and one that takes 50 feel the same.

How wsctl itself is built to be quick is in [the architecture](architecture.md).
