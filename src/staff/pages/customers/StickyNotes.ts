/** What sticks to a customer, on each of its pages and in its tickets. Without such notes there is nothing. */
import { Icon } from "@nmnmcc/material/Icon";
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Prose } from "#components/Prose";
import { Words } from "#components/Words";
import type { NoteView } from "#domain/CustomerNotes";
import { CustomerId } from "#domain/Ids";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

export class ListStickyNotes extends UiHttpApi.QueryService<ListStickyNotes>()("staff/ListStickyNotes", {
  ...queries,
  group: "customerNotes",
  endpoint: "sticky",
}) {}

/** All that staff have noted about a customer. */
export class ListNotes extends UiHttpApi.QueryService<ListNotes>()("staff/ListNotes", {
  ...queries,
  group: "customerNotes",
  endpoint: "list",
}) {}

export const StickyNotes = Html.component({
  name: "StickyNotes",
  props: Schema.Struct({ customerId: CustomerId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    notes: { query: ListStickyNotes, args: ({ props: { customerId } }) => ({ params: { id: customerId } }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const own = texts.customers.notes;
      const { customerId } = h.props;
      const notes: ReadonlyArray<NoteView> = Option.getOrElse(AsyncResult.value(h.queries.notes), Array.empty);
      return h.div.class("sticky-notes stack stack-s").children(
        ...Array.map(notes, ({ author, createdAt, id, text }) =>
          h.aside
            .key(id)
            .class("notice notice-warn stack stack-s")
            .attr("aria-label", own.stickyNote)
            .children(
              h.p
                .class("with-icon faint")
                .children(
                  Icon(h, "push_pin"),
                  visit.sees("CustomerNotes")
                    ? h.a
                        .attr("href", StaffRoute.CustomerNotes.href({ params: { id: customerId } }))
                        .children(own.byline(author?.name ?? null, words.format.instant(createdAt)))
                    : h.span(own.byline(author?.name ?? null, words.format.instant(createdAt))),
                ),
              Prose(h, text),
            ),
        ),
      );
    },
  })
  .pipe(Component.provide([ListStickyNotes.layer]));
