/** What can be done for a customer: an order at once, acting for them beside it, and everything else in one menu. */
import { Adaptive } from "@nmnmcc/material/adaptive/Breakpoint";
import { LinkButton } from "@nmnmcc/material/Button";
import { Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Leave } from "#components/Leave";
import * as More from "#components/More";
import { Words } from "#components/Words";
import { CustomerRoute } from "#customer/routes";
import { CustomerView } from "#domain/Accounts";
import { CustomerId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { MarkCustomer } from "./Standing.ts";

class Act extends UiHttpApi.CommandService<Act>()("staff/ActForCustomer", {
  ...commands,
  invalidates: () => [],
  group: "customers",
  endpoint: "act",
}) {}
class CloseCustomer extends UiHttpApi.CommandService<CloseCustomer>()("staff/CloseCustomer", {
  ...commands,
  group: "customers",
  endpoint: "close",
}) {}

const CustomerMenu = More.make("CustomerMenu", CustomerId, {
  act: More.doing({ command: Act, needs: "customers.act", args: (id: CustomerId) => ({ params: { id } }) }),
  deactivate: More.doing({
    command: MarkCustomer,
    args: (id: CustomerId) => ({ params: { id }, payload: { status: "inactive" as const } }),
  }),
  close: More.doing({
    command: CloseCustomer,
    needs: "customers.close",
    args: (id: CustomerId) => ({ params: { id } }),
  }),
});

const Message = UiSchema.TaggedEnum({ Did: { name: Schema.String } });

export const CustomerActions = Html.component({
  name: "CustomerActions",
  props: CustomerView.mapFields(({ id, name, status }) => ({ id, name, status })),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: {
      Did: ($, { name }) =>
        name === "act" ? $.run(Leave.make({ to: CustomerRoute.Home.href() }).pipe(Command.asNoop)) : $.model,
    },
    view: (h) => {
      const { texts, visit } = h.reads;
      const { id, name, status } = h.props;
      const { billing, titles } = texts;
      const { credit, customer: own, erase, merge, state } = texts.customers;
      const { account, bill, sell, support } = own.groups;
      const params = { id };
      const search = { customer: id };
      const isOpen = status !== "closed";

      const page = (tag: StaffRoute["_tag"], entry: More.Entry): ReadonlyArray<More.Entry> =>
        isOpen && visit.sees(tag) ? [entry] : [];
      const bills = isOpen && visit.may("billing.change");
      const ends = visit.may("customers.delete");
      const canAct = isOpen && visit.may("customers.act");

      const entries: ReadonlyArray<More.Entry> = [
        ...(canAct ? [{ name: "act", label: own.act, icon: "switch_account" }] : []),
        ...page("NewService", {
          href: StaffRoute.NewService.href({ params }),
          label: titles.NewService,
          icon: "dns",
          group: sell,
        }),
        ...page("NewDomain", {
          href: StaffRoute.NewDomain.href({ params }),
          label: titles.NewDomain,
          icon: "language",
          group: sell,
        }),
        ...page("NewQuote", {
          href: StaffRoute.NewQuote.href({ search }),
          label: titles.NewQuote,
          icon: "request_quote",
          group: sell,
        }),
        ...page("NewInvoice", {
          href: StaffRoute.NewInvoice.href({ params }),
          label: titles.NewInvoice,
          icon: "receipt_long",
          group: bill,
        }),
        ...page("NewBillable", {
          href: StaffRoute.NewBillable.href({ params }),
          label: titles.NewBillable,
          icon: "playlist_add",
          group: bill,
        }),
        ...page("NewTransaction", {
          href: StaffRoute.NewTransaction.href({ params }),
          label: titles.NewTransaction,
          icon: "payments",
          group: bill,
        }),
        ...page("Renewals", {
          href: StaffRoute.Renewals.href({ params }),
          label: titles.Renewals,
          icon: "autorenew",
          group: bill,
        }),
        ...(bills
          ? [
              {
                href: StaffRoute.Customer.href({ params, search: { form: "due" } }),
                label: billing.ahead.due,
                icon: "event_upcoming",
                group: bill,
              },
              {
                href: StaffRoute.CustomerCredit.href({ params, search: { form: "new" } }),
                label: credit.invoice,
                icon: "account_balance_wallet",
                group: bill,
              },
            ]
          : []),
        ...page("NewTicket", {
          href: StaffRoute.NewTicket.href({ search }),
          label: titles.NewTicket,
          icon: "support_agent",
          group: support,
        }),
        ...page("Mailings", {
          href: StaffRoute.Mailings.href({ search }),
          label: own.write,
          icon: "mail",
          group: support,
        }),
        ...(status === "active"
          ? [{ name: "deactivate", label: state.deactivate, icon: "pause_circle", group: account }]
          : []),
        ...(ends && visit.may("customers.access")
          ? [
              {
                href: StaffRoute.Customer.href({ params, search: { form: "merge" } }),
                label: merge.open,
                icon: "merge",
                group: account,
              },
            ]
          : []),
        ...(isOpen
          ? [
              {
                name: "close",
                label: state.close,
                icon: "block",
                isBad: true,
                group: account,
                doubt: { question: state.closeQuestion(name), consequence: state.closeConsequence },
              },
            ]
          : []),
        ...(ends
          ? [
              {
                href: StaffRoute.Customer.href({ params, search: { form: "erase" } }),
                label: erase.open,
                icon: "delete_forever",
                isBad: true,
                group: account,
              },
            ]
          : []),
      ];

      return Adaptive(h, {
        view: ({ breakpoint, root }) =>
          root(h.div)
            .class("head-actions")
            .children(
              isOpen &&
                visit.sees("NewOrder") &&
                LinkButton(h, { label: titles.NewOrder, href: StaffRoute.NewOrder.href({ params }), color: "filled" }),
              CustomerMenu(h, {
                // A small window has room for one button beside the menu.
                props: { subject: id, entries, shown: canAct && breakpoint !== "compact" ? 1 : 0 },
                onEmit: { Done: ({ name: done }) => Message.Did({ name: done }) },
              }),
            ),
      });
    },
  })
  .pipe(Component.provide([Act.layer, MarkCustomer.layer, CloseCustomer.layer]));
