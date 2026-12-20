/** Where customers choose the invoices that they pay at once. */
import { Array, pipe, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { JointPaymentId } from "#domain/Ids";
import { InvoiceGathering } from "#domain/Payments";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListUnpaid extends UiHttpApi.QueryService<ListUnpaid>()("customer/ListUnpaid", {
  ...queries,
  group: "billing",
  endpoint: "invoices",
}) {}
class Gather extends UiHttpApi.CommandService<Gather>()("customer/GatherInvoices", {
  ...commands,
  group: "billing",
  endpoint: "gatherInvoices",
}) {}

const GatheringForm = Form.make("GatherInvoicesForm", {
  input: InvoiceGathering,
  command: Gather,
  args: (payload) => ({ payload }),
});

const Message = UiSchema.TaggedEnum({ Gathered: { id: JointPaymentId } });

const { JointPayment: address } = Router.navigable(CustomerRoute);

export const GatherInvoices = Html.component({
  name: "GatherInvoices",
  props: Schema.Struct({ route: CustomerRoute.subset(["GatherInvoices"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { unpaid: { query: ListUnpaid, args: () => ({ query: { status: "unpaid" as const } }) } },
})
  .make({
    init: () => null,
    update: { Gathered: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages } = words;
      const { joint: own } = texts.billing;
      return LoadedPage(h, words, h.queries.unpaid, ({ entries }) => {
        const payable = Array.filter(entries, ({ hold }) => hold !== "Payment");
        return Page(h, {
          props: { title: texts.titles.GatherInvoices },
          view: (page) =>
            h.section.class("stack").children(
              page.title(h.h1),
              !Array.isReadonlyArrayNonEmpty(payable)
                ? h.p(own.none)
                : GatheringForm(h, {
                    props: { subject: null, initial: { invoices: Array.map(payable, ({ id }) => id) } },
                    onEmit: { Sent: ({ result }) => Message.Gathered({ id: result }) },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      const chosen = fields.cell("invoices");
                      const total = pipe(
                        payable,
                        Array.filter(({ id }) => Array.contains(chosen.value, id)),
                        Array.map(({ balance }) => balance.amount),
                        Amount.sumAll,
                      );
                      return fields.form(
                        fields.checks(chosen, {
                          label: own.choose,
                          options: Array.map(payable, ({ balance, dueOn, id, number }) => ({
                            value: id,
                            label: own.option(number ?? "", format.money(balance), format.day(dueOn)),
                          })),
                        }),
                        Facts(h, [[messages.document.total, format.money({ ...payable[0].balance, amount: total })]]),
                        fields.submit(own.next),
                      );
                    },
                  }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([ListUnpaid.layer, Gather.layer]));
