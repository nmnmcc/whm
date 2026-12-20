import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  labels: {
    skip: "Skip to the content",
    manual: "Manual",
    demo: "Demo",
    source: "Source",
    languages: "Language",
    license: "Free software under the AGPL 3.0",
  },
  title: "wsctl: billing, provisioning and support for web hosts",
  description:
    "Free software that bills your hosting customers, sets up their servers, renews their domains and answers their tickets. Try all of it in your browser.",
  opening: {
    title: "The night shift of your hosting company",
    about:
      "wsctl writes the invoices, charges the cards, sets up the servers, renews the domains, and reminds whoever forgot. In the morning the books add up, to the cent.",
    tryIt: "Try it in your browser",
    read: "Read the manual",
    promise: "Free software. No licence key, no price per customer, and nothing phones home.",
  },
  night: {
    title: (day) => `The night before ${day}`,
    invoices: "Invoices written for what renews",
    payments: "Cards charged, receipts sent",
    reminders: "Friendly reminders to whoever forgot",
    suspended: "Services suspended, a week overdue",
    reactivated: "Paid after all, back online at once",
    domains: "Domains renewed at the registrar",
    orders: "New orders set up, passwords in the mail",
    tickets: "Mails from customers turned into tickets",
    byHand: "Done by hand",
    note: "An example. Yours has your own numbers, and the last line is the same.",
  },
  demo: {
    title: "No sales call. Just open it.",
    about:
      "The demo is no video, and it is not somebody’s server. It is all of wsctl with its PostgreSQL database, running inside your browser. Be the customer, be the staff, read the mails. Then press “30 days later” and watch a month of business go by in seconds.",
    open: "Open the demo",
    note: "Nothing to sign up for. What you do there stays on your computer.",
  },
  parts: {
    title: "Everything between the order and the renewal",
    billing: {
      name: "Billing",
      about:
        "Invoices, quotes, credit, refunds, late fees, prorated periods, and taxes by country and region, in as many currencies as you like.",
    },
    store: {
      name: "Store",
      about:
        "Products with options and add-ons, promotions, stock. Customers upgrade, downgrade and cancel without writing to you.",
    },
    servers: {
      name: "Servers",
      about:
        "Accounts at cPanel & WHM, DirectAdmin, Plesk and Proxmox VE are created, suspended, reactivated and deleted by your rules.",
    },
    domains: {
      name: "Domains",
      about:
        "Search, registration, transfer and renewal at Namecheap, NameSilo and ResellerClub, with prices per extension.",
    },
    payments: {
      name: "Payments",
      about: "Stripe, PayPal and bank transfer. Stored cards pay by themselves on the day an invoice is due.",
    },
    support: {
      name: "Support",
      about:
        "Tickets on the web and by mail, departments, canned replies, a knowledge base, and the state of your network.",
    },
    staff: {
      name: "Staff",
      about: "Roles, two-step sign-in, reports, and a log that knows who did what.",
    },
    api: {
      name: "API",
      about: "What staff do on the pages, your own program can do too. The pages use the same API.",
    },
  },
  books: {
    title: "Wrong numbers do not get in",
    about:
      "Most software checks the money in its code and hopes that no path was forgotten. wsctl has the rules in the database itself, where there is no way around them.",
    refused: "PostgreSQL refuses",
    sum: "an invoice whose total is not the sum of its lines",
    final: "a change to an invoice that is paid",
    refund: "a refund of more than was paid",
    twice: "the same payment a second time",
    balance: "a balance that is not the sum of its entries",
    gap: "the deletion of an invoice that was issued",
    end: "Even from somebody who writes SQL by hand at three in the morning.",
  },
  speed: {
    title: "So fast that people reload to check",
    about: (customers, invoices) =>
      `Finished pages per second, on a single core, with ${customers} customers and ${invoices} invoices in the database.`,
    first: "An invoice that nobody has opened yet",
    again: "The same invoice, opened again",
    day: "A busy day: all kinds of pages, while invoices change",
    pages: ({ text }) => `${text} per second`,
    how: "How this was measured, and what it does not tell",
  },
  languages: {
    title: "At home in seven languages",
    about:
      "Names, addresses, dates, money and plurals follow whoever reads them, in pages, mails and PDFs. No country is the default one.",
    due: (sum, day) => `${sum} due on ${day}`,
  },
  freedom: {
    title: "Yours, for good",
    about:
      "wsctl is free software. Read it, change it, run it for ten customers or for a million. There is no licence server that could switch you off, no encoded file, and no price list that grows every January.",
  },
  start: {
    title: "Start tonight",
    about: "One program, one PostgreSQL database, no Redis, no cron.",
    young:
      "wsctl is young: every part is there and tested, but nobody runs it in production yet. You could be the first.",
    install: "How to install it",
    source: "Read the source",
  },
  missing: { title: "Nothing is here", about: "The page that you are looking for does not exist, or not any more." },
};
