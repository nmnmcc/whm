/** Gives a ticket to a department and to somebody there, who is chosen by who is there and by what each has to do. */
import { Array, Option, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { RadioRows } from "#components/RadioRows";
import { Words } from "#components/Words";
import { ActivityId, TicketId } from "#domain/Ids";
import { StaffTicketView, TicketHandover } from "#domain/Support";

import { queries, removals } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Choices, departmentsIn, isSeenBy, thoseAt } from "./Desk.ts";

class ListTakers extends UiHttpApi.QueryService<ListTakers>()("staff/ListTicketTakers", {
  ...queries,
  group: "staffTickets",
  endpoint: "takers",
}) {}
/** Whoever hands a ticket over may not see it any more. The page of it knows, and goes on in either case. */
class HandOver extends UiHttpApi.CommandService<HandOver>()("staff/HandOverTicket", {
  ...removals,
  group: "staffTickets",
  endpoint: "handOver",
}) {}

const HandoverForm = Form.about(
  "TicketHandoverForm",
  Schema.Struct({ id: TicketId, seen: Schema.NullOr(ActivityId) }),
  {
    input: TicketHandover.mapFields(Struct.omit(["seen"])),
    command: HandOver,
    args: (payload, { id, seen }) => ({ params: { id }, payload: { ...payload, seen } }),
  },
);

/** The key of nobody, as an empty one would stand for a choice that was not made yet. */
const nobody = "-";

/** Whether whoever hands it over sees it no more afterwards. */
const Away = { isAway: Schema.Boolean };
const Message = UiSchema.TaggedEnum({ Sent: Away });
const Events = UiSchema.TaggedEnum({ HandedOver: Away });

export const HandingOver = Html.component({
  name: "HandingOver",
  props: Schema.Struct({
    ticket: StaffTicketView,
    seen: Schema.NullOr(ActivityId),
    departments: Choices.fields.departments,
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { takers: { query: ListTakers, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Sent: ($, { isAway }) => $.emit(Events.HandedOver({ isAway })) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { handover: own, ticket: labels, tickets } = texts.support;
      const { departments, seen, ticket } = h.props;
      const { format } = words;
      const me = visit.session?.id;
      const awayWith = (kept: { readonly assigneeId: string | null; readonly departmentId: string }) =>
        kept.assigneeId !== me && !isSeenBy(visit.session, departments, kept.departmentId);
      return Loaded(h, words, h.queries.takers, ({ colleagues, unassigned }) =>
        HandoverForm(h, {
          props: {
            subject: { id: ticket.id, seen },
            initial: {
              departmentId: ticket.departmentId,
              assigneeId: ticket.assignee?.id ?? null,
              note: "",
              watches: Array.some(ticket.watchers, ({ id }) => id === me),
            },
          },
          onEmit: { Sent: ({ values }) => Message.Sent({ isAway: awayWith(values) }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { departmentId } = form.whole.value;
            const assignee = fields.cell("assigneeId");
            // Whoever has the ticket keeps it as long as nobody else is chosen, wherever they belong.
            const there = thoseAt(colleagues, departmentId);
            const able = Array.filter(colleagues, (one) => one.id === assignee.value || Array.contains(there, one));
            const chosen = Array.findFirst(able, ({ id }) => id === assignee.value);
            const effects = [
              ...Option.match(chosen, {
                onNone: () => [],
                onSome: ({ id, isTold, name }) =>
                  isTold && id !== me && id !== ticket.assignee?.id
                    ? [{ icon: "mail" as const, name: own.mail, end: name }]
                    : [],
              }),
              ...(awayWith(form.whole.value) ? [{ icon: "lock" as const, name: own.unseen }] : []),
            ];
            const rows = Array.append(
              Array.map(able, ({ id, isPresent, name, open }) => ({
                value: id,
                label: id === me ? tickets.me(name) : name,
                presence: isPresent ? own.present : "",
                open,
              })),
              { value: nobody, label: tickets.nobody, presence: "", open: unassigned },
            );
            return fields.form(
              fields.select(fields.cell("departmentId"), {
                label: tickets.department,
                options: departmentsIn(words, departments),
              }),
              fields.drawn(assignee, (within, tell) =>
                RadioRows(within, words, {
                  label: tickets.assignee,
                  name: form.id(assignee.path),
                  value: assignee.value ?? nobody,
                  onPick: (id) => tell(assignee.set(id === nobody ? null : id)),
                  rows,
                  columns: [
                    { name: own.presence, cell: ({ presence }) => presence },
                    { name: own.load, cell: ({ open }) => own.open(format.count(open)), isNumber: true },
                  ],
                }),
              ),
              fields.area(fields.cell("note"), { label: labels.note, rows: 3 }),
              fields.checkbox(fields.cell("watches"), { label: texts.overview.notices.watch }),
              Array.isReadonlyArrayNonEmpty(effects) && Effects(h, words, effects),
              fields.finish(labels.give.label, StaffRoute.Ticket.href({ params: { id: ticket.id } })),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([ListTakers.layer, HandOver.layer]));
