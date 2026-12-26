/** How the amounts of an invoice come about: the days that each line pays for, the taxes on them, and what was paid. */
import { Array, Equal, Struct } from "effect";
import type { Html } from "effect/ui/html";

import { DownloadButton } from "#components/Button";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import { daysOf } from "#domain/Cycle";
import type { InvoiceLine, LinePart, OwnInvoiceView } from "#domain/Invoices";
import type { SiteView } from "#domain/Site";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";
import { sumsOf } from "#localization/Sums";

import { addresses } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Moves } from "./Moves.ts";
import { StandingOf } from "./Owed.ts";

interface Row extends Pick<InvoiceLine, "period" | "taxable">, Pick<LinePart, "amount" | "name" | "price"> {
  readonly key: string;
  /** Nothing if it is for no part of a cycle. */
  readonly days: Pick<LinePart, "days" | "of"> | null;
}

/** A line as a sum of days, or as it is if it costs what one cycle does. */
const rowsOf = ({ amount, description, id, parts, period, taxable }: InvoiceLine): ReadonlyArray<Row> => {
  const line = { taxable, period };
  return Array.isReadonlyArrayNonEmpty(parts)
    ? Array.map(parts, ({ days, name, of, ...part }, index) => ({
        ...line,
        ...part,
        key: `${id} ${index}`,
        name,
        days: of === 1 ? null : { days, of },
      }))
    : [{ ...line, key: id, name: description, price: amount, days: null, amount }];
};

export const Amounts = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: CustomerTexts,
  site: Pick<SiteView, "url">,
  invoice: OwnInvoiceView,
) => {
  const { format, messages } = words;
  const { document, statement } = messages;
  const { amounts: own, invoice: ofInvoice } = texts.billing;
  const { id, lines, number, taxes } = invoice;
  const { amount: total, currency } = invoice.total;
  const money = (amount: typeof total) => format.money({ amount, currency });
  // It is said once above all lines if it is the same for all of them.
  const [period, ...others] = Array.dedupeWith(Array.map(lines, Struct.get("period")), Equal.equals);
  const common = Array.isReadonlyArrayEmpty(others) ? (period ?? null) : null;
  const rows = Array.flatMap(lines, rowsOf);
  const rate = format.list(Array.map(taxes, (tax) => format.rate(tax.rate)));
  return Page(h, {
    props: { title: own.title, isPrivate: true },
    view: (page) =>
      h.article.class("stack stack-l").children(
        Head(h, {
          title: page.title(h.h1),
          state: StandingOf(h, words, texts, invoice),
          actions: [
            DownloadButton(h, site, { label: ofInvoice.pdf, path: addresses.documents.invoice({ params: { id } }) }),
          ],
        }),
        Figures(h, [
          [
            texts.orders.invoice,
            h.a.attr("href", CustomerRoute.Invoice.href({ params: { id } })).children(number ?? ofInvoice.title("")),
          ],
          [statement.period, common === null ? null : format.period(common)],
          [own.days, common === null ? null : format.number(daysOf(common))],
          [document.total, money(total)],
        ]),
        Part(
          h,
          { title: texts.billing.owed.contents },
          Table(h, words, {
            rows,
            key: ({ key }) => key,
            empty: { add: null },
            columns: [
              { name: document.description, cell: ({ name }) => name },
              { name: statement.period, cell: (row) => row.period !== null && format.period(row.period) },
              { name: own.price, cell: ({ price }) => money(price), isNumber: true },
              {
                name: own.days,
                cell: ({ days }) => days !== null && `${format.number(days.days)} / ${format.number(days.of)}`,
                isNumber: true,
              },
              { name: own.rate, cell: ({ taxable }) => (taxable && rate !== "" ? rate : "–"), isNumber: true },
              { name: document.amount, cell: ({ amount }) => money(amount), isNumber: true },
            ],
            sums: sumsOf({ ...invoice, currency, total }, words),
          }),
        ),
        h.div.class("columns columns-l").children(
          Array.isReadonlyArrayNonEmpty(taxes) &&
            Part(
              h,
              { title: own.tax },
              Table(h, words, {
                rows: taxes,
                key: ({ name, rate: charged }) => `${name} ${charged}`,
                empty: { add: null },
                columns: [
                  { name: own.tax, cell: ({ name }) => name },
                  { name: own.rate, cell: (tax) => format.rate(tax.rate), isNumber: true },
                  { name: own.net, cell: ({ base }) => money(base), isNumber: true },
                  { name: document.amount, cell: ({ amount }) => money(amount), isNumber: true },
                ],
              }),
            ),
          Moves(h, words, texts, invoice),
        ),
      ),
  });
};
