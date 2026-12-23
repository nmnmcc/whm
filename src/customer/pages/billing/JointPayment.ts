/** Several invoices that are paid at once: how much that is, how to pay it, and which they are. */
import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Day } from "#components/Show";
import { HoldBadge, InvoiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import type { JointPaymentView } from "#domain/Invoices";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Payment } from "./Payment.ts";

class GetJointPayment extends UiHttpApi.QueryService<GetJointPayment>()("customer/GetJointPayment", {
  ...queries,
  group: "billing",
  endpoint: "jointPayment",
}) {}
/** The same while the payment is on its way. */
class AwaitJointPayment extends UiHttpApi.QueryService<AwaitJointPayment>()("customer/AwaitJointPayment", {
  ...queries,
  group: "billing",
  endpoint: "jointPayment",
  refetchInterval: (result) => (AsyncResult.isSuccess(result) && result.value.ways === null ? undefined : "5 seconds"),
}) {}

const Message = UiSchema.TaggedEnum({ Begun: {} });

const { JointPayment: address } = Router.navigable(CustomerRoute);

export const JointPayment = Html.component({
  name: "JointPayment",
  props: Schema.Struct({ route: CustomerRoute.subset(["JointPayment"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    joint: {
      query: GetJointPayment,
      args: ({ props: { route } }) => (route.search.payment === "pending" ? undefined : { params: route.params }),
    },
    awaited: {
      query: AwaitJointPayment,
      args: ({ props: { route } }) => (route.search.payment === "pending" ? { params: route.params } : undefined),
    },
  },
})
  .make({
    init: () => null,
    update: {
      Begun: ($) =>
        $.run(address.replace({ params: $.props.route.params, search: { payment: "pending" } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { document } = words.messages;
      const { invoice, invoices: list, joint: own } = texts.billing;
      const { payment } = h.props.route.search;

      const state = ({ balance, id, invoices, ways }: JointPaymentView) => {
        if (ways === null) {
          if (Array.some(invoices, ({ hold }) => hold === "Payment"))
            return h.p.class("notice").children(invoice.awaited);
          return Array.every(invoices, ({ status }) => status === "paid")
            ? h.p.class("notice notice-good").children(own.paid)
            : h.p.class("notice").children(own.over);
        }
        return h.div.class("card stack").children(
          h.h2(invoice.pay),
          h.p(h.strong(own.due(format.money(balance)))),
          payment === "pending" && h.p.class("notice notice-warn").children(invoice.pending),
          payment === "failed" && h.p.class("notice notice-bad").children(invoice.failed),
          // Whoever waits for a payment shall not pay twice. The ways to pay are back without it in the address.
          payment !== "pending" &&
            Payment(h, { props: { id, balance, ways }, onEmit: { Begun: () => Message.Begun() } }),
        );
      };

      return LoadedPage(h, words, payment === "pending" ? h.queries.awaited : h.queries.joint, (joint) =>
        Page(h, {
          props: { title: texts.titles.JointPayment },
          view: (page) =>
            h.section.class("stack stack-l").children(
              page.title(h.h1),
              h.div.attr("role", "status").children(state(joint)),
              Table(h, words, {
                rows: joint.invoices,
                key: ({ id }) => id,
                empty: { add: null },
                columns: [
                  {
                    name: list.invoice,
                    cell: ({ id, number }) =>
                      h.a.attr("href", CustomerRoute.Invoice.href({ params: { id } })).children(number),
                  },
                  {
                    name: list.status,
                    cell: ({ hold, status }) =>
                      hold === null ? InvoiceBadge(h, words, status) : HoldBadge(h, words, hold),
                  },
                  { name: document.dueOn, needsName: true, cell: ({ dueOn }) => Day(h, words, dueOn) },
                  { name: document.balance, cell: ({ balance }) => format.money(balance), isNumber: true },
                ],
              }),
            ),
        }),
      );
    },
  })
  .pipe(Component.provide([GetJointPayment.layer, AwaitJointPayment.layer]));
