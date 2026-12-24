/** What is paid for by how much of it is used: what a unit costs, what a service has used, and what that may cost. */
import { Array } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { ClosedMeter, Quantity, ServiceUse, Tariff, UsageLimit, UsageOffer } from "#domain/Metering";
import type { Currency } from "#domain/Money";

import type { Fields } from "./Fields.ts";
import * as Form from "./Form.ts";
import { Part } from "./Record.ts";
import { Table } from "./Table.ts";
import type { Wording } from "./Words.ts";

/** What a unit costs, step by step. */
const Prices = <M>(h: Html.H<M>, { format, messages }: Wording, currency: Currency, { scheme, steps }: Tariff) => {
  const { metering: own } = messages;
  return h.div.children(
    ...Array.map(steps, ({ from, price }, index) => {
      const each = format.unitPrice(price, currency);
      return h.div.key(`${from}`).children(index === 0 ? each : own.beyond(each, format.quantity(from)));
    }),
    steps.length > 1 && h.div.class("faint small").children(own.schemes[scheme]),
  );
};

/** What a plan costs by use, for whoever has not chosen it yet. */
export const OfferedUse = <M>(
  h: Html.H<M>,
  words: Wording,
  currency: Currency,
  offered: Array.NonEmptyReadonlyArray<UsageOffer>,
) => {
  const { format, messages } = words;
  const { metering: own, vocabulary } = messages;
  return Part(
    h,
    { title: own.title },
    Table(h, words, {
      rows: offered,
      key: ({ metric }) => metric,
      empty: { add: null },
      columns: [
        { name: own.measured, cell: ({ metric }) => vocabulary.metric[metric] },
        { name: own.includedMonthly, isNumber: true, cell: ({ tariff }) => format.quantity(tariff.included) },
        { name: own.perUnit, cell: ({ tariff }) => Prices(h, words, currency, tariff) },
      ],
    }),
  );
};

const usedOf = ({ format }: Wording, used: Quantity | null) => (used === null ? null : format.quantity(used));

/** What counts in this month, and what it costs until now. */
export const RunningMeters = <M>(h: Html.H<M>, words: Wording, { cost, running }: ServiceUse) => {
  const { format, messages } = words;
  const { metering: own, vocabulary } = messages;
  return Table(h, words, {
    rows: running,
    key: (meter) => meter.id,
    empty: { add: null },
    columns: [
      { name: own.measured, cell: ({ metric }) => vocabulary.metric[metric] },
      { name: own.used, isNumber: true, cell: ({ statement }) => usedOf(words, statement.used) },
      { name: own.included, isNumber: true, cell: ({ statement }) => format.quantity(statement.included) },
      { name: own.perUnit, cell: ({ tariff }) => Prices(h, words, cost.currency, tariff) },
      { name: own.cost, isNumber: true, cell: (meter) => format.money(meter.cost) },
    ],
    sums: [{ label: own.untilNow, value: format.money(cost), isTotal: true }],
  });
};

/** What was counted in the months before, each with the invoice that it is on. */
export const PastMeters = <M, C extends View.Children<M>[number]>(
  h: Html.H<M>,
  words: Wording,
  past: ReadonlyArray<ClosedMeter>,
  invoiceOf: (invoice: NonNullable<ClosedMeter["invoice"]>) => C,
) => {
  const { format, messages } = words;
  const { document, metering: own, vocabulary } = messages;
  return Table(h, words, {
    rows: past,
    key: (meter) => meter.id,
    empty: { add: null },
    columns: [
      { name: own.period, cell: ({ from, until }) => format.span({ from, until }) },
      { name: own.measured, cell: ({ metric }) => vocabulary.metric[metric] },
      { name: own.used, isNumber: true, cell: ({ statement }) => usedOf(words, statement.used) },
      { name: own.cost, isNumber: true, cell: (meter) => format.money(meter.cost) },
      { name: document.invoice, cell: ({ invoice }) => (invoice === null ? null : invoiceOf(invoice)) },
    ],
  });
};

/** What a month may cost, and what happens then. */
export const limitIn = ({ format, messages }: Wording, currency: Currency, limit: UsageLimit | null): string => {
  const { metering: own } = messages;
  if (limit === null) return own.noLimit;
  return (limit.stops ? own.stopsAt : own.tellsAt)(format.money({ amount: limit.amount, currency }));
};

/** The fields with which it is set. */
export const limitFields = <M, Whole extends object>(
  { messages }: Wording,
  fields: Fields<M, Whole>,
  { path, set, value }: Form.Cell<typeof UsageLimit.Encoded | null, Whole>,
  currency: Currency,
) => {
  const { metering: own } = messages;
  return [
    fields.optionalAmount(
      {
        path: `${path}.amount`,
        value: value?.amount ?? null,
        set: (amount) => set(amount === null ? null : { amount, stops: value?.stops ?? false }),
      },
      currency,
      { label: own.limit, hint: own.limitHint, none: own.noLimit },
    ),
    value !== null && fields.checkbox(Form.at({ path, set, value }, "stops"), { label: own.stops }),
  ] as const;
};
