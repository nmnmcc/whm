/** Made-up facts, with which staff see what a template makes of them. */
import { DateTime, Effect, Redacted } from "effect";

import * as Amount from "#domain/Amount";
import { addDays } from "#domain/CalendarDate";
import { Quantity } from "#domain/Metering";
import { write } from "#domain/Numbering";
import * as Rate from "#domain/Rate";
import type { common, Variable } from "#domain/Templates";

import { standard } from "../Currencies.ts";
import { Office } from "../Operation.ts";
import { signInPage } from "../Site.ts";
import type { Wording } from "../Wording.ts";
import { type FactsFor, itemsOf, valuesOf } from "./Facts.ts";

export const ticketNumber = "ABCD2345";

/** A fact for every variable but those that every message has. */
export const facts = Effect.fnUntraced(function* ({ format, messages }: Wording) {
  const { now, settings, today } = yield* Office;
  const { code, decimals } = yield* standard;
  const { href: link } = yield* signInPage;
  const { renewal, sample } = messages.mail;
  const money = (whole: number) =>
    format.money({ amount: Amount.Amount.make(whole * 10 ** decimals), currency: { code, decimals } });
  const { product } = sample;
  const domain = "example.com";
  const invoice = write(settings.invoiceNumbers, 1024, today);
  const balance = money(32);
  const dueOn = format.day(addDays(today, 14));
  const expiresOn = format.day(addDays(today, 365));
  const lines = [
    { description: product, amount: money(20) },
    { description: domain, amount: money(12) },
  ];
  return {
    amount: money(25),
    awaitedUntil: format.day(addDays(today, 14)),
    at: format.instantWithZone(now),
    balance,
    closing: money(-8),
    code: "407118",
    actor: sample.customer,
    change: messages.mail.signInChange.password,
    changes: valuesOf(
      [{ label: messages.vocabulary.profileField.company, value: messages.mail.changed("–", sample.customer) }],
      messages,
    ),
    chargeOn: dueOn,
    count: format.number(3),
    credit: money(40),
    customer: sample.customer,
    cycle: messages.vocabulary.cycle.monthly,
    day: format.day(today),
    details: valuesOf(
      [
        { label: messages.event.customer, value: sample.customer },
        { label: messages.event.product, value: product },
      ],
      messages,
    ),
    device: messages.device({ browser: "Firefox", system: "Windows" }),
    domain,
    domains: [{ domain, expiresOn, link }],
    daysLate: format.days(3),
    deposit: money(8),
    description: product,
    dueBy: format.instantWithZone(DateTime.makeUnsafe(`${addDays(today, 7)}T12:00:00Z`)),
    dueOn,
    earned: money(15),
    email: "reader@example.com",
    ending: "4321",
    other: sample.customer,
    entries: [{ at: format.instantWithZone(now), subject: sample.event, link }],
    holder: sample.customer,
    reference: "2026-1024",
    endsOn: format.day(addDays(today, 30)),
    event: sample.event,
    expiresOn,
    failures: format.number(2),
    file: "contract.pdf",
    heldBack: valuesOf([{ label: messages.vocabulary.dailyTask.suspend, value: format.number(12) }], messages),
    // Fields are the operator's own, so made-up ones would not fit any template.
    fields: {},
    holdings: format.list([product, domain]),
    included: format.quantity(Quantity.make(100_000)),
    invited: "reader@example.com",
    invoice,
    invoices: [{ invoice, balance, dueOn, link }],
    ip: "192.0.2.10",
    issuedOn: format.day(today),
    limit: money(50),
    items: itemsOf(lines, messages),
    lines,
    link,
    maturing: money(15),
    member: sample.customer,
    message: sample.message,
    metric: messages.vocabulary.metric.traffic,
    nameservers: "ns1.example.net\nns2.example.net",
    network: "203.0.113.10",
    note: write(settings.creditNoteNumbers ?? settings.invoiceNumbers, 1025, today),
    notice: format.number(1),
    opinion: link,
    order: "4820175536",
    origin: "203.0.113.10",
    owner: sample.customer,
    password: Redacted.make("Example-Password-1"),
    paidOn: format.day(today),
    paidOut: money(25),
    payMethod: "Visa •••• 4242",
    payable: money(10),
    payment: "pi_1024",
    period: format.span({ from: addDays(today, -30), until: today }),
    permissions: messages.vocabulary.contactPermission.billing,
    price: money(20),
    product,
    project: sample.project,
    provider: "Stripe",
    quote: "Q-1024",
    reason: sample.reason,
    referred: format.number(3),
    renewableUntil: format.day(addDays(today, 395)),
    renewal: renewal.automatic(money(12)),
    renewsOn: format.day(addDays(today, 30)),
    report: messages.report.report.income.title,
    reports: [
      {
        report: messages.report.report.income.title,
        details: valuesOf([{ label: messages.report.column.net, value: money(320) }], messages),
        reason: "",
        link,
      },
    ],
    resumesOn: format.day(addDays(today, 10)),
    rest: money(24),
    restOn: format.day(addDays(today, 30)),
    rule: sample.rule,
    server: "server1.example.net",
    serviceFields: {},
    share: format.rate(Rate.Rate.make(Rate.whole * 0.8)),
    services: [{ product, domain, link }],
    status: sample.status,
    subject: sample.subject,
    suspendOn: format.day(addDays(today, 18)),
    task: messages.vocabulary.task.create,
    taxId: "DE123456789",
    ticket: ticketNumber,
    signInService: "Google",
    time: messages.vocabulary.permissionTime.day,
    todo: `${messages.vocabulary.task.register}: ${domain}`,
    total: money(32),
    unpaid: balance,
    until: format.instantWithZone(now),
    used: format.quantity(Quantity.make(80_000)),
    mailbox: "info@example.com",
    username: "example",
    validUntil: format.day(addDays(today, 30)),
    view: messages.vocabulary.invoiceStatus.unpaid,
  } satisfies FactsFor<Exclude<Variable, (typeof common)[number]>>;
});
