/** Made-up facts, with which staff see what a template makes of them. */
import { Array, Effect } from "effect";

import * as Amount from "#domain/Amount";
import { addDays } from "#domain/CalendarDate";
import type { common, Variable } from "#domain/Templates";

import { standard } from "../Currencies.ts";
import { Office } from "../Operation.ts";
import { signInPage } from "../Site.ts";
import type { Wording } from "../Wording.ts";
import type { FactsFor } from "./Letter.ts";

export const ticketNumber = "ABCD2345";

/** A fact for every variable but those that every message has, and those that only the entries of lists have. */
export const facts = Effect.fnUntraced(function* ({ format, messages }: Wording) {
  const { settings, today } = yield* Office;
  const { code, decimals } = yield* standard;
  const { href: link } = yield* signInPage;
  const { vocabulary } = messages;
  const { item, sample } = messages.mail;
  const money = (whole: number) =>
    format.money({ amount: Amount.Amount.make(whole * 10 ** decimals), currency: { code, decimals } });
  const { product } = sample;
  const domain = "example.com";
  const invoice = `${settings.invoicePrefix}1024`;
  const balance = money(32);
  const dueOn = format.day(addDays(today, 14));
  const expiresOn = format.day(addDays(today, 365));
  const lines = [
    { description: product, amount: money(20) },
    { description: domain, amount: money(12) },
  ];
  return {
    amount: money(25),
    balance,
    changes: format.list([vocabulary.profileField.address, vocabulary.profileField.phone]),
    customer: sample.customer,
    day: format.day(today),
    details: `${messages.event.customer}: ${sample.customer}\n${messages.event.product}: ${product}`,
    domain,
    domains: [{ domain, expiresOn, link }],
    dueOn,
    email: "reader@example.com",
    end: vocabulary.cancelKind.end_of_period,
    event: `${sample.customer}: ${messages.activity(format).AccountCreated({ _tag: "AccountCreated" })}`,
    expiresOn,
    failures: format.number(2),
    invoice,
    invoices: [{ invoice, balance, dueOn, link }],
    ip: "192.0.2.10",
    items: Array.join(
      Array.map(lines, ({ amount, description }) => item(description, amount)),
      "\n",
    ),
    lines,
    link,
    message: sample.message,
    nameservers: "ns1.example.net\nns2.example.net",
    order: "4820175536",
    password: "Example-Password-1",
    product,
    quote: "Q-1024",
    reason: sample.reason,
    server: "server1.example.net",
    services: [{ product, domain, link }],
    subject: sample.subject,
    task: vocabulary.task.create,
    taxId: "DE123456789",
    ticket: ticketNumber,
    todo: `${vocabulary.task.register}: example.com`,
    total: money(32),
    unpaid: balance,
    username: "example",
    validUntil: format.day(addDays(today, 30)),
  } satisfies FactsFor<Exclude<Variable, (typeof common)[number] | "description">>;
});
