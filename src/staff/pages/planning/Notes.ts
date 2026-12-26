/** What staff have written down, for themselves and for each other. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterText } from "#components/Filter";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Several, work } from "#components/Several";
import { Pager, Tag } from "#components/Show";
import { nextOf } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { StaffNoteId } from "#domain/Ids";
import { Related, RelatedKind } from "#domain/Matter";
import { StaffNoteInput } from "#domain/Notes";

import { commands, queries } from "../../Client.ts";
import { HitLink, kindNames } from "../../Hits.ts";
import { recordQueries } from "../../RecordField.ts";
import { ListRoleNames } from "../../Roles.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListAssignees } from "./Assignees.ts";
import { NoteForm } from "./NoteForm.ts";
import { boxesText, readersText } from "./NoteTexts.ts";

const group = "planning";

class ListStaffNotes extends UiHttpApi.QueryService<ListStaffNotes>()("staff/ListStaffNotes", {
  ...queries,
  group,
  endpoint: "notes",
}) {}
class AddStaffNote extends UiHttpApi.CommandService<AddStaffNote>()("staff/AddStaffNote", {
  ...commands,
  group,
  endpoint: "addNote",
}) {}
export class RemoveStaffNotes extends UiHttpApi.CommandService<RemoveStaffNotes>()("staff/RemoveStaffNotes", {
  ...commands,
  group,
  endpoint: "removeNotes",
}) {}

const AddForm = Form.make("AddForm", {
  input: StaffNoteInput,
  command: AddStaffNote,
  args: (payload) => ({ payload }),
});
const RemoveNotes = work("RemoveNotes", StaffNoteId, {
  command: RemoveStaffNotes,
  args: (notes) => ({ payload: { notes } }),
});

const isRelated = Schema.is(Related);

const Message = UiSchema.TaggedEnum({ Added: {} });
const { Notes: address } = Router.navigable(StaffRoute);

export const Notes = Html.component({
  name: "Notes",
  props: Schema.Struct({ route: StaffRoute.subset(["Notes"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    notes: {
      query: ListStaffNotes,
      args: ({ props: { route } }) => ({ query: Struct.omit(route.search, ["about", "edit", "of"]) }),
    },
    colleagues: { query: ListAssignees, args: () => ({ query: {} }) },
    roles: { query: ListRoleNames, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: {
      Added: ($) =>
        $.run(
          address.push({ search: Struct.omit($.props.route.search, ["about", "edit", "of"]) }).pipe(Command.asNoop),
        ),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages } = words;
      const { planning, titles } = texts;
      const { notes: own } = planning;
      const { about, before, edit, of, ...filter } = h.props.route.search;
      const colleagues = Option.getOrElse(AsyncResult.value(h.queries.colleagues), () => []);
      const found = Option.getOrUndefined(AsyncResult.value(h.queries.notes));
      const related = { _tag: of, id: about };
      const kinds = kindNames(texts);
      const viewed = (label: string, readers: typeof filter.readers, count: number | undefined) => ({
        label,
        count: count === undefined ? undefined : format.number(count),
        isCurrent: filter.readers === readers,
        href: StaffRoute.Notes.href({
          search: { ...Struct.omit(filter, ["readers"]), ...(readers === undefined ? {} : { readers }) },
        }),
      });

      return Page(h, {
        props: { title: titles.Notes },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                Opening(h, {
                  props: {
                    label: titles.NewNote,
                    icon: "add",
                    href: StaffRoute.Notes.href({ search: { ...filter, edit: "new" } }),
                  },
                }),
              ],
            }),
            Views(h, titles.Notes, [
              viewed(messages.common.all, undefined, found && found.counts.others + found.counts.author),
              viewed(own.shared, "others", found?.counts.others),
              viewed(own.reader.Self, "author", found?.counts.author),
            ]),
            Filter(
              h,
              FilterText({ label: own.search, name: "search", value: filter.search }),
              FilterChoice({
                label: own.author,
                name: "author",
                value: filter.author,
                options: Array.map(colleagues, ({ id, name }) => ({ value: id, label: name })),
              }),
              FilterChoice({
                label: own.about,
                name: "kind",
                value: filter.kind,
                options: Array.map(RelatedKind.literals, (kind) => ({ value: kind, label: kinds[kind] })),
              }),
            ),
            Loaded(h, words, AsyncResult.all({ notes: h.queries.notes, roles: h.queries.roles }), ({ notes, roles }) =>
              h.div.class("stack").children(
                Several(
                  h,
                  words,
                  {
                    rows: notes.entries,
                    name: ({ title }) => title,
                    actions: (chosen) => [
                      RemoveNotes(h, {
                        props: {
                          subject: Array.map(chosen, Struct.get("id")),
                          label: messages.common.remove,
                          look: "text",
                          doubt: { question: own.removal(format.count(chosen.length)), consequence: own.consequence },
                        },
                      }),
                    ],
                  },
                  List(h, words, {
                    label: titles.Notes,
                    rows: notes.entries,
                    name: ({ title }) => title,
                    title: ({ title }) => title,
                    href: ({ id }) => StaffRoute.Note.href({ params: { id } }),
                    canChoose: ({ right }) => right === "all",
                    about: (row, { pinned }) => (pinned ? [Tag(row, null, own.isPinned)] : []),
                    empty: own.none,
                    first: { name: own.title },
                    columns: [
                      { name: own.author, cell: (_, { author }) => author.name },
                      { name: own.readers, cell: (_, { reader }) => readersText(h.reads, roles, reader) },
                      {
                        name: own.about,
                        cell: (row, note) => (note.about === null ? null : HitLink(row, words, note.about)),
                      },
                      { name: own.boxes, cell: (_, { boxes }) => boxesText(words, boxes) },
                      {
                        name: own.changed,
                        isNumber: true,
                        cell: (_, { changedAt }) => format.day(format.dayOf(changedAt)),
                      },
                    ],
                  }),
                ),
                Pager(h, words, before, nextOf(notes), (more) =>
                  StaffRoute.Notes.href({ search: { ...filter, ...more } }),
                ),
              ),
            ),
            Front(h, {
              props: { name: "edit", title: edit === undefined ? null : titles.NewNote },
              slots: {
                form:
                  edit === undefined
                    ? null
                    : Loaded(h, words, h.queries.roles, (roles) =>
                        AddForm(h, {
                          props: {
                            subject: null,
                            initial: {
                              title: "",
                              text: "",
                              reader: { _tag: "Self" },
                              readersChange: false,
                              pinned: false,
                              about: isRelated(related) ? related : null,
                            },
                          },
                          onEmit: { Sent: () => Message.Added() },
                          view: (form) =>
                            NoteForm(h, h.reads, form, { back: StaffRoute.Notes.href({ search: filter }), roles }),
                        }),
                      ),
              },
            }),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListStaffNotes.layer,
      ListAssignees.layer,
      ListRoleNames.layer,
      AddStaffNote.layer,
      RemoveStaffNotes.layer,
      recordQueries,
    ]),
  );
