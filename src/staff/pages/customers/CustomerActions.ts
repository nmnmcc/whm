/** What can be done for a customer: an order at once, acting for them beside it, and everything else in one menu. */
import { Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import * as More from "#components/More";
import { Words } from "#components/Words";
import { CustomerView } from "#domain/Accounts";
import { CustomerId } from "#domain/Ids";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListWatched, watchEntryOf, watching, WatchRecord } from "../../Watch.ts";
import { mayCheckCallers } from "./PinCheck.ts";
import { MarkCustomer, ReturnButton } from "./Standing.ts";

const CustomerMenu = More.make("CustomerMenu", CustomerId, {
  ...watching((id: CustomerId) => ({ _tag: "Customer", id })),
  deactivate: More.doing({
    command: MarkCustomer,
    args: (id: CustomerId) => ({ params: { id }, payload: { status: "inactive" as const } }),
  }),
});

export const CustomerActions = Html.component({
  name: "CustomerActions",
  props: CustomerView.mapFields(({ id, status }) => ({ id, status })),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { watched: { query: ListWatched, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit } = h.reads;
      const { id, status } = h.props;
      const { billing, titles } = texts;
      const { call, credit, customer: own, erase, merge, state } = texts.customers;
      const { account, bill, sell, support } = own.groups;
      const params = { id };
      const search = { customer: id };
      const isOpen = status !== "closed";

      const page = (entry: Extract<More.Entry, { readonly href: string }>) =>
        isOpen && visit.opens(entry.href) && entry;
      const bills = isOpen && visit.may("billing.change");
      const ends = visit.may("customers.delete");
      const canAct = isOpen && visit.may("customers.act");

      const watched = watchEntryOf(texts, h.queries.watched, id);
      const entries: ReadonlyArray<More.Entry | false> = [
        canAct && {
          href: StaffRoute.Customer.href({ params, search: { form: "look" } }),
          label: own.act,
          icon: "switch",
        },
        page({
          href: StaffRoute.NewService.href({ params }),
          label: titles.NewService,
          icon: "server",
          group: sell,
        }),
        page({
          href: StaffRoute.NewDomain.href({ params }),
          label: titles.NewDomain,
          icon: "domain",
          group: sell,
        }),
        page({
          href: StaffRoute.NewQuote.href({ search }),
          label: titles.NewQuote,
          icon: "file",
          group: sell,
        }),
        page({
          href: StaffRoute.NewInvoice.href({ params }),
          label: titles.NewInvoice,
          icon: "invoice",
          group: bill,
        }),
        page({
          href: StaffRoute.NewBillable.href({ params }),
          label: titles.NewBillable,
          icon: "add",
          group: bill,
        }),
        page({
          href: StaffRoute.NewTransaction.href({ params }),
          label: titles.NewTransaction,
          icon: "payment",
          group: bill,
        }),
        page({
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
          href: StaffRoute.CustomerCredit.href({ params, search: { form: "credit" } }),
          label: credit.change,
          icon: "payment",
          group: bill,
        },
        page({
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
        page({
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
        {
          href: StaffRoute.Notes.href({ search: { edit: "new", of: "Customer", about: id } }),
          label: titles.NewNote,
          icon: "note",
          group: support,
        },
        watched !== false && { ...watched, group: support },
        status === "active" && { name: "deactivate", label: state.deactivate, icon: "suspend", group: account },
        ends &&
          visit.may("customers.access") && {
            href: StaffRoute.MergeCustomers.href({ params }),
            label: merge.open,
            icon: "link",
            group: account,
          },
        page({
          href: StaffRoute.EndCustomer.href({ params }),
          label: state.close,
          icon: "lock",
          isBad: true,
          group: account,
        }),
        ends &&
          !isOpen && {
            href: StaffRoute.Customer.href({ params, search: { form: "erasing" } }),
            label: erase.day,
            icon: "calendar",
            group: account,
          },
        // Nothing of whoever is still a customer is erased.
        ends &&
          !isOpen && {
            href: StaffRoute.Customer.href({ params, search: { form: "erase" } }),
            label: erase.open,
            icon: "delete",
            isBad: true,
            group: account,
          },
      ];

      return h.div
        .class("actions")
        .children(
          isOpen &&
            visit.sees("NewOrder") &&
            LinkButton(h, { label: titles.NewOrder, href: StaffRoute.NewOrder.href({ params }), look: "main" }),
          !isOpen && ReturnButton(h, { props: { subject: id, label: state.open, look: "main" } }),
          !isOpen &&
            visit.sees("CustomerData") &&
            LinkButton(h, { label: titles.CustomerData, href: StaffRoute.CustomerData.href({ params }) }),
          CustomerMenu(h, { props: { subject: id, entries, shown: canAct ? 1 : 0 } }),
        );
    },
  })
  .pipe(Component.provide([ListWatched.layer, WatchRecord.layer, MarkCustomer.layer]));
