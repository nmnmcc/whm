/** The form in front of a quote that accepts it, with the invoices that come of that. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Day } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import * as CalendarDate from "#domain/CalendarDate";
import { InvoiceId } from "#domain/Ids";
import { OwnQuoteAcceptance, QuoteView } from "#domain/Quotes";
import { Rate, whole } from "#domain/Rate";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Agreed, Terms } from "../store/Terms.ts";

class Accept extends UiHttpApi.CommandService<Accept>()("customer/AcceptQuote", {
  ...commands,
  group: "quotes",
  endpoint: "accept",
}) {}

const { id, version } = QuoteView.fields;

const Body = Form.about("AcceptQuoteForm", Schema.Struct({ id, version }), {
  input: Schema.Struct({ purchaseOrder: OwnQuoteAcceptance.fields.purchaseOrder, isAgreed: Agreed }),
  command: Accept,
  args: ({ purchaseOrder }, { id: quoteId, version: read }) => ({
    params: { id: quoteId },
    payload: { version: read, purchaseOrder },
  }),
  isOnceOnly: true,
});

const Message = UiSchema.TaggedEnum({ Sent: { result: InvoiceId } });
const Events = UiSchema.TaggedEnum({ Accepted: { invoice: InvoiceId } });

export const AcceptQuote = Html.component({
  name: "AcceptQuote",
  props: Schema.Struct({
    quote: QuoteView,
    /** The page that this is in front of. */
    back: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Sent: ($, { result }) => $.emit(Events.Accepted({ invoice: result })) },
    view: (h) => {
      const {
        texts,
        visit: { session, site },
        words,
      } = h.reads;
      const { format, messages, today } = words;
      const { document } = messages;
      const { invoice, quotes: own } = texts.billing;
      const { back, quote } = h.props;
      const { currency, deposit, total } = quote;
      const invoices =
        deposit === null
          ? [{ name: texts.titles.Invoice, share: Rate.make(whole), day: today, amount: total }]
          : [
              { name: own.deposit, share: deposit.share, day: today, amount: deposit.now },
              {
                name: own.rest,
                share: Rate.make(whole - deposit.share),
                day: CalendarDate.addDays(today, deposit.restAfter),
                amount: deposit.rest,
              },
            ];
      return Body(h, {
        props: {
          success: null,
          subject: { id: quote.id, version: quote.version },
          initial: { purchaseOrder: "", isAgreed: site.termsUrl === null },
        },
        onEmit: { Sent: Message.Sent },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            Table(h, words, {
              rows: invoices,
              key: ({ name }) => name,
              empty: { add: null },
              columns: [
                { name: texts.titles.Invoice, cell: ({ name }) => name },
                { name: own.share, cell: ({ share }) => format.rate(share) },
                { name: document.dueOn, cell: ({ day }) => Day(h, words, day) },
                { name: document.amount, isNumber: true, cell: ({ amount }) => format.money({ amount, currency }) },
              ],
              sums: [{ label: document.total, value: format.money({ amount: total, currency }), isTotal: true }],
            }),
            fields.text(fields.cell("purchaseOrder"), { label: document.purchaseOrder }),
            site.termsUrl !== null &&
              Terms(h, {
                url: site.termsUrl,
                label: texts.frame.terms,
                box: fields.checkbox(fields.cell("isAgreed"), { label: texts.store.checkout.agree }),
              }),
            Effects(h, words, [
              ...Array.map(invoices, ({ amount, name }) => ({
                icon: "invoice" as const,
                name,
                end: format.money({ amount, currency }),
              })),
              ...(session === null ? [] : [{ icon: "mail" as const, name: invoice.receipt, end: session.email }]),
            ]),
            fields.finish(own.accept, back),
          );
        },
      });
    },
  })
  .pipe(Component.provide(Accept.layer));
