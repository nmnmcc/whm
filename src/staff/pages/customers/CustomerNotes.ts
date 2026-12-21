/**
 * What staff note about a customer for each other. A sticky note is in sight
 * on every page of the customer and in its tickets; whoever a note names with
 * an @ gets a mail.
 */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, pipe, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Prose } from "#components/Prose";
import { Badge, Empty, Moment } from "#components/Show";
import { Words } from "#components/Words";
import { NoteInput } from "#domain/CustomerNotes";
import { CustomerId, CustomerNoteId } from "#domain/Ids";
import type { Colleague } from "#domain/Support";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { CustomerPage, GetCustomer } from "./Frame.ts";

class ListNotes extends UiHttpApi.QueryService<ListNotes>()("staff/ListNotes", {
  ...queries,
  group: "customerNotes",
  endpoint: "list",
}) {}
class ListNoteColleagues extends UiHttpApi.QueryService<ListNoteColleagues>()("staff/ListNoteColleagues", {
  ...queries,
  group: "customerNotes",
  endpoint: "colleagues",
}) {}
class AddNote extends UiHttpApi.CommandService<AddNote>()("staff/AddNote", {
  ...commands,
  group: "customerNotes",
  endpoint: "add",
}) {}
class EditNote extends UiHttpApi.CommandService<EditNote>()("staff/EditNote", {
  ...commands,
  group: "customerNotes",
  endpoint: "edit",
}) {}
class RemoveNote extends UiHttpApi.CommandService<RemoveNote>()("staff/RemoveNote", {
  ...commands,
  group: "customerNotes",
  endpoint: "remove",
}) {}

const Place = Schema.Struct({ id: CustomerId, noteId: CustomerNoteId });

const AddForm = Form.about("AddNoteForm", CustomerId, {
  input: NoteInput,
  command: AddNote,
  args: (payload, id) => ({ params: { id }, payload }),
});
const EditForm = Form.about("EditNoteForm", Place, {
  input: NoteInput,
  command: EditNote,
  args: (payload, params) => ({ params, payload }),
});
const filled = Form.filled(NoteInput);

const RemoveButton = Action.make("RemoveNoteButton", Place, {
  command: RemoveNote,
  args: (params) => ({ params }),
});

/** Colleagues to name, but not oneself. */
const mentionsOf = (texts: StaffTexts, colleagues: ReadonlyArray<Colleague>, self: string | undefined) => ({
  title: texts.customers.notes.mention,
  texts: pipe(
    colleagues,
    Array.filter(({ id }) => id !== self),
    Array.map(({ id, name }) => ({ id, name, text: `@${name} ` })),
  ),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { CustomerNotes: address } = Router.navigable(StaffRoute);

export const CustomerNotes = Html.component({
  name: "CustomerNotes",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerNotes"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) },
    notes: { query: ListNotes, args: ({ props }) => ({ params: props.route.params }) },
    colleagues: { query: ListNoteColleagues, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common } = words.messages;
      const own = texts.customers.notes;
      const { params, search } = h.props.route;
      const adding = { label: own.add, href: StaffRoute.CustomerNotes.href({ params, search: { edit: "new" } }) };

      const inputs = (fields: Fields.Fields<typeof Message.Type, typeof NoteInput.Encoded>) =>
        fields.form(
          Loaded(h, words, h.queries.colleagues, (colleagues) =>
            fields.writing(fields.cell("text"), {
              label: own.text,
              hint: own.textHint,
              rows: 5,
              isOwn: true,
              ready: [mentionsOf(texts, colleagues, visit.session?.id)],
            }),
          ),
          fields.checkbox(fields.cell("sticky"), { label: own.stick, hint: own.stickHint }),
          fields.finish(common.save, StaffRoute.CustomerNotes.href({ params })),
        );

      return CustomerPage(h, h.reads, h.queries.customer, "CustomerNotes", (customer) =>
        Loaded(h, words, h.queries.notes, (notes) =>
          h.div.class("stack").children(
            h.div
              .class("row-apart")
              .children(h.p(own.intro), Opening(h, { props: { ...adding, look: "primary", icon: "add" } })),
            Editing(h, search.edit, notes, {
              adding: {
                title: own.add,
                form: () =>
                  AddForm(h, {
                    props: { subject: customer.id, success: own.added, initial: { text: "", sticky: false } },
                    onEmit: { Sent: () => Message.Saved() },
                    view: (form) => inputs(Fields.of(h, words, form)),
                  }),
              },
              changing: {
                title: own.edit,
                form: (note) =>
                  EditForm(h, {
                    props: { subject: { id: customer.id, noteId: note.id }, initial: filled(note) },
                    onEmit: { Sent: () => Message.Saved() },
                    view: (form) => inputs(Fields.of(h, words, form)),
                  }),
              },
            }),
            Array.isReadonlyArrayEmpty(notes)
              ? Empty(h, { icon: "sticky_note_2", text: own.empty })
              : h.ol.class("conversation").children(
                  ...Array.map(notes, ({ author, createdAt, editedAt, id, sticky, text }) =>
                    h.li
                      .key(id)
                      .class("message")
                      .children(
                        h.div
                          .class("row-apart")
                          .children(
                            h.div
                              .class("row")
                              .children(h.strong(author?.name ?? own.before), sticky && Badge(h, "warn", own.sticky)),
                            h.span
                              .class("faint small")
                              .children(
                                Moment(h, words, createdAt),
                                editedAt !== null && h.span(` · ${own.edited(words.format.instant(editedAt))}`),
                              ),
                          ),
                        Prose(h, text),
                        h.div.class("row").children(
                          visit.may("customers.change") &&
                            LinkButton(h, {
                              label: common.edit,
                              ...Action.looks.plain,
                              href: StaffRoute.CustomerNotes.href({ params, search: { edit: id } }),
                            }),
                          RemoveButton(h, {
                            key: id,
                            props: {
                              subject: { id: customer.id, noteId: id },
                              label: common.remove,
                              look: "plain",
                              doubt: { question: own.question, consequence: own.consequence },
                            },
                          }),
                        ),
                      ),
                  ),
                ),
          ),
        ),
      );
    },
  })
  .pipe(
    Component.provide([
      GetCustomer.layer,
      ListNotes.layer,
      ListNoteColleagues.layer,
      AddNote.layer,
      EditNote.layer,
      RemoveNote.layer,
    ]),
  );
