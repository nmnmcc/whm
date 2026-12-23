/** The credit of the account: how much there is, how to get more, and how it has changed. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import type { Amount } from "#domain/Amount";
import { CreditPurchase, CreditReason, type CreditView } from "#domain/Credit";
import { InvoiceId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListCredit extends UiHttpApi.QueryService<ListCredit>()("customer/ListCredit", {
  ...queries,
  group: "billing",
  endpoint: "credit",
}) {}
class BuyCredit extends UiHttpApi.CommandService<BuyCredit>()("customer/BuyCredit", {
  ...commands,
  group: "billing",
  endpoint: "buyCredit",
}) {}

const CreditForm = Form.make("CreditForm", {
  input: CreditPurchase,
  command: BuyCredit,
  args: (payload) => ({ payload }),
});

const Message = UiSchema.TaggedEnum({ Bought: { invoice: InvoiceId } });

const { Invoice: address } = Router.navigable(CustomerRoute);

export const Credit = Html.component({
  name: "Credit",
  props: Schema.Struct({ route: CustomerRoute.subset(["Credit"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { credit: { query: ListCredit, args: ({ props }) => ({ query: props.route.search }) } },
})
  .make({
    init: () => null,
    update: {
      Bought: ($, { invoice }) => $.run(address.push({ params: { id: invoice } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages } = words;
      const { document } = messages;
      const { credit: own } = texts.billing;
      const reasons = messages.credit(format);
      const refusal = ({ offer }: CreditView) => {
        if (offer.lacksOrder) return own.lacksOrder;
        return offer.maximum !== null && offer.maximum < Math.max(1, offer.minimum ?? 0) ? own.full : undefined;
      };
      const range = ({ balance, offer: { maximum, minimum } }: CreditView) => {
        const said = (amount: Amount) => format.money({ ...balance, amount });
        if (maximum === null) return minimum === null ? undefined : own.atLeast(said(minimum));
        return minimum === null ? own.atMost(said(maximum)) : own.between(said(minimum), said(maximum));
      };
      return Page(h, {
        props: { title: texts.titles.Credit },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.credit, (credit) =>
              h.div.class("stack stack-l").children(
                h.div.class("columns").children(
                  h.section
                    .class("stack")
                    .children(
                      h.h2(own.balance),
                      h.p.class("figure").children(format.money(credit.balance)),
                      h.p(own.about),
                    ),
                  h.section.class("card stack").children(
                    h.h2(own.buy),
                    refusal(credit) === undefined
                      ? CreditForm(h, {
                          props: { success: null, subject: null, initial: { amount: Number.NaN } },
                          onEmit: { Sent: ({ result }) => Message.Bought({ invoice: result }) },
                          view: (form) => {
                            const fields = Fields.of(h, words, form);
                            return fields.form(
                              fields.amount(fields.cell("amount"), credit.balance.currency, {
                                label: document.amount,
                                hint: range(credit),
                              }),
                              fields.submit(own.next),
                            );
                          },
                        })
                      : h.p(refusal(credit)),
                  ),
                ),
                h.section.class("stack").children(
                  h.h2(own.changes),
                  Table(h, words, {
                    rows: credit.entries,
                    key: ({ id }) => id,
                    empty: { text: own.empty, add: null },
                    columns: [
                      {
                        name: own.reason,
                        cell: ({ invoiceId, reason }) => {
                          const text = CreditReason.match(reason, reasons);
                          return invoiceId === null
                            ? text
                            : h.a
                                .attr("href", CustomerRoute.Invoice.href({ params: { id: invoiceId } }))
                                .children(text);
                        },
                      },
                      { name: document.day, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                      { name: document.amount, cell: ({ amount }) => format.money(amount), isNumber: true },
                    ],
                  }),
                  Pager(h, words, h.props.route.search.before, nextOf(credit), (search) =>
                    CustomerRoute.Credit.href({ search }),
                  ),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListCredit.layer, BuyCredit.layer]));
