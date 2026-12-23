/** Makes one invoice of several that a customer has not paid. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { CustomerId, InvoiceId } from "#domain/Ids";
import { InvoiceMerger } from "#domain/Invoices";

import { commands, queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListUnpaid extends UiHttpApi.QueryService<ListUnpaid>()("staff/ListUnpaid", {
  ...queries,
  group: "staffBilling",
  endpoint: "invoices",
}) {}
class Merge extends UiHttpApi.CommandService<Merge>()("staff/MergeInvoices", {
  ...commands,
  group: "staffBilling",
  endpoint: "mergeInvoices",
}) {}

const MergeForm = Form.about("MergeInvoicesForm", CustomerId, {
  input: InvoiceMerger,
  command: Merge,
  args: (payload, id) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ Merged: { id: InvoiceId } });

const { Invoice: address } = Router.navigable(StaffRoute);

export const MergeInvoices = Html.component({
  name: "MergeInvoices",
  props: Schema.Struct({ route: StaffRoute.subset(["MergeInvoices"]) }),
  model: Schema.Null,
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
    init: () => null,
    update: { Merged: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { billing, titles } = texts;
      const own = billing.merging;
      const { params, search } = h.props.route;
      return LoadedPage(h, words, h.queries.unpaid, ({ entries }) =>
        Page(h, {
          props: { title: titles.MergeInvoices },
          view: (page) =>
            h.section.class("stack").children(
              page.title(h.h1),
              Facts(h, [
                [titles.Customer, entries[0] === undefined ? null : CustomerLink(h, words, visit, entries[0].customer)],
              ]),
              entries.length < 2
                ? h.p(own.tooFew)
                : MergeForm(h, {
                    props: {
                      subject: params.id,
                      initial: {
                        invoices: Array.filter(
                          Array.map(entries, ({ id }) => id),
                          (id) => id === search.chosen,
                        ),
                      },
                    },
                    onEmit: { Sent: ({ result }) => Message.Merged({ id: result }) },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      return fields.form(
                        h.p(own.hint),
                        fields.checks(fields.cell("invoices"), {
                          label: titles.Invoices,
                          options: Array.map(entries, ({ balance, dueOn, id, number }) => ({
                            value: id,
                            label: `${number} · ${format.money(balance)} · ${format.day(dueOn)}`,
                          })),
                        }),
                        fields.finish(own.submit, StaffRoute.Invoices.href({ search: { customerId: params.id } })),
                      );
                    },
                  }),
            ),
        }),
      );
    },
  })
  .pipe(Component.provide([ListUnpaid.layer, Merge.layer]));
