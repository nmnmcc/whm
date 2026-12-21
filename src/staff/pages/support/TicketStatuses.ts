/** The statuses that tickets can have. wsctl gives some of them by itself, and the operator can add more. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { TicketBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { OwnTicketStatusId } from "#domain/Ids";
import { isUsual, meaningsOf, TicketStatusEdit, TicketStatusId, TicketStatusInput } from "#domain/TicketStatus";
import { Hue, TicketMeaning } from "#domain/Vocabulary";
import { statusName } from "#localization/Statuses";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListStatuses, statusesIn } from "./Desk.ts";
import { Succession } from "./Succession.ts";

class AddStatus extends UiHttpApi.CommandService<AddStatus>()("staff/AddStatus", {
  ...commands,
  group: "desk",
  endpoint: "addStatus",
}) {}
class EditStatus extends UiHttpApi.CommandService<EditStatus>()("staff/EditStatus", {
  ...commands,
  group: "desk",
  endpoint: "editStatus",
}) {}
class RemoveStatus extends UiHttpApi.CommandService<RemoveStatus>()("staff/RemoveStatus", {
  ...commands,
  group: "desk",
  endpoint: "removeStatus",
}) {}

const AddForm = Form.make("AddForm", {
  input: TicketStatusInput,
  command: AddStatus,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", TicketStatusId, {
  input: TicketStatusEdit,
  command: EditStatus,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(TicketStatusEdit);

const RemoveForm = Form.about("RemoveForm", OwnTicketStatusId, {
  input: Schema.Struct({ successor: Schema.NullOr(TicketStatusId) }),
  command: RemoveStatus,
  needs: "settings.delete",
  args: ({ successor }, id) => ({ params: { id }, query: successor === null ? {} : { successor } }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { TicketStatuses: address } = Router.navigable(StaffRoute);
const back = StaffRoute.TicketStatuses.href();

export const TicketStatuses = Html.component({
  name: "TicketStatuses",
  props: Schema.Struct({ route: StaffRoute.subset(["TicketStatuses"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { statuses: { query: ListStatuses, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { customers, support } = texts;
      const { departments, statuses: own, succession } = support;
      const { edit, remove } = h.props.route.search;

      const inputs = (
        form: Fields.Parts<typeof TicketStatusEdit.Encoded>,
        { meanings, nameHint }: { readonly nameHint: string; readonly meanings: ReadonlyArray<TicketMeaning> },
      ) => {
        const fields = Fields.of(h, words, form);
        return fields.form(
          fields.translated(fields.cell("name"), { label: own.name, hint: nameHint }),
          fields.optionalSelect(fields.cell("hue"), {
            label: own.hue,
            none: own.usualHue,
            isExpected: true,
            options: Array.map(Hue.literals, (value) => ({ value, label: customers.groups.hues[value] })),
          }),
          meanings.length > 1 &&
            fields.select(fields.cell("meaning"), {
              label: own.meaning,
              hint: own.meaningHint,
              options: Array.map(meanings, (value) => ({ value, label: vocabulary.ticketMeaning[value] })),
            }),
          fields.integer(fields.cell("position"), { label: departments.position, hint: departments.positionHint }),
          fields.finish(common.save, back),
        );
      };

      return Page(h, {
        props: { title: texts.titles.TicketStatuses },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), {
              label: own.add,
              href: StaffRoute.TicketStatuses.href({ search: { edit: "new" } }),
            }),
            h.p(own.intro),
            Loaded(h, words, h.queries.statuses, (statuses) =>
              h.div.class("stack").children(
                Editing(h, edit, statuses, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: { subject: null, initial: { name: {}, hue: null, meaning: "held", position: 4 } },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(form, { nameHint: own.nameHint, meanings: TicketMeaning.literals }),
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (status) =>
                      EditForm(h, {
                        props: { subject: status.id, initial: filled(status) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) =>
                          inputs(form, {
                            nameHint: isUsual(status.id) ? own.usualNameHint : own.nameHint,
                            meanings: meaningsOf(status.id),
                          }),
                      }),
                  },
                }),
                ...Array.map(
                  Array.filter(statuses, ({ id }) => id === remove),
                  (status) =>
                    h.section
                      .key(status.id)
                      .class("card stack")
                      .children(
                        h.h2(succession.remove(statusName(words, status))),
                        remove !== undefined &&
                          RemoveForm(h, {
                            props: { subject: remove, initial: { successor: null } },
                            onEmit: { Sent: () => Message.Saved() },
                            view: (form) =>
                              Succession(
                                h,
                                h.reads,
                                form,
                                statusesIn(
                                  words,
                                  Array.filter(statuses, ({ id }) => id !== remove),
                                ),
                                back,
                              ),
                          }),
                      ),
                ),
                Table(h, words, {
                  rows: statuses,
                  key: ({ id }) => id,
                  columns: [
                    {
                      name: own.name,
                      cell: (status) =>
                        h.a
                          .attr("href", StaffRoute.TicketStatuses.href({ search: { edit: status.id } }))
                          .children(TicketBadge(h, words, status)),
                    },
                    {
                      name: own.meaning,
                      needsName: true,
                      cell: ({ meaning }) => vocabulary.ticketMeaning[meaning],
                    },
                    {
                      name: null,
                      cell: (status) =>
                        !isUsual(status.id) &&
                        h.a
                          .attrs({
                            href: StaffRoute.TicketStatuses.href({ search: { remove: status.id } }),
                            "aria-label": succession.remove(statusName(words, status)),
                          })
                          .children(common.remove),
                    },
                  ],
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListStatuses.layer, AddStatus.layer, EditStatus.layer, RemoveStatus.layer]));
