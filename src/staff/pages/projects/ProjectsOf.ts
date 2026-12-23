/**
 * The projects of a customer, a ticket or an invoice, as a part of their page.
 * It is not there for whoever does not see projects, and an invoice without
 * any does without it.
 */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Brief } from "#components/Brief";
import { ProjectBadge } from "#components/Status";
import { Words } from "#components/Words";
import { CustomerId, InvoiceId, TicketId } from "#domain/Ids";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListProjects } from "./Queries.ts";

const Of = Schema.TaggedUnion({
  Customer: { customerId: CustomerId },
  /** A ticket of a customer, or of a guest. */
  Ticket: { ticketId: TicketId, customerId: Schema.NullOr(CustomerId) },
  Invoice: { invoiceId: InvoiceId },
});
type Of = typeof Of.Type;

const filterOf = (of: Of) =>
  Of.match(of, {
    Customer: ({ customerId }) => ({ customerId }),
    Ticket: ({ ticketId }) => ({ ticketId }),
    Invoice: ({ invoiceId }) => ({ invoiceId }),
  });

export const ProjectsOf = Html.component({
  name: "ProjectsOf",
  props: Schema.Struct({ of: Of }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    projects: {
      query: ListProjects,
      args: ({ props: { of }, reads: { visit } }) => (visit.sees("Projects") ? { query: filterOf(of) } : undefined),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { of: own } = texts.projects;
      const { of } = h.props;
      const found = h.queries.projects;
      const isEmpty = Option.exists(AsyncResult.value(found), ({ entries }) => Array.isReadonlyArrayEmpty(entries));
      const brief = Brief(h, words, found, {
        title: texts.titles.Projects,
        all: { label: own.all, href: StaffRoute.Projects.href({ search: filterOf(of) }) },
        empty: { text: own.empty, add: null },
        what: ({ id, title }) => h.a.attr("href", StaffRoute.Project.href({ params: { id } })).children(title),
        state: ({ status }) => ProjectBadge(h, words, status),
      });
      if (!visit.sees("Projects")) return h.div();
      return Of.match(of, {
        Customer: () => brief,
        Ticket: ({ customerId, ticketId }) =>
          h.section.class("card stack").children(
            brief,
            visit.sees("NewProject") &&
              h.a
                .attr(
                  "href",
                  StaffRoute.NewProject.href({
                    search: customerId === null ? { ticket: ticketId } : { ticket: ticketId, customer: customerId },
                  }),
                )
                .children(own.fromTicket),
          ),
        Invoice: () => (isEmpty ? h.div() : brief),
      });
    },
  })
  .pipe(Component.provide(ListProjects.layer));
