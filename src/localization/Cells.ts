/** The values of reports as their readers see them. */
import { Predicate, Schema } from "effect";

import { endonyms } from "#domain/Language";
import {
  authorities,
  AuthorityName,
  GatewayName,
  gateways,
  PanelName,
  panels,
  RegistrarName,
  registrars,
} from "#domain/Modules";
import type { PaymentView } from "#domain/Payments";
import { Cell } from "#domain/Reports";

import type { Messages, ModuleWords } from "./Messages.ts";
import type { Words } from "./Words.ts";

const isAuthority = Schema.is(AuthorityName);
const isGateway = Schema.is(GatewayName);
const isPanel = Schema.is(PanelName);
const isRegistrar = Schema.is(RegistrarName);

/** What people call a panel, a registrar, a processor or an authority. Only a bank transfer has a name in each language. */
export const moduleName = (name: string, { bankTransfer }: Pick<ModuleWords, "bankTransfer">): string =>
  isGateway(name)
    ? gateways[name].label || bankTransfer
    : isRegistrar(name)
      ? registrars[name].label
      : isPanel(name)
        ? panels[name].label
        : isAuthority(name)
          ? authorities[name].label
          : name;

/** How money moved, and what that was if it was no payment. */
export const wayOf = (
  { gateway, kind }: Pick<PaymentView, "gateway" | "kind">,
  { bankTransfer, document, vocabulary }: Pick<Messages, "document" | "vocabulary"> & Pick<ModuleWords, "bankTransfer">,
): string => {
  const way = moduleName(gateway, { bankTransfer });
  return kind === "payment" ? way : document.moved(vocabulary.transactionKind[kind], way);
};

export const cellText = (
  cell: Cell,
  { format, messages, translate }: Words<Pick<Messages, "modules" | "report" | "vocabulary">>,
): string =>
  Cell.match(cell, {
    Count: ({ value }) => format.number(value),
    Decimal: ({ value }) => format.number(value),
    Money: ({ value }) => format.money(value),
    Rate: ({ value }) => format.rate(value),
    Day: ({ value }) => format.day(value),
    Month: ({ value }) => format.month(value),
    Text: ({ value }) => (Predicate.isString(value) ? value : translate(value)),
    Domain: ({ value }) => format.host(value),
    Country: ({ value }) => format.country(value),
    Module: ({ value }) => moduleName(value, messages.modules),
    Gateway: ({ value }) => moduleName(value, messages.modules),
    Registrar: ({ value }) => moduleName(value, messages.modules),
    Age: ({ value }) => messages.report.age[value],
    Cancellation: ({ value }) => messages.vocabulary.cancelKind[value],
    Source: ({ value }) => messages.report.source[value],
    Answer: ({ value }) => messages.report.answer[value ? "yes" : "no"],
    CustomerStatus: ({ value }) => messages.vocabulary.customerStatus[value],
    ServiceStatus: ({ value }) => messages.vocabulary.serviceStatus[value],
    DomainStatus: ({ value }) => messages.vocabulary.domainStatus[value],
    InvoiceStatus: ({ value }) => messages.vocabulary.invoiceStatus[value],
    Cycle: ({ value }) => messages.vocabulary.cycle[value],
    Language: ({ value }) => endonyms[value],
    Nothing: () => "",
  });
