/** What can be done for a customer: an order at once, acting for them beside it, and everything else in one menu. */
import { Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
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
import { ListWatched, watchEntryOf, watching, WatchRecord } from "../../Watch.ts";
import { mayCheckCallers } from "./PinCheck.ts";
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
  ...watching((id: CustomerId) => ({ _tag: "Customer", id })),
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
  queries: { watched: { query: ListWatched, args: () => ({}) } },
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
      const { call, credit, customer: own, erase, merge, state } = texts.customers;
      const { account, bill, sell, support } = own.groups;
      const params = { id };
      const search = { customer: id };
      const isOpen = status !== "closed";

      const page = (tag: StaffRoute["_tag"], entry: More.Entry) => isOpen && visit.sees(tag) && entry;
      const bills = isOpen && visit.may("billing.change");
      const ends = visit.may("customers.delete");
      const canAct = isOpen && visit.may("customers.act");

      const watched = watchEntryOf(texts, h.queries.watched, id);
      const entries: ReadonlyArray<More.Entry | false> = [
        canAct && { name: "act", label: own.act, icon: "switch" },
        page("NewService", {
          href: StaffRoute.NewService.href({ params }),
          label: titles.NewService,
          icon: "server",
          group: sell,
        }),
        page("NewDomain", {
          href: StaffRoute.NewDomain.href({ params }),
          label: titles.NewDomain,
          icon: "domain",
          group: sell,
        }),
        page("NewQuote", {
          href: StaffRoute.NewQuote.href({ search }),
          label: titles.NewQuote,
          icon: "file",
          group: sell,
        }),
        page("NewInvoice", {
          href: StaffRoute.NewInvoice.href({ params }),
          label: titles.NewInvoice,
          icon: "invoice",
          group: bill,
        }),
        page("NewBillable", {
          href: StaffRoute.NewBillable.href({ params }),
          label: titles.NewBillable,
          icon: "add",
          group: bill,
        }),
        page("NewTransaction", {
          href: StaffRoute.NewTransaction.href({ params }),
          label: titles.NewTransaction,
          icon: "payment",
          group: bill,
        }),
        page("Renewals", {
          href: StaffRoute.Renewals.href({ params }),
          label: titles.Renewals,
          icon: "renew",
          group: bill,
        }),
        bills && {
          href: StaffRoute.Customer.href({ params, search: { form: "due" } }),
          label: billing.ahead.due,
          icon: "calendar",
          group: bill,
        },
        bills && {
          href: StaffRoute.CustomerCredit.href({ params, search: { form: "new" } }),
          label: credit.invoice,
          icon: "payment",
          group: bill,
        },
        page("NewTicket", {
          href: StaffRoute.NewTicket.href({ search }),
          label: titles.NewTicket,
          icon: "ticket",
          group: support,
        }),
        mayCheckCallers(visit) && {
          href: StaffRoute.Customer.href({ params, search: { form: "call" } }),
          label: call.open,
          icon: "phone",
          group: support,
        },
        page("Mailings", {
          href: StaffRoute.WriteMail.href({ search }),
          label: own.write,
          icon: "mail",
          group: support,
        }),
        {
          href: StaffRoute.Todos.href({ search: { edit: "new", of: "Customer", about: id } }),
          label: titles.NewTodo,
          icon: "check",
          group: support,
        },
        watched !== false && { ...watched, group: support },
        status === "active" && { name: "deactivate", label: state.deactivate, icon: "suspend", group: account },
        ends &&
          visit.may("customers.access") && {
            href: StaffRoute.Customer.href({ params, search: { form: "merge" } }),
            label: merge.open,
            icon: "link",
            group: account,
          },
        isOpen && {
          name: "close",
          label: state.close,
          icon: "lock",
          isBad: true,
          group: account,
          doubt: { question: state.closeQuestion(name), consequence: state.closeConsequence },
        },
        ends && {
          href: StaffRoute.Customer.href({ params, search: { form: "erase" } }),
          label: erase.open,
          icon: "delete",
          isBad: true,
          group: account,
        },
      ];

      return h.div.class("actions").children(
        isOpen &&
          visit.sees("NewOrder") &&
          LinkButton(h, { label: titles.NewOrder, href: StaffRoute.NewOrder.href({ params }), look: "main" }),
        CustomerMenu(h, {
          props: { subject: id, entries, shown: canAct ? 1 : 0 },
          onEmit: { Done: ({ name: done }) => Message.Did({ name: done }) },
        }),
      );
    },
  })
  .pipe(Component.provide([ListWatched.layer, WatchRecord.layer, Act.layer, MarkCustomer.layer, CloseCustomer.layer]));
