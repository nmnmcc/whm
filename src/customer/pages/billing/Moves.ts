/** What was paid for an invoice and what went back, below what is awaited and what comes by itself. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { Part } from "#components/Record";
import { Day, Status } from "#components/Show";
import { HoldBadge } from "#components/Status";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import type { OwnInvoiceView } from "#domain/Invoices";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";
import { moduleName } from "#localization/Cells";

import { methodName } from "./Charged.ts";

export const Moves = <M>(
  h: Html.H<M>,
  words: Wording,
  { billing: { invoices: list } }: CustomerTexts,
  { awaited, balance, charge, hold, payments, total: { currency } }: OwnInvoiceView,
) => {
  const { format, messages, naming } = words;
  const { document, vocabulary } = messages;
  const moves = [
    ...(awaited === null
      ? []
      : [
          {
            key: "awaited",
            day: null,
            way: awaited.gateway === null ? "" : moduleName(awaited.gateway, naming),
            state: HoldBadge(h, words, hold === "Transfer" ? "Transfer" : "Payment"),
            reference: awaited.reference ?? "",
            amount: balance.amount,
          },
        ]),
    ...(charge === null
      ? []
      : [
          {
            key: "charge",
            day: charge.day,
            way: methodName(charge.method),
            state: Status(h, "quiet", list.scheduled),
            reference: "",
            amount: balance.amount,
          },
        ]),
    ...Array.map(payments, (moved) => ({
      key: moved.id,
      day: moved.paidOn,
      way: moved.method === "" ? moduleName(moved.gateway, naming) : moved.method,
      state: h.span(vocabulary.transactionKind[moved.kind]),
      reference: moved.reference,
      amount: moved.amount,
    })),
  ];
  return (
    Array.isReadonlyArrayNonEmpty(moves) &&
    Part(
      h,
      { title: document.payments },
      Table(h, words, {
        rows: moves,
        key: (one) => one.key,
        empty: { add: null },
        columns: [
          { name: document.day, cell: ({ day }) => day !== null && Day(h, words, day) },
          { name: document.method, cell: ({ way }) => way },
          { name: list.status, cell: ({ state }) => state },
          { name: document.reference, cell: ({ reference }) => reference },
          {
            name: document.amount,
            cell: ({ amount }) => format.money({ amount, currency }),
            isNumber: true,
          },
        ],
      }),
    )
  );
};
