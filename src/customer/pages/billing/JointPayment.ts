/** Several invoices that are paid at once: how much that is, how to pay it, and which they are. */
import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Front } from "#components/Front";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Beside, Head, Part } from "#components/Record";
import { Day } from "#components/Show";
import { HoldBadge, InvoiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { isPaying } from "#domain/Hold";
import type { JointPaymentView } from "#domain/Invoices";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Payment } from "./Payment.ts";
import { ShareForm } from "./ShareForm.ts";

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

const Message = UiSchema.TaggedEnum({ Begun: {}, Paid: {} });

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
      Paid: ($) => $.run(address.replace({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { document } = words.messages;
      const { invoice, invoices: list, joint: own, share } = texts.billing;
      const { params, search } = h.props.route;
      const { payment } = search;

      /** What became of the last attempt, or why nothing is to be paid any more. */
      const notice = ({ invoices, ways }: JointPaymentView) => {
        if (ways !== null) {
          return payment === undefined
            ? null
            : h.p
                .class("notice", payment === "failed" ? "notice-bad" : "notice-warn")
                .children(payment === "failed" ? invoice.failed : invoice.pending);
        }
        if (Array.some(invoices, ({ hold }) => isPaying(hold))) {
          return h.p.class("notice").children(invoice.awaited);
        }
        return Array.every(invoices, ({ status }) => status === "paid")
          ? h.p.class("notice notice-good").children(own.paid)
          : h.p.class("notice").children(own.over);
      };

      return LoadedPage(h, words, payment === "pending" ? h.queries.awaited : h.queries.joint, (joint) => {
        const { balance, id, invoices, ways } = joint;
        // Whoever waits for a payment shall not pay twice. The ways to pay are back without it in the address.
        const isOpen = ways !== null && payment !== "pending";
        const unpaid = Array.filter(invoices, ({ status }) => status === "unpaid");
        const Invoices = Part(
          h,
          { title: texts.titles.Invoices },
          Table(h, words, {
            rows: invoices,
            key: (one) => one.id,
            empty: { add: null },
            columns: [
              {
                name: list.invoice,
                cell: ({ id: billed, number }) =>
                  h.a.attr("href", CustomerRoute.Invoice.href({ params: { id: billed } })).children(number),
              },
              {
                name: list.status,
                cell: ({ hold, status }) =>
                  hold === null ? InvoiceBadge(h, words, status) : HoldBadge(h, words, hold),
              },
              { name: document.dueOn, cell: ({ dueOn }) => Day(h, words, dueOn) },
              { name: document.balance, cell: ({ balance: left }) => format.money(left), isNumber: true },
            ],
            sums: [{ label: document.balance, value: format.money(balance), isTotal: true }],
          }),
        );
        return Page(h, {
          props: { title: texts.titles.JointPayment },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                actions: [
                  isOpen &&
                    LinkButton(h, {
                      label: share.title,
                      icon: "link",
                      href: CustomerRoute.JointPayment.href({ params, search: { form: "share" } }),
                    }),
                ],
              }),
              h.div.attr("role", "status").children(notice(joint)),
              Front(h, {
                props: { title: isOpen && search.form === "share" ? share.title : null, name: "form" },
                slots: {
                  form:
                    Array.isReadonlyArrayNonEmpty(unpaid) &&
                    ShareForm(h, {
                      props: {
                        invoices: Array.map(unpaid, ({ id: billed, number }) => ({ id: billed, number: number ?? "" })),
                        balance,
                        back: CustomerRoute.JointPayment.href({ params }),
                      },
                    }),
                },
              }),
              !isOpen
                ? Invoices
                : Beside(
                    h,
                    [Invoices],
                    h.div.class("card").children(
                      Payment(h, {
                        props: { id, about: document.total, balance, ways, charge: null, back: null },
                        onEmit: { Begun: () => Message.Begun(), Paid: () => Message.Paid() },
                      }),
                    ),
                  ),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetJointPayment.layer, AwaitJointPayment.layer]));
