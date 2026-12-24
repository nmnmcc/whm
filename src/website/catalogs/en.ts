import { fullName } from "../Project.ts";
import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  title: fullName,
  description: `${fullName} is open-source billing and automation for web hosting providers, an alternative to WHMCS that runs on your own server.`,
  kind: "Software for hosting providers",
  docs: "Documentation",
  source: "Source",
  demo: "Open the demo",
  menu: "Site",
  status: (version) => `Version ${version} in development`,
  opening: {
    heading: ["Your hosting company.", "Your rules."],
    about: [
      "An open-source alternative to WHMCS. ",
      "Billing, payments, provisioning and tickets on a server of your own.",
    ],
  },
  workbench: {
    income: "Recurring income",
    customers: "Customers",
    services: "Services",
    type: "Type",
    subject: "Subject",
    customer: "Customer",
    status: "Status",
    ticket: "Ticket",
    order: "Order",
    service: "Service",
    invoice: "Invoice",
    cancellation: "Cancellation",
    unanswered: "Unanswered",
    paid: "Paid",
    failed: "Not set up",
    overdue: "Overdue",
    requested: "Requested",
  },
  money: {
    heading: ["An invoice is paid", "when the money is there."],
    about:
      "An invoice counts as paid only from the payments and the credit booked for it. SQL written by hand cannot get past that.",
    booked: "Booked",
    unbooked: "Not booked",
  },
  connections: {
    heading: ["What you run today", "plugs in."],
    about: "Is a panel, a payment provider or a registrar missing? A plugin adds it.",
    kinds: {
      panels: "Hosting panels",
      machines: "Virtual and game servers",
      payments: "Payments",
      domains: "Domains",
      taxes: "Tax and e-invoices",
    },
    untried: "The connections are tested against simulated systems, and not against live accounts yet.",
  },
  move: {
    heading: ["Rehearse the move.", "The old system runs on."],
    about:
      "Every record is checked, and then everything is taken back. Passwords hashed with bcrypt, argon2id or PBKDF2 go on working.",
    old: "Your system",
    rehearsal: "Rehearsal",
    untried: "The WHMCS import is written from its public API reference and has not met a live installation yet.",
  },
  licence: {
    heading: ["However many customers,", "the licence costs nothing."],
    about: "All of the source is open under the AGPL. It keeps running, whatever becomes of us.",
    counts: { customers: "Customers", services: "Services", invoices: "Invoices", fee: "Licence fee you pay" },
  },
  speed: {
    heading: "More than ten times as fast.",
    about: "A day’s mix of pages with one CPU core for each program, on the same machine with the same data.",
    unit: "pages per second",
    method: "Method",
  },
  end: {
    heading: ["Take nobody’s word.", "Test it."],
    about: "It is new, and no provider runs it in production yet. The whole system opens in your browser.",
  },
  missing: "The page that you are looking for does not exist, or not any more.",
};
