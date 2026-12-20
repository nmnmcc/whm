# The benchmark

`pnpm bench` measures wsctl against the two open systems of the same class, [Paymenter](https://paymenter.org) 1.6.1 and
[FOSSBilling](https://fossbilling.org) 0.8.9. It installs each of them from nothing, gives all of them the same records, asks
for the same kinds of pages, and takes everything away again.

## Running it

You need Linux, 16 cores, Docker, `taskset`, and what wsctl itself needs (`devenv shell` has it). Nothing else should
run on the machine. Ports 3399, 6399, 8091, 8092 and 8100 to 8107 must be free.

```bash
pnpm bench                                      # everything, three rounds: about an hour
pnpm bench --rounds 1 --cores 8 --side wsctl      # only a part
```

It prints a table and writes `results/<date>.json`, whose form is in [Results.ts](Results.ts). One wrong answer ends it
without a result.

## Under which conditions

- **The same records.** 10,000 customers, 20,000 services and 100,000 invoices.
- **The same machine.** The program has core 0, or 0 to 7. Its database has cores 8 to 11, and the visitors have 12 to 15.
  They are measured one after the other, and every round starts with a new installation.
- **The same visitors.** 16 at once for one core and 64 for eight. They read each page completely and ask for the next one at
  once. Each answer must have the status 200 and contain what the page is about, such as the number of the invoice.
- **The same time.** Each test warms up for 10 seconds and is measured for 8, the mixed day for 15. The table has the medians of
  the rounds.
- **The same memory for the databases.** PostgreSQL and MariaDB have 1 GB for their buffers.
- **PHP at its best.** Both systems run in the images of their makers, with OPcache, its compiler (JIT) and a fixed number of
  workers, which was faster than what the images come with. Paymenter's caches are filled. Cron and the workers for jobs do not
  run, and FOSSBilling does not limit how often someone may ask. Each setting that differs has its reason beside it, in the
  folder of the system.

wsctl runs as its README says, with one process for each core, and always the same one for the same visitor. On eight
cores some processes therefore have less to do than others, while the workers of PHP share all cores.

wsctl keeps an answer for as long as it would come out the same. "Repeated" tests ask for one page again and again and
show mostly that. "First" tests ask for pages that nobody has seen before, and show what it takes to make a page. The
"mixed day" has both, while five invoices change in each second.

## What it does not tell

- Nothing is ordered, paid, mailed or provisioned here, and neither cron nor plugins run. Those may compare differently.
- Each system runs on the database that it is made for, so a difference may come from PostgreSQL or MariaDB.
- The pages are not the same. Each system shows other things on its home page, and does other work for it.
- Scripts, styles and images are not loaded, and nothing is said about how fast a browser shows a page.
- The network is that of one machine. Over a real one, a part of the differences disappears behind the distance.
- WHMCS, which most providers know, was never measured, because its licence is not open.

Whoever wrote this knows wsctl better than the other two. If a setting does one of them an injustice, please open an
issue or send a change: corrections are welcome.
