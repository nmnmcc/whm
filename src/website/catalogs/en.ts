import { fullName } from "../Project.ts";
import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  labels: {
    skip: "Skip to the content",
    menu: "Menu",
    manual: "Manual",
    demo: "Demo",
    source: "Source",
    languages: "Language",
    license: "Free software under the AGPL 3.0",
  },
  title: `${fullName}: billing, provisioning and support for web hosts`,
  description: `${fullName} is free software that bills your hosting customers, sets up their servers, renews their domains and takes in their tickets. Try all of it in your browser.`,
  opening: {
    kind: "Billing, provisioning and support for web hosts",
    title: "The night shift of your hosting company",
    about:
      "wsctl writes the invoices, charges the cards, sets up the servers, renews the domains, and reminds whoever forgot. In the morning the books add up, to the cent.",
    tryIt: "Try it in your browser",
    read: "Read the manual",
    promise: "Free software. No licence key, no price per customer, and nothing phones home.",
  },
  night: {
    title: "While you sleep",
    about: "Every night wsctl goes through all accounts, domains and invoices, and does what is due.",
    invoices: "Invoices written for what renews",
    payments: "Cards charged, receipts sent",
    reminders: "Friendly reminders to whoever forgot",
    suspended: "Services suspended, a week overdue",
    reactivated: "Paid after all, back online at once",
    domains: "Domains renewed at the registrar",
    orders: "New orders set up, passwords in the mail",
    tickets: "Mails from customers turned into tickets",
    byHand: "Done by hand",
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
    taxes: {
      name: "Taxes",
      about:
        "The rates of the European Union keep themselves up to date. VAT numbers are checked with the tax authority. And where the customer owes the tax, the invoice says so, in the words of the law and the language of the customer.",
    },
    servers: {
      name: "Servers",
      about: "Accounts at your panels are created, suspended, reactivated and deleted by your rules.",
    },
    domains: {
      name: "Domains",
      about: "Search, registration, transfer and renewal, with a price of your own for every extension.",
    },
    payments: {
      name: "Payments",
      about: "Stored cards pay by themselves on the day an invoice is due.",
      transfer: "Bank transfer",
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
    how: "How it was measured, and its limits",
  },
  api: {
    title: "Whatever you can click, a program can call",
    about: "What staff do on the pages, your own program can do too. The pages use the same API.",
    calls: ({ text }) => `${text} calls, one contract`,
    write: "Write an invoice",
    issue: "Issue it",
    print: "Keep it as PDF",
    read: "Look up the calls",
  },
  languages: {
    title: "At home in seven languages",
    about:
      "Names, addresses, dates, money and plurals follow whoever reads them, in pages, mails and PDFs. No country is the default one.",
  },
  demo: {
    title: "No sales call. Just open it.",
    about:
      "The demo is no video, and it is not somebody’s server. It is all of wsctl with its PostgreSQL database, running inside your browser.",
    shop: "Order something and pay for it, with a card that does not exist.",
    office: "Answer a ticket, look at the books, change any setting.",
    mails: "Read what wsctl writes, exactly as it arrives.",
    time: "Let a month pass, and see who has paid.",
    open: "Open the demo",
    note: "Nothing to sign up for. What you do there stays on your computer.",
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
  pictures: {
    invoices: "The list of invoices, as staff see it",
    report: "The income by month, as staff see it on a phone",
    ticket: "A conversation with a customer, as staff see it",
    store: "The store",
    home: "The home page of a customer on a phone",
    invoice: "An invoice on a phone",
  },
  missing: { title: "Nothing is here", about: "The page that you are looking for does not exist, or not any more." },
};
