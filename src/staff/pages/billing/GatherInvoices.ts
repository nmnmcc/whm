/** Asks a customer for one payment of several invoices, which all stay. */
import { Array, pipe, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { isPaying } from "#domain/Hold";
import { CustomerId } from "#domain/Ids";
import { PaymentLink } from "#domain/PaymentLinks";
import { StaffInvoiceGathering } from "#domain/Payments";

import { commands, queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListUnpaid extends UiHttpApi.QueryService<ListUnpaid>()("staff/ListPayable", {
  ...queries,
  group: "staffBilling",
  endpoint: "invoices",
}) {}
class Gather extends UiHttpApi.CommandService<Gather>()("staff/GatherInvoices", {
  ...commands,
  group: "staffBilling",
  endpoint: "gatherInvoices",
}) {}

const GatheringForm = Form.about("GatherInvoicesForm", CustomerId, {
  input: StaffInvoiceGathering,
  command: Gather,
  args: (payload, id) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ Gathered: { link: PaymentLink } });

export const GatherInvoices = Html.component({
  name: "GatherInvoices",
  props: Schema.Struct({ route: StaffRoute.subset(["GatherInvoices"]) }),
  model: Schema.Struct({ link: Schema.NullOr(PaymentLink) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    unpaid: {
      query: ListUnpaid,
      args: ({ props: { route } }) => ({ query: { customerId: route.params.id, status: "unpaid" as const } }),
    },
  },
})
  .make({
    init: () => ({ link: null }),
    update: { Gathered: (_, { link }) => ({ link }) },
    view: (h, { link }) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { billing, titles } = texts;
      const own = billing.gathering;
      const { params, search } = h.props.route;
      return LoadedPage(h, words, h.queries.unpaid, ({ entries }) => {
        const payable = Array.filter(entries, ({ hold }) => !isPaying(hold));
        const form = (first: (typeof payable)[number]) =>
          GatheringForm(h, {
            props: {
              subject: params.id,
              initial: {
                invoices: pipe(
                  Array.map(payable, ({ id }) => id),
                  Array.filter((id) => search.chosen === undefined || id === search.chosen),
                ),
                announce: true,
              },
            },
            onEmit: { Sent: ({ result }) => Message.Gathered({ link: result }) },
            view: (sheet) => {
              const fields = Fields.of(h, words, sheet);
              const chosen = fields.cell("invoices");
              const total = pipe(
                payable,
                Array.filter(({ id }) => Array.contains(chosen.value, id)),
                Array.map(({ balance }) => balance.amount),
                Amount.sumAll,
              );
              return fields.form(
                fields.checks(chosen, {
                  label: titles.Invoices,
                  options: Array.map(payable, ({ balance, dueOn, id, number }) => ({
                    value: id,
                    label: billing.money.owed(number ?? "", format.money(balance), format.day(dueOn)),
                  })),
                }),
                Facts(h, [[messages.document.total, format.money({ ...first.balance, amount: total })]]),
                fields.checkbox(fields.cell("announce"), { label: own.announce }),
                fields.finish(own.submit, StaffRoute.Invoices.href({ search: { customerId: params.id } })),
              );
            },
          });
        return Page(h, {
          props: { title: titles.GatherInvoices },
          view: (page) =>
            h.section.class("stack").children(
              page.title(h.h1),
              Facts(h, [
                [titles.Customer, entries[0] === undefined ? null : CustomerLink(h, words, visit, entries[0].customer)],
                [own.link, link === null ? null : Copyable(h, { props: { text: link.url } })],
              ]),
              link === null && (payable[0] === undefined ? h.p(own.none) : form(payable[0])),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([ListUnpaid.layer, Gather.layer]));
