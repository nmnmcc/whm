/** Made-up facts, with which staff see what a template makes of them. */
import { Array, Effect } from "effect";

import * as Amount from "#domain/Amount";
import { addDays } from "#domain/CalendarDate";
import type { Variable } from "#domain/Templates";

import { standard } from "../Currencies.ts";
import { Office } from "../Operation.ts";
import { signInPage } from "../Site.ts";
import type { Wording } from "../Wording.ts";

export const ticketNumber = "ABCD2345";

/** A fact for every variable but those that every message has. */
export const facts = Effect.fnUntraced(function* ({ format, messages }: Wording) {
  const { settings, today } = yield* Office;
  const { code, decimals } = yield* standard;
  const { href: link } = yield* signInPage;
  const { vocabulary } = messages;
  const { item, sample } = messages.mail;
  const money = (whole: number) =>
    format.money({ amount: Amount.Amount.make(whole * 10 ** decimals), currency: { code, decimals } });
  return {
    amount: money(25),
    balance: money(32),
    changes: format.list([vocabulary.profileField.address, vocabulary.profileField.phone]),
    customer: sample.customer,
    day: format.day(today),
    details: `${messages.event.customer}: ${sample.customer}\n${messages.event.product}: ${sample.product}`,
    domain: "example.com",
    dueOn: format.day(addDays(today, 14)),
    email: "reader@example.com",
    end: vocabulary.cancelKind.end_of_period,
    event: `${sample.customer}: ${messages.activity(format).AccountCreated({ _tag: "AccountCreated" })}`,
    expiresOn: format.day(addDays(today, 365)),
    failures: format.number(2),
    invoice: `${settings.invoicePrefix}1024`,
    ip: "192.0.2.10",
    items: Array.join([item(sample.product, money(20)), item("example.com", money(12))], "\n"),
    link,
    message: sample.message,
    nameservers: "ns1.example.net\nns2.example.net",
    order: "4820175536",
    password: "Example-Password-1",
    product: sample.product,
    quote: "Q-1024",
    reason: sample.reason,
    server: "server1.example.net",
    subject: sample.subject,
    task: vocabulary.task.create,
    ticket: ticketNumber,
    todo: `${vocabulary.task.register}: example.com`,
    total: money(32),
    username: "example",
    validUntil: format.day(addDays(today, 30)),
  } satisfies Record<Exclude<Variable, "company" | "greeting" | "name" | "signature">, string>;
});
