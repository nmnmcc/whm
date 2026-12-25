/** Gives a ticket to a department and to somebody there, who is chosen by who is there and by what each has to do. */
import { Array, Option, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { RadioRows } from "#components/RadioRows";
import { type Wording, Words } from "#components/Words";
import type { StaffSession } from "#domain/Access";
import { ActivityId, TicketId } from "#domain/Ids";
import { StaffTicketView, TicketHandover } from "#domain/Support";
import type { TicketTakers } from "#domain/TicketDesk";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Choices, departmentsIn, isSeenBy, thoseAt } from "./Desk.ts";

export class ListTakers extends UiHttpApi.QueryService<ListTakers>()("staff/ListTicketTakers", {
  ...queries,
  group: "staffTickets",
  endpoint: "takers",
}) {}
/** Whoever hands a ticket over may not see it any more. The page of it knows, and goes on in either case. */
class HandOver extends UiHttpApi.CommandService<HandOver>()("staff/HandOverTicket", {
  ...commands,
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

interface Handed<Whole extends object> {
  readonly departmentId: Form.Cell<string, Whole>;
  readonly assigneeId: Form.Cell<string | null, Whole>;
  readonly note: Form.Cell<string, Whole>;
}

/** Whether whoever hands a ticket over sees it no more afterwards. */
const isAwayWith = (
  session: StaffSession | null,
  departments: Choices["departments"],
  { assigneeId, departmentId }: { readonly assigneeId: string | null; readonly departmentId: string },
) => assigneeId !== session?.id && !isSeenBy(session, departments, departmentId);

/** To whom tickets are given, what they are to know, and what follows from it. */
export const Hands = <M, Whole extends object, More extends View.Children<M> = []>(
  h: Html.H<M>,
  {
    texts,
    visit: { session },
    words,
  }: {
    readonly texts: StaffTexts;
    readonly visit: { readonly session: StaffSession | null };
    readonly words: Wording;
  },
  fields: Fields.Fields<M, Whole>,
  { assigneeId, departmentId, note }: Handed<Whole>,
  {
    departments,
    from,
    takers: { colleagues, unassigned },
  }: {
    readonly departments: Choices["departments"];
    /** Whoever takes care of them now. */
    readonly from: string | null;
    readonly takers: TicketTakers;
  },
  ...more: More
) => {
  const { handover: own, ticket: labels, tickets } = texts.support;
  const { format } = words;
  const me = session?.id;
  // Whoever has a ticket keeps it as long as nobody else is chosen, wherever they belong.
  const there = thoseAt(colleagues, departmentId.value);
  const able = Array.filter(colleagues, (one) => one.id === assigneeId.value || Array.contains(there, one));
  const chosen = Array.findFirst(able, ({ id }) => id === assigneeId.value);
  const effects = [
    ...Option.match(chosen, {
      onNone: () => [],
      onSome: ({ id, isTold, name }) =>
        isTold && id !== me && id !== from ? [{ icon: "mail" as const, name: own.mail, end: name }] : [],
    }),
    ...(isAwayWith(session, departments, { assigneeId: assigneeId.value, departmentId: departmentId.value })
      ? [{ icon: "lock" as const, name: own.unseen }]
      : []),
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
  return h.div.class("as-is").children(
    fields.select(departmentId, { label: tickets.department, options: departmentsIn(words, departments) }),
    fields.drawn(assigneeId, (within, tell) =>
      RadioRows(within, words, {
        label: tickets.assignee,
        name: h.id(assigneeId.path),
        value: assigneeId.value ?? nobody,
        onPick: (id) => tell(assigneeId.set(id === nobody ? null : id)),
        rows,
        columns: [
          { name: own.presence, cell: ({ presence }) => presence },
          { name: own.load, cell: ({ open }) => own.open(format.count(open)), isNumber: true },
        ],
      }),
    ),
    fields.area(note, { label: labels.note, rows: 3 }),
    ...more,
    Array.isReadonlyArrayNonEmpty(effects) && Effects(h, words, effects),
  );
};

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
      const { departments, seen, ticket } = h.props;
      const from = ticket.assignee?.id ?? null;
      return Loaded(h, words, h.queries.takers, (takers) =>
        HandoverForm(h, {
          props: {
            subject: { id: ticket.id, seen },
            initial: {
              departmentId: ticket.departmentId,
              assigneeId: from,
              note: "",
              watches: Array.some(ticket.watchers, ({ id }) => id === visit.session?.id),
            },
          },
          onEmit: { Sent: ({ values }) => Message.Sent({ isAway: isAwayWith(visit.session, departments, values) }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              Hands(
                h,
                h.reads,
                fields,
                {
                  departmentId: fields.cell("departmentId"),
                  assigneeId: fields.cell("assigneeId"),
                  note: fields.cell("note"),
                },
                { departments, from, takers },
                fields.checkbox(fields.cell("watches"), { label: texts.overview.notices.watch }),
              ),
              fields.finish(texts.support.ticket.give.label, StaffRoute.Ticket.href({ params: { id: ticket.id } })),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([ListTakers.layer, HandOver.layer]));
