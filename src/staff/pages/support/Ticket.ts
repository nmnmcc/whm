/** A ticket with all that was said and noted, where staff spend their day. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Talk } from "./Talk.ts";

export class GetTicket extends UiHttpApi.QueryService<GetTicket>()("staff/GetTicket", {
  ...queries,
  group: "staffTickets",
  endpoint: "get",
  // What others write meanwhile appears beside what one is writing.
  refetchInterval: "20 seconds",
}) {}

export const Ticket = Html.component({
  name: "Ticket",
  props: Schema.Struct({ route: StaffRoute.subset(["Ticket"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: { ticket: { query: GetTicket, args: ({ props }) => ({ params: props.route.params }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      LoadedPage(h, h.reads.words, h.queries.ticket, (ticket) =>
        Talk(h, {
          // A ticket that becomes a part of another one stays the page on which somebody writes.
          key: h.props.route.params.id,
          props: { ticket, isStale: h.queries.ticket._tag === "Failure", search: h.props.route.search },
        }),
      ),
  })
  .pipe(Component.provide(GetTicket.layer));
