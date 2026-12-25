/** What staff do with several tickets of the list at once. */
import { Array, pipe, Schema, Struct } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Close, Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import * as More from "#components/More";
import * as Several from "#components/Several";
import { Words } from "#components/Words";
import { TicketId } from "#domain/Ids";
import { Refusals } from "#domain/Several";
import { StaffTicketEntry, TicketsEdit, TicketsHandover } from "#domain/Support";
import { TicketStatusId } from "#domain/TicketStatus";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Choices, statusesIn } from "./Desk.ts";
import { Hands, ListTakers } from "./HandingOver.ts";
import { MergeTickets } from "./Merging.ts";
import { Removing } from "./Removing.ts";

class EditTickets extends UiHttpApi.CommandService<EditTickets>()("staff/EditTickets", {
  ...commands,
  group: "staffTickets",
  endpoint: "editSome",
}) {}
class HandOverTickets extends UiHttpApi.CommandService<HandOverTickets>()("staff/HandOverTickets", {
  ...commands,
  group: "staffTickets",
  endpoint: "handOverSome",
}) {}

const Tickets = Schema.Array(TicketId);
type Tickets = typeof Tickets.Type;

const needs = "support.change";

const filing = (filed: Omit<TicketsEdit, "tickets">) =>
  More.doing({ command: EditTickets, needs, args: (tickets: Tickets) => ({ payload: { ...filed, tickets } }) });

const Deeds = More.make("TicketsDeeds", Tickets, {
  close: filing({ status: "closed" }),
  merge: More.doing({ command: MergeTickets, needs, args: (tickets: Tickets) => ({ payload: { tickets } }) }),
  pin: filing({ pinned: true }),
  unpin: filing({ pinned: false }),
});

const HandoverForm = Form.about("TicketsHandoverForm", Tickets, {
  input: TicketsHandover.mapFields(Struct.omit(["tickets"])),
  command: HandOverTickets,
  args: (payload, tickets) => ({ payload: { ...payload, tickets } }),
});
const StatusForm = Form.about("TicketsStatusForm", Tickets, {
  input: Schema.Struct({ status: TicketStatusId }),
  command: EditTickets,
  args: ({ status }, tickets) => ({ payload: { status, tickets } }),
});
const TagsForm = Form.about("TicketsTagsForm", Tickets, {
  input: Schema.Struct({
    tagged: TicketsEdit.fields.tagged.schema,
    untagged: TicketsEdit.fields.untagged.schema,
  }),
  command: EditTickets,
  args: (tags, tickets) => ({ payload: { ...tags, tickets } }),
});

const chosen = { chosen: Schema.Array(StaffTicketEntry), back: Schema.String };
const { departments, statuses } = Choices.fields;

const Message = UiSchema.TaggedEnum({ Sent: {} });
const Events = UiSchema.TaggedEnum({ Finished: {} });

/** What all of them have in the same way, or nothing. */
const common = <A, B>(of: ReadonlyArray<A>, value: (each: A) => B): B | null =>
  pipe(of, Array.map(value), Array.dedupe, (values) => (values.length === 1 ? (values[0] ?? null) : null));

