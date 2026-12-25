/** The statuses that tickets can have. wsctl gives some of them by itself, and the operator can add more. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { TicketBadge } from "#components/Status";
import { Words } from "#components/Words";
import { OwnTicketStatusId } from "#domain/Ids";
import {
  isUsual,
  meaningsOf,
  TicketStatus,
  TicketStatusEdit,
  TicketStatusId,
  TicketStatusInput,
} from "#domain/TicketStatus";
import { TicketMeaning } from "#domain/Vocabulary";
import { statusName } from "#localization/Statuses";

import { commands, queries } from "../../Client.ts";
import { KeptStatuses } from "../../KeptStatuses.ts";
import { StaffRoute } from "../../routes.ts";
import * as StatusTable from "../../StatusTable.ts";
import { effectsOf } from "../../Succession.ts";
import { Texts } from "../../Texts.ts";
import { ListStatuses } from "./Desk.ts";

const asking = { ...queries, group: "desk" } as const;
const asked = { ...commands, group: "desk" } as const;

class CountStatuses extends UiHttpApi.QueryService<CountStatuses>()("staff/CountStatuses", {
  ...asking,
  endpoint: "statusCounts",
}) {}
class GetStatusUses extends UiHttpApi.QueryService<GetStatusUses>()("staff/GetStatusUses", {
  ...asking,
  endpoint: "statusUses",
}) {}
class AddStatus extends UiHttpApi.CommandService<AddStatus>()("staff/AddStatus", {
  ...asked,
  endpoint: "addStatus",
}) {}
class ArrangeStatuses extends UiHttpApi.CommandService<ArrangeStatuses>()("staff/ArrangeStatuses", {
  ...asked,
  endpoint: "arrangeStatuses",
}) {}
class EditStatus extends UiHttpApi.CommandService<EditStatus>()("staff/EditStatus", {
  ...asked,
  endpoint: "editStatus",
}) {}
class RemoveStatus extends UiHttpApi.CommandService<RemoveStatus>()("staff/RemoveStatus", {
  ...asked,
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
  input: Schema.Struct({ successor: TicketStatusId }),
  command: RemoveStatus,
  needs: "settings.delete",
  args: (query, id) => ({ params: { id }, query }),
});

const kind: StatusTable.Kind<TicketStatusId, OwnTicketStatusId, TicketMeaning, TicketStatus> = {
  nameOf: statusName,
  badge: TicketBadge,
  meanings: {
    all: TicketMeaning.literals,
    of: meaningsOf,
    names: ({ messages }) => messages.vocabulary.ticketMeaning,
    isTimed: (meaning) => meaning === "waiting",
  },
  isOwn: (id): id is OwnTicketStatusId => !isUsual(id),
  editing: (ticket) => StaffRoute.Statuses.href({ search: { ticket } }),
  removing: (removeTicket) => StaffRoute.Statuses.href({ search: { removeTicket } }),
};

const TicketStatusTable = StatusTable.make("TicketStatusTable", TicketStatus, kind, {
  arrange: (ids) => ArrangeStatuses.make({ payload: ids }),
  edit: ({ id, ...status }) =>
    EditStatus.make({ params: { id }, payload: Struct.pick(status, ["name", "hue", "meaning"]) }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });
const { Statuses: address } = Router.navigable(StaffRoute);

export const TicketStatuses = Html.component({
  name: "TicketStatuses",
  props: Schema.Struct({ route: StaffRoute.subset(["Statuses"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    statuses: { query: ListStatuses, args: () => ({}) },
    counts: { query: CountStatuses, args: () => ({}) },
    uses: {
      query: GetStatusUses,
      args: ({ props: { route } }) => {
        const { removeTicket: id } = route.search;
        return id === undefined ? undefined : { params: { id } };
      },
    },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { removeTicket, ticket } = h.props.route.search;
      const { counts, statuses, uses } = h.queries;
      const saved = { Sent: () => Message.Saved() };
      return Loaded(h, words, AsyncResult.all({ counts, statuses }), (found) =>
        KeptStatuses(
          h,
          h.reads,
          {
            title: texts.titles.Tickets,
            back: StaffRoute.Statuses.href(),
            statuses: found.statuses,
            table: TicketStatusTable(h, {
              props: {
                rows: Array.map(found.statuses, (status) => ({
                  id: status.id,
                  status,
                  count: Option.match(
                    Array.findFirst(found.counts, ({ id }) => id === status.id),
                    { onNone: () => 0, onSome: ({ tickets }) => tickets },
                  ),
                })),
              },
            }),
            edit: ticket,
            remove: removeTicket,
            uses: Option.match(AsyncResult.value(uses), {
              onNone: Array.empty,
              onSome: (known) => effectsOf(h.reads, known),
            }),
          },
          kind,
          {
            adding: (inputs) =>
              AddForm(h, {
                props: { subject: null, initial: { name: {}, hue: null, meaning: "held" } },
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
                props: { subject: id, initial: { successor: "" } },
                onEmit: saved,
                view: successor,
              }),
          },
        ),
      );
    },
  })
  .pipe(
    Component.provide([
      ListStatuses.layer,
      CountStatuses.layer,
      GetStatusUses.layer,
      AddStatus.layer,
      ArrangeStatuses.layer,
      EditStatus.layer,
      RemoveStatus.layer,
    ]),
  );
