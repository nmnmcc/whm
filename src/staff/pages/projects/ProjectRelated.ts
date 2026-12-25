/** What a project is about and what it has led to: its service, its draft, its tickets, and what was billed of it. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LineItem } from "#components/Lines";
import { Opening } from "#components/Opening";
import { Part } from "#components/Record";
import { TicketBadge } from "#components/Status";
import { Words } from "#components/Words";
import { InvoiceId, ProjectId, TicketId } from "#domain/Ids";
import { ProjectView } from "#domain/Projects";
import { purchaseName } from "#localization/Purchases";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const of = { ...commands, group: "projects" } as const;

class UnlinkTicket extends UiHttpApi.CommandService<UnlinkTicket>()("staff/UnlinkTicket", {
  ...of,
  endpoint: "unlinkTicket",
}) {}
class UnlinkInvoice extends UiHttpApi.CommandService<UnlinkInvoice>()("staff/UnlinkInvoice", {
  ...of,
  endpoint: "unlinkInvoice",
}) {}

const UnlinkTicketButton = Action.make("UnlinkTicketButton", Schema.Struct({ id: ProjectId, ticketId: TicketId }), {
  command: UnlinkTicket,
  needs: "projects.edit",
  args: (params) => ({ params }),
});
const UnlinkInvoiceButton = Action.make("UnlinkInvoiceButton", Schema.Struct({ id: ProjectId, invoiceId: InvoiceId }), {
  command: UnlinkInvoice,
  needs: "projects.edit",
  args: (params) => ({ params }),
});

export const ProjectRelated = Html.component({
  name: "ProjectRelated",
  props: Schema.Struct({ project: ProjectView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { project: shown } = messages.common;
      const { project: own } = texts.projects;
      const { titles } = texts;
      const { billing, customer, draft, id, invoices, service, tickets } = h.props.project;
      const params = { id };
      const unlinking = { label: own.unlink, icon: "close", isBare: true } as const;
      const isEmpty =
        service === null &&
        draft === null &&
        Array.isReadonlyArrayEmpty([...(tickets ?? []), ...(invoices ?? [])]) &&
        (billing?.items ?? 0) === 0;
      return Part(
        h,
        {
          title: texts.support.ticket.related,
          more:
            customer !== null &&
            Opening(h, {
              props: {
                label: messages.common.add,
                look: "text",
                href: StaffRoute.Project.href({ params, search: { form: "link" } }),
                needs: "projects.edit",
              },
            }),
        },
        isEmpty
          ? h.p.class("faint").children(messages.common.nothing)
          : h.ul
              .class("lines")
              .attr("aria-label", texts.support.ticket.related)
              .children(
                service !== null &&
                  LineItem(h, {
                    key: service.id,
                    name: purchaseName(words, { _tag: "Service", ...service }),
                    about: shown.service,
                    href: visit.sees("Service") ? StaffRoute.Service.href({ params: { id: service.id } }) : undefined,
                  }),
                draft !== null &&
                  LineItem(h, {
                    key: "draft",
                    name: draft,
                    about: shown.draft,
                    href: draft,
                    link: h.a.attr("rel", "external"),
                  }),
                ...Array.map(tickets ?? [], ({ id: ticketId, number, status, subject }) =>
                  LineItem(h, {
                    key: ticketId,
                    name: subject,
                    about: number,
                    href: StaffRoute.Ticket.href({ params: { id: ticketId } }),
                    end: h.div
                      .class("row row-end")
                      .children(
                        TicketBadge(h, words, status),
                        UnlinkTicketButton(h, { props: { subject: { id, ticketId }, ...unlinking } }),
                      ),
                  }),
                ),
                billing !== null &&
                  billing.items > 0 &&
                  LineItem(h, {
                    key: "billables",
                    name: own.billables(format.count(billing.items)),
                    href: visit.sees("Billables")
                      ? StaffRoute.Billables.href({ search: { projectId: id } })
                      : undefined,
                    end: h.span
                      .class("number")
                      .children(format.money({ amount: billing.billed, currency: billing.currency })),
                  }),
                ...Array.map(invoices ?? [], (invoice) =>
                  LineItem(h, {
                    key: invoice.id,
                    name: invoice.number ?? messages.document.invoice,
                    about: titles.Invoice,
                    href: StaffRoute.Invoice.href({ params: { id: invoice.id } }),
                    end: h.div
                      .class("row row-end")
                      .children(
                        h.span.class("number").children(format.money(invoice.total)),
                        invoice.isLinked &&
                          UnlinkInvoiceButton(h, { props: { subject: { id, invoiceId: invoice.id }, ...unlinking } }),
                      ),
                  }),
                ),
              ),
      );
    },
  })
  .pipe(Component.provide([UnlinkTicket.layer, UnlinkInvoice.layer]));