const HandingOver = Html.component({
  name: "HandingOverTickets",
  props: Schema.Struct({ ...chosen, departments }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { takers: { query: ListTakers, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.emit(Events.Finished()) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { back, chosen: tickets, departments: offered } = h.props;
      const from = common(tickets, ({ assignee }) => assignee?.id ?? null);
      return Loaded(h, words, h.queries.takers, (takers) =>
        HandoverForm(h, {
          props: {
            subject: Array.map(tickets, Struct.get("id")),
            initial: {
              departmentId: common(tickets, ({ departmentId }) => departmentId) ?? "",
              assigneeId: from,
              note: "",
            },
          },
          onEmit: { Sent: () => Message.Sent() },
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
                { departments: offered, from, takers },
              ),
              fields.finish(texts.support.ticket.give.label, back),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([ListTakers.layer, HandOverTickets.layer]));

const Standing = Html.component({
  name: "StatusOfTickets",
  props: Schema.Struct({ ...chosen, statuses }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.emit(Events.Finished()) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { back, chosen: tickets, statuses: offered } = h.props;
      return StatusForm(h, {
        props: {
          subject: Array.map(tickets, Struct.get("id")),
          initial: { status: common(tickets, ({ status }) => status.id) ?? "" },
        },
        onEmit: { Sent: () => Message.Sent() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            fields.select(fields.cell("status"), {
              label: texts.support.tickets.state,
              options: statusesIn(words, offered),
            }),
            fields.finish(words.messages.common.save, back),
          );
        },
      });
    },
  })
  .pipe(Component.provide(EditTickets.layer));

const Tagging = Html.component({
  name: "TagsOfTickets",
  props: Schema.Struct(chosen),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.emit(Events.Finished()) },
    view: (h) => {
      const { texts, words } = h.reads;
      const own = texts.support.tickets;
      const { back, chosen: tickets } = h.props;
      const known = Array.dedupe(Array.flatMap(tickets, Struct.get("tags")));
      return TagsForm(h, {
        props: { subject: Array.map(tickets, Struct.get("id")), initial: { tagged: [], untagged: [] } },
        onEmit: { Sent: () => Message.Sent() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            fields.names(fields.cell("tagged"), { label: own.tagged, hint: texts.content.articles.tagsHint }),
            Array.isReadonlyArrayNonEmpty(known) &&
              fields.checks(fields.cell("untagged"), {
                label: own.untagged,
                options: Array.map(known, (value) => ({ value, label: value })),
              }),
            fields.finish(words.messages.common.save, back),
          );
        },
      });
    },
  })
  .pipe(Component.provide(EditTickets.layer));

const Told = UiSchema.TaggedEnum({ Done: { refused: Refusals(Schema.String) }, Finished: {} });

export const TicketsActions = Html.component({
  name: "TicketsActions",
  props: Schema.Struct({
    route: StaffRoute.subset(["Tickets"]),
    chosen: chosen.chosen,
    departments,
    statuses,
  }),
  model: Schema.Null,
  message: Told,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: {
      Done: ($, { refused }) => $.send(Several.Chosen, Several.Worked({ refused })),
      Finished: ($) =>
        $.run(Close.make({ name: "form" }).pipe(Command.asNoop)).send(Several.Chosen, Several.Worked({ refused: [] })),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { deedTitles, deeds, mergeHint } = texts.support.tickets;
      const { chosen: tickets, departments: offered, route, statuses: standings } = h.props;
      const mayRemove = visit.may("support.delete");
      const form = route.search.form === "remove" && !mayRemove ? undefined : route.search.form;
      const count = words.format.count(tickets.length);
      const to = (which: NonNullable<typeof form>) =>
        StaffRoute.Tickets.href({ search: { ...route.search, form: which } });
      const props = {
        chosen: tickets,
        back: StaffRoute.Tickets.href({ search: Struct.omit(route.search, ["form"]) }),
      };
      const onEmit = { Finished: () => Told.Finished() };
      return h.div.class("as-is").children(
        Deeds(h, {
          props: {
            subject: Array.map(tickets, Struct.get("id")),
            entries: [
              { label: texts.support.ticket.give.label, icon: "send", href: to("hand") },
              { label: deeds.state, icon: "switch", href: to("status") },
              { label: deeds.tags, icon: "coupon", href: to("tags") },
              Array.some(tickets, ({ pinned }) => !pinned) && { name: "pin", label: deeds.pin, icon: "flag" },
              Array.some(tickets, ({ pinned }) => pinned) && { name: "unpin", label: deeds.unpin, icon: "flag" },
              tickets.length > 1 && {
                name: "merge",
                label: deeds.merge,
                icon: "link",
                doubt: { question: deedTitles.merge(count), consequence: mergeHint },
              },
              { name: "close", label: deeds.close, icon: "check" },
              mayRemove && { label: deeds.remove, icon: "delete", isBad: true, href: to("remove") },
            ],
            shown: 8,
          },
          onEmit: { Done: ({ refused }) => Told.Done({ refused }) },
        }),
        Front(h, {
          props: {
            name: "form",
            title:
              form === undefined
                ? null
                : {
                    hand: deedTitles.hand(count),
                    status: deedTitles.state(count),
                    tags: deedTitles.tags(count),
                    remove: texts.support.removal,
                  }[form],
          },
          slots: {
            form:
              form === "hand"
                ? HandingOver(h, { props: { ...props, departments: offered }, onEmit })
                : form === "status"
                  ? Standing(h, { props: { ...props, statuses: standings }, onEmit })
                  : form === "tags"
                    ? Tagging(h, { props, onEmit })
                    : form === "remove"
                      ? Removing(h, { props, onEmit: { Removed: () => Told.Finished() } })
                      : null,
          },
        }),
      );
    },
  })
  .pipe(Component.provide([EditTickets.layer, MergeTickets.layer, Close.layer]));
