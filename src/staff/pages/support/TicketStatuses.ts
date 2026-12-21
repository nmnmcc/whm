/** The statuses that tickets can have. wsctl gives some of them by itself, and the operator can add more. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Form from "#components/Form";
import { Page } from "#components/Page";
import { TicketBadge } from "#components/Status";
import { Words } from "#components/Words";
import { OwnTicketStatusId } from "#domain/Ids";
import { isUsual, meaningsOf, TicketStatusEdit, TicketStatusId, TicketStatusInput } from "#domain/TicketStatus";
import { TicketMeaning } from "#domain/Vocabulary";
import { statusName } from "#localization/Statuses";

import { commands } from "../../Client.ts";
import { KeptStatuses } from "../../KeptStatuses.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListStatuses } from "./Desk.ts";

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

const isOwn = (id: TicketStatusId): id is OwnTicketStatusId => !isUsual(id);

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { TicketStatuses: address } = Router.navigable(StaffRoute);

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
      const { statuses: own, succession } = texts.support;
      const { edit, remove } = h.props.route.search;
      const saved = { Sent: () => Message.Saved() };
      return Page(h, {
        props: { title: texts.titles.TicketStatuses },
        view: (page) =>
          KeptStatuses(
            h,
            h.reads,
            { title: page.title(h.h1), statuses: h.queries.statuses, edit, remove },
            {
              about: { ...own, successorHint: succession.successorHint },
              nameOf: (status) => statusName(words, status),
              badge: (status) => TicketBadge(h, words, status),
              meanings: { all: TicketMeaning.literals, of: meaningsOf, names: words.messages.vocabulary.ticketMeaning },
              isOwn,
              href: (search) => StaffRoute.TicketStatuses.href({ search }),
            },
            {
              adding: (inputs) =>
                AddForm(h, {
                  props: { subject: null, initial: { name: {}, hue: null, meaning: "held", position: 4 } },
                  onEmit: saved,
                  view: inputs,
                }),
              changing: (status, inputs) =>
                EditForm(h, {
                  props: { subject: status.id, initial: filled(status) },
                  onEmit: saved,
                  view: inputs,
                }),
              removing: (id, successor) =>
                RemoveForm(h, {
                  props: { subject: id, initial: { successor: null } },
                  onEmit: saved,
                  view: successor,
                }),
            },
          ),
      });
    },
  })
  .pipe(Component.provide([ListStatuses.layer, AddStatus.layer, EditStatus.layer, RemoveStatus.layer]));
