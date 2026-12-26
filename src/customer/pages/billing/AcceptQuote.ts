/** The form in front of a quote that accepts it, with the invoices that come of that. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Day, Status } from "#components/Show";
import { Finish, Wrong } from "#components/Submission";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import * as CalendarDate from "#domain/CalendarDate";
import { InvoiceId } from "#domain/Ids";
import { OwnQuoteAcceptance, QuoteView } from "#domain/Quotes";
import { Rate, whole } from "#domain/Rate";
import type { HostName } from "#domain/Text";

import { Agreed, Agreement } from "../../Agreement.ts";
import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { canOrder, StateOf } from "../store/Domains.ts";
import { FollowNames, lookOf } from "../store/Queries.ts";

class Accept extends UiHttpApi.CommandService<Accept>()("customer/AcceptQuote", {
  ...commands,
  group: "quotes",
  endpoint: "accept",
}) {}

const { id, version } = QuoteView.fields;

/** The names that it registers, which somebody else can take as long as nobody has accepted it. */
const registeredWith = ({ order }: QuoteView): ReadonlyArray<HostName> =>
  Array.map(
    Array.filter(order?.domains ?? [], ({ kind }) => kind === "register"),
    ({ name }) => name,
  );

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
  queries: {
    /** Somebody may have registered a domain since the quote was made. */
    found: {
      query: FollowNames,
      args: ({ props: { quote }, reads: { visit } }) => {
        const names = registeredWith(quote);
        return Array.isReadonlyArrayEmpty(names) ? undefined : { ...lookOf(visit.reading), names };
      },
    },
  },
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
      const { domain } = texts.store;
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
      const found = Option.getOrNull(AsyncResult.value(h.queries.found));
      const isAwaited = (name: HostName) => found !== null && Array.contains(found.awaited, name);
      const isGone = found !== null && Array.some(found.domains, (one) => !isAwaited(one.name) && !canOrder(one));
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
            found !== null &&
              Table(h, words, {
                rows: found.domains,
                key: ({ name }) => name,
                empty: { add: null },
                columns: [
                  { name: domain.name, cell: ({ name }) => format.host(name) },
                  {
                    name: domain.state,
                    cell: ({ name, state }) =>
                      isAwaited(name) ? Status(h, "quiet", domain.asking) : StateOf(h, texts.store, state),
                  },
                ],
              }),
            fields.text(fields.cell("purchaseOrder"), { label: document.purchaseOrder }),
            Agreement(texts, fields, fields.cell("isAgreed"), site),
            Effects(h, words, [
              ...Array.map(invoices, ({ amount, name }) => ({
                icon: "invoice" as const,
                name,
                end: format.money({ amount, currency }),
              })),
              ...(session === null ? [] : [{ icon: "mail" as const, name: invoice.receipt, end: session.email }]),
            ]),
            isGone
              ? h.div
                  .class("stack")
                  .children(Wrong(h, messages.rule.domain_not_available), Finish(h, words, back, null))
              : fields.finish(own.accept, back),
          );
        },
      });
    },
  })
  .pipe(Component.provide([Accept.layer, FollowNames.layer]));
