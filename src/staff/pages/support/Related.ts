/**
 * What a ticket has led to and what it is about: work that was proposed in it, what was billed, its projects, and the
 * invoices that the customer says are wrong. Everyone sees of it what they may see elsewhere.
 */
import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Lines } from "#components/Lines";
import { Loaded } from "#components/Loaded";
import { Menu, MenuLink } from "#components/Menu";
import { Part } from "#components/Record";
import { FeeBadge, ProjectBadge } from "#components/Status";
import { Words } from "#components/Words";
import type { BillableFilter } from "#domain/Billables";
import { CustomerId, TicketFeeId, TicketId } from "#domain/Ids";
import type { ProjectFilter } from "#domain/Projects";
import { StaffTicketView } from "#domain/Support";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListProjects } from "../projects/Queries.ts";

class ListBilled extends UiHttpApi.QueryService<ListBilled>()("staff/ListBilledInTicket", {
  ...queries,
  group: "staffBilling",
  endpoint: "billables",
}) {}
class WithdrawFee extends UiHttpApi.CommandService<WithdrawFee>()("staff/WithdrawFee", {
  ...commands,
  group: "staffTickets",
  endpoint: "withdrawFee",
}) {}

const WithdrawButton = Action.make("WithdrawFeeButton", Schema.Struct({ id: TicketId, feeId: TicketFeeId }), {
  command: WithdrawFee,
  args: (params) => ({ params }),
  needs: "billing.change",
});

const ofTicket = (ticketId: TicketId): BillableFilter & ProjectFilter => ({ ticketId });

/** Whoever may not see something is not told that there is any of it. */
const nothing = AsyncResult.success({ entries: [] });

export const Related = Html.component({
  name: "Related",
  props: Schema.Struct({
    ticketId: TicketId,
    /** The customer who asks. A guest has nobody to bill. */
    customerId: Schema.NullOr(CustomerId),
    ...StaffTicketView.mapFields(({ fees, invoices }) => ({ fees, invoices })).fields,
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    projects: {
      query: ListProjects,
      args: ({ props: { ticketId }, reads: { visit } }) =>
        visit.sees("Projects") ? { query: ofTicket(ticketId) } : undefined,
    },
    billed: {
      query: ListBilled,
      args: ({ props: { ticketId }, reads: { visit } }) =>
        visit.sees("Billables") ? { query: ofTicket(ticketId) } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { fee: ownFee, ticket: own } = texts.support;
      const { titles } = texts;
      const { format } = words;
      const { customerId, fees, invoices, ticketId } = h.props;
      const about = { params: { id: ticketId } };

      const ways = [
        customerId !== null &&
          visit.may("billing.change") && {
            icon: "file" as const,
            label: titles.NewBillable,
            href: StaffRoute.Ticket.href({ ...about, search: { form: "bill" } }),
          },
        customerId !== null &&
          visit.may("billing.change") && {
            icon: "handshake" as const,
            label: ownFee.propose,
            href: StaffRoute.Ticket.href({ ...about, search: { form: "propose" } }),
          },
        visit.sees("NewProject") && {
          icon: "board" as const,
          label: titles.NewProject,
          href: StaffRoute.NewProject.href({
            search: customerId === null ? { ticket: ticketId } : { ticket: ticketId, customer: customerId },
          }),
        },
      ];
      const offered = Array.filter(ways, (way) => way !== false);
      const menu = h.id("new");

      const found = AsyncResult.all({
        projects: visit.sees("Projects") ? h.queries.projects : nothing,
        billed: visit.sees("Billables") ? h.queries.billed : nothing,
      });
      return Part(
        h,
        {
          title: own.related,
          more:
            Array.isReadonlyArrayNonEmpty(offered) &&
            Menu(h, {
              props: { id: menu, label: words.messages.common.new, look: "text" },
              slots: { button: null, entries: h.div.children(...Array.map(offered, (way) => MenuLink(h, way))) },
            }),
        },
        Loaded(h, words, found, ({ billed, projects }) => {
          const lines = [
            // What was accepted is a billable item or a project by now.
            ...Array.map(
              Array.filter(fees, ({ standing }) => standing !== "accepted"),
              ({ description, id, standing, total }) => ({
                key: id,
                name: description,
                about: format.money(total),
                end: h.div.class("row", "row-end").children(
                  FeeBadge(h, words, standing),
                  standing === "offered" &&
                    WithdrawButton(h, {
                      props: {
                        subject: { id: ticketId, feeId: id },
                        label: ownFee.withdraw,
                        look: "text",
                        doubt: {
                          question: ownFee.withdrawQuestion(description),
                          consequence: ownFee.withdrawConsequence,
                        },
                      },
                    }),
                ),
              }),
            ),
            ...Array.map(billed.entries, ({ cost, description, id }) => ({
              key: id,
              name: description,
              about: titles.Billable,
              href: StaffRoute.Billable.href({ params: { id } }),
              end: h.div.class("number").children(format.money(cost)),
            })),
            ...Array.map(projects.entries, ({ id, status, title }) => ({
              key: id,
              name: title,
              about: titles.Project,
              href: StaffRoute.Project.href({ params: { id } }),
              end: h.div(ProjectBadge(h, words, status)),
            })),
            ...Array.map(invoices, ({ id, number }) => ({
              key: id,
              name: number ?? words.messages.document.invoice,
              about: titles.Invoice,
              href: visit.sees("Invoice") ? StaffRoute.Invoice.href({ params: { id } }) : undefined,
              end: null,
            })),
          ];
          return Array.isReadonlyArrayEmpty(lines)
            ? h.p.class("faint").children(words.messages.common.nothing)
            : Lines(h, own.related, lines);
        }),
      );
    },
  })
  .pipe(Component.provide([ListProjects.layer, ListBilled.layer, WithdrawFee.layer]));
