/** The board on which the staff leave notes for each other. */
import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Moment } from "#components/Show";
import { Words } from "#components/Words";
import { BoardNoteId, type RoleId } from "#domain/Ids";
import { BoardNoteInput } from "#domain/Notes";
import { Hue } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { GroupTag } from "../../Links.ts";
import { ListRoleNames } from "../../Roles.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

const group = "planning";

class ListBoardNotes extends UiHttpApi.QueryService<ListBoardNotes>()("staff/ListBoardNotes", {
  ...queries,
  group,
  endpoint: "board",
}) {}
class AddBoardNote extends UiHttpApi.CommandService<AddBoardNote>()("staff/AddBoardNote", {
  ...commands,
  group,
  endpoint: "addNote",
}) {}
class EditBoardNote extends UiHttpApi.CommandService<EditBoardNote>()("staff/EditBoardNote", {
  ...commands,
  group,
  endpoint: "editNote",
}) {}
class RemoveBoardNote extends UiHttpApi.CommandService<RemoveBoardNote>()("staff/RemoveBoardNote", {
  ...commands,
  group,
  endpoint: "removeNote",
}) {}

const AddForm = Form.make("AddForm", {
  input: BoardNoteInput,
  command: AddBoardNote,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", BoardNoteId, {
  input: BoardNoteInput,
  command: EditBoardNote,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(BoardNoteInput);
const RemoveButton = Action.make("RemoveButton", BoardNoteId, {
  command: RemoveBoardNote,
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });
const { Board: address } = Router.navigable(StaffRoute);

export const Board = Html.component({
  name: "Board",
  props: Schema.Struct({ route: StaffRoute.subset(["Board"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    notes: { query: ListBoardNotes, args: () => ({ query: {} }) },
    roles: { query: ListRoleNames, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common } = words.messages;
      const { customers, planning } = texts;
      const { board: own } = planning;

      const inputs = (
        fields: Fields.Fields<typeof Message.Type, typeof BoardNoteInput.Encoded>,
        roles: ReadonlyArray<{ readonly id: RoleId; readonly name: string }>,
      ) => {
        const options = Array.map(roles, ({ id, name }) => ({ value: id, label: name }));
        return fields.form(
          fields.text(fields.cell("title"), { label: own.title }),
          fields.area(fields.cell("text"), { label: own.text, rows: 5 }),
          fields.optionalSelect(fields.cell("hue"), {
            label: own.hue,
            none: own.plain,
            options: Array.map(Hue.literals, (value) => ({ value, label: customers.groups.hues[value] })),
          }),
          fields.checks(fields.cell("readers"), { label: own.readers, hint: own.readersHint, options }),
          fields.checks(fields.cell("editors"), { label: own.editors, hint: own.editorsHint, options }),
          fields.finish(common.save, StaffRoute.Board.href()),
        );
      };

      return Page(h, {
        props: { title: texts.titles.Board },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), {
              label: texts.titles.NewNote,
              href: StaffRoute.Board.href({ search: { edit: "new" } }),
            }),
            Loaded(h, words, AsyncResult.all({ notes: h.queries.notes, roles: h.queries.roles }), ({ notes, roles }) =>
              h.div.class("stack").children(
                Editing(
                  h,
                  h.props.route.search.edit,
                  Array.filter(notes, ({ mayChange }) => mayChange),
                  {
                    adding: {
                      title: texts.titles.NewNote,
                      form: () =>
                        AddForm(h, {
                          props: {
                            subject: null,
                            initial: { title: "", text: "", hue: null, readers: [], editors: [] },
                          },
                          onEmit: { Sent: () => Message.Saved() },
                          view: (form) => inputs(Fields.of(h, words, form), roles),
                        }),
                    },
                    changing: {
                      title: own.edit,
                      form: (note) =>
                        EditForm(h, {
                          props: { subject: note.id, initial: filled(note) },
                          onEmit: { Sent: () => Message.Saved() },
                          view: (form) => inputs(Fields.of(h, words, form), roles),
                        }),
                    },
                  },
                ),
                Array.isReadonlyArrayEmpty(notes) && h.p.class("empty").children(own.none),
                ...Array.map(notes, ({ author, changedAt, hue, id, mayChange, text, title }) =>
                  h.article
                    .key(id)
                    .class("card stack")
                    .children(
                      h.div
                        .class("row")
                        .children(h.h2(title), hue !== null && GroupTag(h, { hue, name: customers.groups.hues[hue] })),
                      text !== "" && h.p.class("written").children(text),
                      h.p
                        .class("faint small")
                        .children(author !== null && own.by(author), " ", Moment(h, words, changedAt)),
                      mayChange &&
                        h.div.class("row").children(
                          LinkButton(h, {
                            label: common.edit,
                            look: "text",
                            href: StaffRoute.Board.href({ search: { edit: id } }),
                          }),
                          RemoveButton(h, {
                            key: id,
                            props: {
                              subject: id,
                              label: common.remove,
                              look: "text",
                              doubt: { question: own.question(title), consequence: own.consequence },
                            },
                          }),
                        ),
                    ),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListBoardNotes.layer,
      ListRoleNames.layer,
      AddBoardNote.layer,
      EditBoardNote.layer,
      RemoveBoardNote.layer,
    ]),
  );
