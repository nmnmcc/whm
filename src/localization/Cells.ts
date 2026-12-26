/** The values of reports as their readers see them. */
import { Array, Predicate, Record, Result, Schema } from "effect";

import { addDays, CalendarDate } from "#domain/CalendarDate";
import { Destination, type OwnCorrectionKind } from "#domain/Corrections";
import { CreditReason, type OwnCreditEntry } from "#domain/Credit";
import { differing, type DomainFacts, type DomainFinding } from "#domain/Domains";
import type { OwnInvoiceEntry } from "#domain/Invoices";
import { endonyms } from "#domain/Language";
import type { ModuleKind, NamedModules } from "#domain/Modules";
import type { PaidBy, PaymentView, WayToPay } from "#domain/Payments";
import { Cell } from "#domain/Reports";
import { Suspension } from "#domain/Suspension";
import { HostName } from "#domain/Text";
import type { Translated } from "#domain/Translated";
import { EndCause } from "#domain/Vocabulary";

import type { Messages } from "./Messages.ts";
import { purchasesName } from "./Purchases.ts";
import { shownText } from "./Shown.ts";
import type { Words } from "./Words.ts";

/** What names modules: those that plugins bring, and the language of the reader. */
export interface Naming {
  readonly modules: NamedModules;
  readonly translate: (text: Translated) => string;
}

const choicesAmong =
  (wanted: ModuleKind) =>
  ({ modules, translate }: Naming) =>
    Array.filterMap(Record.toEntries(modules), ([value, { kind, label }]) =>
      kind === wanted ? Result.succeed({ value, label: translate(label) }) : Result.failVoid,
    );

/** The payment providers that were ever set up, to choose from. */
export const gatewayChoices = choicesAmong("gateway");

/** The same of the registrars, for the staff. */
export const registrarChoices = choicesAmong("registrar");

/** What people call a module of a plugin. One whose plugin is gone is called by the name that is stored. */
export const moduleName = (name: string, { modules, translate }: Naming): string => {
  const brought = modules[name];
  return brought === undefined ? name : translate(brought.label);
};

/** The name that the operator gave a way to pay in the language of the reader, if it has one there. */
export const ownWayName = ({ name }: WayToPay, { language }: Pick<Words<unknown>, "language">): string | undefined =>
  name[language];

/** What a registrar knows differently of a domain, before and after. */
export const differencesOf = (
  { found, recorded }: Pick<DomainFinding, "found" | "recorded">,
  { format, messages }: Words<Pick<Messages, "vocabulary">>,
) => {
  const textOf = (facts: DomainFacts): Readonly<Record<keyof DomainFacts, string>> => ({
    status: messages.vocabulary.domainStatus[facts.status],
    expiresOn: facts.expiresOn === null ? "–" : format.day(facts.expiresOn),
    nameservers: facts.nameservers.length === 0 ? "–" : format.list(facts.nameservers),
  });
  return Array.map(differing(recorded, found), (fact) => ({
    fact,
    change: `${textOf(recorded)[fact]} → ${textOf(found)[fact]}`,
  }));
};

/** How money moved, and what that was if it was no payment. */
export const wayOf = (
  { gateway, kind }: Pick<PaymentView, "gateway" | "kind">,
  { document, vocabulary }: Pick<Messages, "document" | "vocabulary">,
  naming: Naming,
): string => {
  const way = moduleName(gateway, naming);
  return kind === "payment" ? way : document.moved(vocabulary.transactionKind[kind], way);
};

export const correctionKindName = (
  { messages: { vocabulary } }: Pick<Words<Pick<Messages, "vocabulary">>, "messages">,
  kind: OwnCorrectionKind,
): string => (kind === "refund" ? vocabulary.transactionKind.refund : vocabulary.documentKind[kind]);

/** What was charged or debited, as far as somebody told, or else the way by which it was. */
export const paymentName = ({ gateway, method }: PaidBy, naming: Naming): string =>
  method === "" ? moduleName(gateway, naming) : method;

/** Where that is now what a credit note took back: with an invoice, with the credit, or where it was paid from. */
export const destinationName = (
  { messages: { document, vocabulary } }: Pick<Words<Pick<Messages, "document" | "vocabulary">>, "messages">,
  naming: Naming,
  destination: Destination,
): string =>
  Destination.match(destination, {
    Invoice: () => vocabulary.documentKind.invoice,
    Credit: () => document.credit,
    Refund: (payment) => paymentName(payment, naming),
  });

