/** A note: what it says, with boxes that are ticked where it is read, who reads it, and what it said before. */
import { Array, Match, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton, LinkIconButton } from "#components/Button";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded, LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Checklist, Prose } from "#components/Prose";
import { Detail, Figures, Part } from "#components/Record";
import { Moment } from "#components/Show";
import { Table } from "#components/Table";
import * as Toggle from "#components/Toggle";
import { Unfold } from "#components/Unfold";
import { Words } from "#components/Words";
import { StaffNoteId } from "#domain/Ids";
import {
  PinnedNote,
  StaffNoteInput,
  StaffNoteText,
  type StaffNoteVersion,
  type StaffNoteView,
  TickedBox,
} from "#domain/Notes";
import type { RoleName } from "#domain/Reader";
import { changesIn } from "#domain/Revision";

import { commands, queries } from "../../Client.ts";
import { HitLink, relatedOf } from "../../Hits.ts";
import { recordQueries } from "../../RecordField.ts";
import { ListRoleNames } from "../../Roles.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { NoteForm, NoteTextForm } from "./NoteForm.ts";
import { RemoveStaffNotes } from "./Notes.ts";
import { readersText } from "./NoteTexts.ts";

const group = "planning";

class GetStaffNote extends UiHttpApi.QueryService<GetStaffNote>()("staff/GetStaffNote", {
  ...queries,
  group,
  endpoint: "note",
}) {}
class GetNoteVersion extends UiHttpApi.QueryService<GetNoteVersion>()("staff/GetNoteVersion", {
  ...queries,
  group,
  endpoint: "noteVersion",
}) {}
class EditStaffNote extends UiHttpApi.CommandService<EditStaffNote>()("staff/EditStaffNote", {
  ...commands,
  group,
  endpoint: "editNote",
}) {}
class WriteStaffNote extends UiHttpApi.CommandService<WriteStaffNote>()("staff/WriteStaffNote", {
  ...commands,
  group,
  endpoint: "writeNote",
}) {}
class PinNote extends UiHttpApi.CommandService<PinNote>()("staff/PinNote", {
  ...commands,
  group,
  endpoint: "pinNote",
}) {}
class TickBox extends UiHttpApi.CommandService<TickBox>()("staff/TickBox", {
  ...commands,
  group,
  endpoint: "tickBox",
}) {}

