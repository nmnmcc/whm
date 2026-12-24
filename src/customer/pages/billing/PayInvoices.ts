/** The way to pay some unpaid invoices: one of them on its page, and several with one payment, if the operator wants that. */
import { Array, pipe, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton, Look } from "#components/Button";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { JointPaymentId } from "#domain/Ids";
import { OwnInvoiceEntry } from "#domain/Invoices";
import { InvoiceGathering, mostGathered } from "#domain/Payments";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { isPayable } from "./Owed.ts";
import { payLink } from "./PayLink.ts";

class Gather extends UiHttpApi.CommandService<Gather>()("customer/GatherInvoices", {
  ...commands,
  group: "billing",
  endpoint: "gatherInvoices",
}) {}

const GatherButton = Action.make("GatherInvoices", InvoiceGathering, {
  command: Gather,
  args: (payload) => ({ payload }),
});

const Message = UiSchema.TaggedEnum({ Gathered: { id: JointPaymentId } });

const { JointPayment: address } = Router.navigable(CustomerRoute);

export const PayInvoices = Html.component({
  name: "PayInvoices",
  props: Schema.Struct({ invoices: Schema.Array(OwnInvoiceEntry), look: Schema.optionalKey(Look) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Gathered: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { invoices, look = "side" } = h.props;
      const payable = pipe(invoices, Array.filter(isPayable), Array.take(mostGathered));
      if (!Array.isReadonlyArrayNonEmpty(payable)) return h.span.attr("hidden", "");
      const [{ balance, id }] = payable;
      const sum = Amount.sumAll(Array.map(payable, (invoice) => invoice.balance.amount));
      const label = texts.billing.invoice.payAmount(words.format.money({ ...balance, amount: sum }));
      if (payable.length === 1) {
        return LinkButton(h, { label, look, href: payLink(id) });
      }
      return visit.site.jointPayments
        ? GatherButton(h, {
            props: { subject: { invoices: Array.map(payable, (invoice) => invoice.id) }, label, look },
            onEmit: { Done: ({ result }) => Message.Gathered({ id: result }) },
          })
        : h.span.attr("hidden", "");
    },
  })
  .pipe(Component.provide(Gather.layer));
