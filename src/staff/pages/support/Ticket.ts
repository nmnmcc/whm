/** A ticket with all that was said and noted, where staff spend their day. */
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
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

/** What was begun there is asked for anew each time, as it may have been gone on with elsewhere. */
class GetDrafts extends UiHttpApi.QueryService<GetDrafts>()("staff/GetDrafts", {
  ...queries,
  group: "staffTickets",
  endpoint: "drafts",
  refetchInterval: "20 seconds",
  staleTime: 0,
  idleTimeToLive: 0,
}) {}

export const Ticket = Html.component({
  name: "Ticket",
  props: Schema.Struct({ route: StaffRoute.subset(["Ticket"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: {
    ticket: { query: GetTicket, args: ({ props }) => ({ params: props.route.params }) },
    drafts: { query: GetDrafts, args: ({ props }) => ({ params: props.route.params }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { drafts: begun, ticket: asked } = h.queries;
      return LoadedPage(h, h.reads.words, AsyncResult.all({ drafts: begun, ticket: asked }), ({ drafts, ticket }) =>
        Talk(h, {
          // A ticket that becomes a part of another one stays the page on which somebody writes.
          key: h.props.route.params.id,
          props: { ticket, drafts, isStale: asked._tag === "Failure", search: h.props.route.search },
        }),
      );
    },
  })
  .pipe(Component.provide([GetTicket.layer, GetDrafts.layer]));
