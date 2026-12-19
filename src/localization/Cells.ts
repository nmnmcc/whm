/** The values of reports as their readers see them. */
import { Predicate, Schema } from "effect";

import { GatewayName, gateways, PanelName, panels, RegistrarName, registrars } from "#domain/Modules";
import { Cell } from "#domain/Reports";

import type { Messages } from "./Messages.ts";
import type { Words } from "./Words.ts";

const isGateway = Schema.is(GatewayName);
const isPanel = Schema.is(PanelName);
const isRegistrar = Schema.is(RegistrarName);

/** What people call a panel, a registrar or a processor. Only a bank transfer has a name in each language. */
export const moduleName = (name: string, { document }: Pick<Messages, "document">): string =>
  isGateway(name)
    ? gateways[name].label || document.bankTransfer
    : isRegistrar(name)
      ? registrars[name].label
      : isPanel(name)
        ? panels[name].label
        : name;

export const cellText = (
  cell: Cell,
  { format, messages, translate }: Words<Pick<Messages, "document" | "report" | "vocabulary">>,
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
    Module: ({ value }) => moduleName(value, messages),
    Age: ({ value }) => messages.report.age[value],
    Cancellation: ({ value }) => messages.vocabulary.cancelKind[value],
    Source: ({ value }) => messages.report.source[value],
    Answer: ({ value }) => messages.report.answer[value ? "yes" : "no"],
    Nothing: () => "",
  });
