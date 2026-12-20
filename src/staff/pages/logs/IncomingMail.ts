/** A mail that came in, with its whole text and what became of it. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts, Moment } from "#components/Show";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { OutcomeBadge, senderIn, subjectIn } from "./IncomingParts.ts";

class GetIncoming extends UiHttpApi.QueryService<GetIncoming>()("staff/GetIncomingMail", {
  ...queries,
  group: "mailLog",
  endpoint: "getIncoming",
}) {}

export const IncomingMail = Html.component({
  name: "IncomingMail",
  props: Schema.Struct({ route: StaffRoute.subset(["IncomingMail"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { mail: { query: GetIncoming, args: ({ props }) => ({ params: props.route.params }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { incoming: own, mails: alike } = texts.logs;
      return LoadedPage(h, words, h.queries.mail, (mail) => {
        const { createdAt, filter, message, outcome, reason, recipient, ticket } = mail;
        return Page(h, {
          props: { title: subjectIn(texts, mail) },
          view: (page) =>
            h.section.class("stack").children(
              page.title(h.h1),
              Facts(h, [
                [own.from, senderIn(texts, mail)],
                [alike.to, recipient],
                [alike.date, Moment(h, words, createdAt)],
                [alike.state, OutcomeBadge(h, texts, outcome)],
                [own.reason, reason === null ? null : own.reasons[reason]],
                [own.filter, filter],
                [own.ticket, ticket?.number ?? null],
              ]),
              ticket !== null &&
                visit.sees("Ticket") &&
                h.p(h.a.attr("href", StaffRoute.Ticket.href({ params: { id: ticket.id } })).children(own.toTicket)),
              message !== "" && h.div.class("card written").children(message),
            ),
        });
      });
    },
  })
  .pipe(Component.provide(GetIncoming.layer));