/** With what an invoice was paid so far, in one line: with credit, and by the names of what was charged. */
export const paidWith = (
  { format, messages: { document } }: Words<Pick<Messages, "document">>,
  naming: Naming,
  { paidBy, usesCredit }: Pick<OwnInvoiceEntry, "paidBy" | "usesCredit">,
): string =>
  format.list([
    ...(usesCredit ? [document.credit] : []),
    ...Array.map(paidBy, (payment) => paymentName(payment, naming)),
  ]);

/** What a change of the credit is about: what it has paid for, with what it was bought, or else why it changed. */
export const creditContents = (
  words: Words<Pick<Messages, "credit">>,
  naming: Naming,
  { invoice, paidBy, reason }: Pick<OwnCreditEntry, "invoice" | "paidBy" | "reason">,
): string => {
  if (paidBy !== null) return paymentName(paidBy, naming);
  return reason._tag === "Applied" && invoice !== null
    ? purchasesName(words, invoice.about)
    : CreditReason.match(reason, words.messages.credit(words.format));
};

const isHostName = Schema.is(HostName);
const isEndCause = Schema.is(EndCause);

/** The days of its week have the names of all days. */
const someMonday = CalendarDate.make("2024-01-01");

export const cellText = (
  cell: Cell,
  words: Words<Pick<Messages, "credit" | "document" | "report" | "suspension" | "vocabulary">>,
  modules: NamedModules,
): string => {
  const { format, messages, translate } = words;
  return Cell.match(cell, {
    Count: ({ value }) => format.number(value),
    Decimal: ({ value }) => format.number(value),
    Money: ({ value }) => format.money(value),
    Rate: ({ value }) => format.rate(value),
    Day: ({ value }) => format.day(value),
    Month: ({ value }) => format.month(value),
    Weekday: ({ value }) => format.weekday(addDays(someMonday, value - 1), "long"),
    Text: ({ value }) => (Predicate.isString(value) ? value : translate(value)),
    Record: ({ value: { about, name } }) => {
      if (!Predicate.isString(name)) return translate(name);
      return about?._tag === "Domain" && isHostName(name) ? format.host(name) : name;
    },
    Domain: ({ value }) => format.host(value),
    Country: ({ value }) => format.country(value),
    Module: ({ value }) => moduleName(value, { modules, translate }),
    Gateway: ({ value }) => moduleName(value, { modules, translate }),
    Registrar: ({ value }) => moduleName(value, { modules, translate }),
    Age: ({ value }) => messages.report.age[value],
    Cause: ({ value }) =>
      isEndCause(value) ? messages.vocabulary.endCause[value] : messages.vocabulary.domainStatus[value],
    Source: ({ value }) => messages.report.source[value],
    Expiring: ({ value }) => messages.report.expiring[value],
    Movement: ({ value }) => messages.report.movement[value],
    Awaited: ({ value }) => messages.report.awaited[value],
    Answer: ({ value }) => messages.report.answer[value ? "yes" : "no"],
    NewsChoice: ({ value }) => messages.vocabulary.newsChoice[value],
    CustomerStatus: ({ value }) => messages.vocabulary.customerStatus[value],
    ServiceStatus: ({ value }) => messages.vocabulary.serviceStatus[value],
    DomainStatus: ({ value }) => messages.vocabulary.domainStatus[value],
    InvoiceStatus: ({ value }) => messages.vocabulary.invoiceStatus[value],
    Document: ({ value }) => messages.vocabulary.documentKind[value],
    OrderStatus: ({ value }) => messages.vocabulary.orderStatus[value],
    QuoteStage: ({ value }) => messages.vocabulary.quoteStage[value],
    Cycle: ({ value }) => messages.vocabulary.cycle[value],
    Term: ({ value }) =>
      Predicate.isNumber(value) ? messages.report.everyYears(format.count(value)) : messages.vocabulary.cycle[value],
    Origin: ({ value }) => (value._tag === "None" ? messages.report.unanswered : shownText(words, value)),
    Language: ({ value }) => endonyms[value],
    Leading: ({ value }) => messages.vocabulary.leading[value],
    Certificate: ({ value }) => messages.vocabulary.certificateState[value],
    Suspension: ({ value }) => Suspension.match(value, messages.suspension),
    CreditReason: ({ value }) => CreditReason.match(value, messages.credit(format)),
    Nothing: () => "",
  });
};
