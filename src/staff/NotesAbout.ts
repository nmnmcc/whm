/** What staff have noted about a record, beside it on its page. Without such notes there is nothing. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Part } from "#components/Record";
import { Day } from "#components/Show";
import { Words } from "#components/Words";
import { Related } from "#domain/Matter";
import type { StaffNoteEntry } from "#domain/Notes";

import { queries } from "./Client.ts";
import { StaffRoute } from "./routes.ts";
import { Texts } from "./Texts.ts";

class ListNotesAbout extends UiHttpApi.QueryService<ListNotesAbout>()("staff/ListNotesAbout", {
  ...queries,
  group: "planning",
  endpoint: "notes",
}) {}

export const NotesAbout = Html.component({
  name: "NotesAbout",
  props: Schema.Struct({ about: Related }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    notes: { query: ListNotesAbout, args: ({ props: { about } }) => ({ query: { about: about.id } }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { about } = h.props;
      const notes = Option.match(AsyncResult.value(h.queries.notes), {
        onNone: (): ReadonlyArray<StaffNoteEntry> => [],
        onSome: Struct.get("entries"),
      });
      const adding = StaffRoute.Notes.href({ search: { edit: "new", of: about._tag, about: about.id } });
      return h.div.children(
        Array.isReadonlyArrayNonEmpty(notes) &&
          Part(
            h,
            { title: texts.titles.Notes, more: h.a.attr("href", adding).children(words.messages.common.add) },
            h.ul
              .class("stack stack-s")
              .children(
                ...Array.map(notes, ({ author, changedAt, id, title }) =>
                  h.li
                    .key(id)
                    .children(
                      h.a.attr("href", StaffRoute.Note.href({ params: { id } })).children(title),
                      h.div
                        .class("faint small")
                        .children(author.name, " · ", Day(h, words, words.format.dayOf(changedAt))),
                    ),
                ),
              ),
          ),
      );
    },
  })
  .pipe(Component.provide(ListNotesAbout.layer));
