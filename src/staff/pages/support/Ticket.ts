/** A ticket with all that was said and noted, where staff spend their day. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Conversation, type Voice } from "#components/Conversation";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge, Facts, Moment } from "#components/Show";
import { TicketBadge } from "#components/Status";
import { Words } from "#components/Words";
import { endonyms } from "#domain/Language";
import { addressIn } from "#domain/Site";
import type { StaffReplyView, StaffTicketView } from "#domain/Support";

import { addresses, queries } from "../../Client.ts";
import { CustomerLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Composer } from "./Composer.ts";
import { ListDepartments } from "./Desk.ts";
import { Filing } from "./Filing.ts";
import { BlockButton, HeldMail } from "./HeldMail.ts";
import { Others } from "./Others.ts";

class GetTicket extends UiHttpApi.QueryService<GetTicket>()("staff/GetTicket", {
  ...queries,
  group: "staffTickets",
  endpoint: "get",
  // What others write meanwhile appears beside what one is writing.
  refetchInterval: "20 seconds",
}) {}

const filingOf = ({ assignee, copies, departmentId, flagged, priority, status }: StaffTicketView) => ({
  departmentId,
  status,
  priority,
  assigneeId: assignee?.id ?? null,
  flagged,
  copies,
});

export const Ticket = Html.component({
  name: "Ticket",
  props: Schema.Struct({ route: StaffRoute.subset(["Ticket"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    ticket: { query: GetTicket, args: ({ props }) => ({ params: props.route.params }) },
    departments: { query: ListDepartments, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { ticket: own, tickets } = texts.support;
      const roles = { staff: own.staff, customer: own.customer, guest: own.guest };

      const voiceOf = ({ author, held, internal, name }: StaffReplyView): Voice => ({
        side: internal || held ? "note" : author === "staff" ? "own" : "other",
        name: name ?? roles[author],
        role: internal ? own.note : held ? own.held.role : name === null ? null : roles[author],
      });

      return LoadedPage(h, words, h.queries.ticket, (ticket) => {
        const { id, language, requester } = ticket;
        const asking = requester._tag === "Customer" ? (requester.contact ?? requester) : requester;
        return Page(h, {
          props: { title: ticket.subject },
          view: (page) =>
            h.section.class("stack").children(
              h.div
                .class("row-apart")
                .children(
                  page.title(h.h1),
                  h.div
                    .class("row")
                    .children(
                      ticket.priority === "high" && Badge(h, "bad", tickets.high),
                      ticket.flagged && Badge(h, "warn", tickets.flagged),
                      TicketBadge(h, words, ticket.status),
                    ),
                ),
              h.div.class("beside").children(
                h.div.class("stack").children(
                  Conversation(h, words, ticket.replies, {
                    voice: voiceOf,
                    href: (file) => addressIn(visit.site, addresses.staffTickets.download({ params: { id: file } })),
                    below: ({ held, id: reply, mail, rating, sender }) =>
                      (held || mail !== null || rating !== null) &&
                      h.div
                        .class("stack")
                        .children(
                          rating !== null &&
                            h.p
                              .class("small")
                              .children(words.messages.common.conversation.stars(words.format.number(rating))),
                          mail !== null &&
                            visit.sees("IncomingMail") &&
                            h.p
                              .class("small")
                              .children(
                                h.a
                                  .attr("href", StaffRoute.IncomingMail.href({ params: { id: mail } }))
                                  .children(own.whole),
                              ),
                          held && HeldMail(h, { props: { mail: { id, reply }, sender } }),
                        ),
                  }),
                  h.queries.ticket._tag === "Failure" &&
                    h.p
                      .class("notice notice-warn")
                      .attr("role", "status")
                      .children(words.messages.common.conversation.stale),
                  visit.may("support.change") &&
                    Composer(h, { props: { ticketId: id, requester: asking.name, language } }),
                ),
                h.aside.class("stack").children(
                  h.section.class("card").children(
                    Facts(h, [
                      [
                        requester._tag === "Customer" ? own.customer : own.guest,
                        requester._tag === "Customer" ? CustomerLink(h, visit, requester) : requester.name,
                      ],
                      [own.contact, requester._tag === "Customer" ? (requester.contact?.name ?? null) : null],
                      [
                        texts.support.newTicket.email,
                        h.a.attr("href", `mailto:${asking.email}`).children(asking.email),
                      ],
                      [own.service, ticket.service === null ? null : ServiceLink(h, words, visit, ticket.service)],
                      [own.language, endonyms[language]],
                      [own.number, ticket.number],
                      [own.opened, Moment(h, words, ticket.createdAt)],
                    ]),
                  ),
                  Loaded(h, words, h.queries.departments, (departments) =>
                    Filing(h, {
                      props: { ticketId: id, filing: filingOf(ticket), assignee: ticket.assignee, departments },
                    }),
                  ),
                  requester._tag === "Guest" && BlockButton(h, { props: { sender: requester.email } }),
                  requester._tag === "Customer" && Others(h, { props: { customerId: requester.id, ticketId: id } }),
                ),
              ),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetTicket.layer, ListDepartments.layer]));