const PinButton = Action.make("PinButton", Schema.Struct({ id: StaffNoteId, ...PinnedNote.fields }), {
  command: PinNote,
  args: ({ id, pinned }) => ({ params: { id }, payload: { pinned } }),
});
const BoxTick = Toggle.make(
  "BoxTick",
  Schema.Struct({ id: StaffNoteId, box: TickedBox.fields.box, title: TickedBox.fields.title }),
  ({ id, ...box }, isTicked) => TickBox.make({ params: { id }, payload: { ...box, isTicked } }),
);
const EditForm = Form.about("EditForm", StaffNoteId, {
  input: StaffNoteInput,
  command: EditStaffNote,
  args: (payload, id) => ({ params: { id }, payload }),
});
const TextForm = Form.about("TextForm", StaffNoteId, {
  input: StaffNoteText,
  command: WriteStaffNote,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(StaffNoteInput);
const Entries = More.make("NoteEntries", StaffNoteId, {
  remove: More.doing({
    command: RemoveStaffNotes,
    args: (id: StaffNoteId) => ({ payload: { notes: [id] } }),
    backTo: () => StaffRoute.Notes.href(),
  }),
});

/** What is written in a note, or was once. */
const textIn = ({ text, title }: Pick<StaffNoteView, "text" | "title">) => ({ text, title });

/** So many versions are in sight. Whoever looks for an older one unfolds them. */
const inSight = 8;

const Message = UiSchema.TaggedEnum({ Saved: {} });
const { Note: address } = Router.navigable(StaffRoute);

export const Note = Html.component({
  name: "Note",
  props: Schema.Struct({ route: StaffRoute.subset(["Note"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    note: { query: GetStaffNote, args: ({ props: { route } }) => ({ params: route.params }) },
    roles: { query: ListRoleNames, args: () => ({}) },
    said: {
      query: GetNoteVersion,
      args: ({ props: { route } }) => {
        const version = route.search.version ?? route.search.from;
        return version === undefined ? undefined : { params: { ...route.params, version } };
      },
    },
  },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages } = words;
      const { common } = messages;
      const { notes: own } = texts.planning;
      const { params, search } = h.props.route;
      const { note, roles, said } = h.queries;
      const at = (next: typeof search) => StaffRoute.Note.href({ params, search: next });

      const figures = (
        { about, author, changedAt, reader, readersChange }: StaffNoteView,
        all: ReadonlyArray<RoleName>,
      ) => {
        const readers = readersText(h.reads, all, reader);
        return Figures(h, [
          [own.author, author.name],
          [own.changed, Moment(h, words, changedAt)],
          [own.readers, readers],
          [own.editors, readersChange ? readers : author.name],
          [own.about, about === null ? null : HitLink(h, words, about)],
        ]);
      };

      const textOf = ({ about, id, right, text }: StaffNoteView) => {
        const related = about === null ? null : relatedOf(about);
        return h.section.class("part").children(
          Checklist(h, text, (within, { isTicked, title }, box) => [
            BoxTick(within, {
              key: `${box} ${title}`,
              props: {
                subject: { id, box, title },
                id: `${id} ${box}`,
                isOn: isTicked,
                isOff: right === "read",
                label: title,
                isBox: true,
                isBare: true,
                told: { on: texts.overview.queue.finished, off: common.saved },
              },
            }),
            !isTicked &&
              LinkIconButton(within, {
                icon: "arrow",
                label: own.toTodo(title),
                isBare: true,
                href: StaffRoute.Todos.href({
                  search: { edit: "new", title, ...(related === null ? {} : { of: related._tag, about: related.id }) },
                }),
              }),
          ]),
        );
      };

      const versionsOf = ({ versions }: StaffNoteView) => {
        const [shown, older] = Array.splitAt(versions, inSight);
        const first = Option.getOrUndefined(Array.last(versions));
        const table = (rows: StaffNoteView["versions"]) =>
          Table(h, words, {
            rows,
            key: ({ id }) => id,
            empty: { add: null },
            columns: [
              { name: own.saved, cell: ({ changedAt }) => Moment(h, words, changedAt) },
              { name: own.editor, cell: ({ editor }) => editor.name },
              {
                name: "",
                isNumber: true,
                cell: ({ changedAt, id }) => {
                  const label = id === first?.id ? own.open : own.compare;
                  return h.a
                    .attrs({
                      href: at({ version: id }),
                      "aria-label": common.about(label, own.versionOf(format.instant(changedAt))),
                    })
                    .children(label);
                },
              },
            ],
          });
        return Part(
          h,
          { title: own.versions },
          table(shown),
          Array.isReadonlyArrayNonEmpty(older) && Unfold(h, own.older, table(older)),
        );
      };

      /** What a version changed in the one before it. The first one is shown as it was. */
      const changesOf = ({ before, text, title }: StaffNoteVersion) =>
        before === null
          ? h.div.class("stack").children(h.h3(title), Prose(h, text))
          : h.div.class("revision").children(
              ...Array.map(changesIn(`${before.title}\n${before.text}`, `${title}\n${text}`), ({ _tag, line }, index) =>
                Match.value(_tag)
                  .pipe(
                    Match.when("Added", () => h.ins),
                    Match.when("Removed", () => h.del),
                    Match.when("Kept", () => h.span),
                    Match.exhaustive,
                  )
                  .key(`${index}`)
                  .children(line),
              ),
            );

      return LoadedPage(h, words, AsyncResult.all({ note, roles }), ({ note: found, roles: all }) => {
        const { about, id, pinned, right, title, versions } = found;
        const isEdited = search.form !== undefined && right !== "read";
        const version = Option.getOrUndefined(Array.findFirst(versions, (one) => one.id === search.version));
        const isLatest = version?.id === versions[0]?.id;
        return Page(h, {
          props: { title },
          view: (page) =>
            h.div.class("as-is").children(
              Detail(
                h,
                {
                  title: page.title(h.h1),
                  about: pinned ? own.isPinned : null,
                  actions: [
                    right !== "read" &&
                      Opening(h, {
                        key: "edit",
                        props: { label: common.edit, href: at({ form: "edit" }), look: "main" },
                      }),
                    ...(right === "all"
                      ? [
                          PinButton(h, {
                            key: `${pinned}`,
                            props: {
                              subject: { id, pinned: !pinned },
                              label: pinned ? own.unpin : own.pin,
                              look: "side",
                            },
                          }),
                          Entries(h, {
                            props: {
                              subject: id,
                              entries: [
                                {
                                  name: "remove",
                                  label: common.remove,
                                  icon: "delete",
                                  isBad: true,
                                  doubt: { question: own.question(title), consequence: own.consequence },
                                },
                              ],
                            },
                          }),
                        ]
                      : []),
                  ],
                  figures: figures(found, all),
                  aside: [versionsOf(found)],
                },
                textOf(found),
              ),
              Front(h, {
                props: {
                  name: "version",
                  title: version === undefined ? null : own.versionOf(format.instant(version.changedAt)),
                },
                slots: {
                  form:
                    version === undefined
                      ? null
                      : Loaded(h, words, said, (one) =>
                          h.div
                            .class("stack")
                            .children(
                              changesOf(one),
                              right !== "read" &&
                                !isLatest &&
                                LinkButton(h, { label: own.restore, href: at({ form: "edit", from: one.id }) }),
                            ),
                        ),
                },
              }),
              Front(h, {
                props: { name: "form", title: isEdited ? own.edit : null },
                slots: {
                  form: isEdited
                    ? Loaded(
                        h,
                        words,
                        search.from === undefined ? AsyncResult.success(textIn(found)) : AsyncResult.map(said, textIn),
                        (written) =>
                          right === "all"
                            ? EditForm(h, {
                                key: "all",
                                props: {
                                  subject: id,
                                  initial: filled({
                                    ...found,
                                    ...written,
                                    about: about === null ? null : relatedOf(about),
                                  }),
                                },
                                onEmit: { Sent: () => Message.Saved() },
                                view: (form) => NoteForm(h, h.reads, form, { back: at({}), roles: all }),
                              })
                            : TextForm(h, {
                                key: "text",
                                props: { subject: id, initial: written },
                                onEmit: { Sent: () => Message.Saved() },
                                view: (form) => NoteTextForm(h, h.reads, form, { back: at({}) }),
                              }),
                      )
                    : null,
                },
              }),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetStaffNote.layer,
      GetNoteVersion.layer,
      ListRoleNames.layer,
      EditStaffNote.layer,
      WriteStaffNote.layer,
      PinNote.layer,
      TickBox.layer,
      RemoveStaffNotes.layer,
      recordQueries,
    ]),
  );
