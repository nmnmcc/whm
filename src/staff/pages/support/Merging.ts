/** Makes one ticket of two. Staff say which of them stays, and see before what it will hold. */
import { Array, DateTime, Option, pipe, Predicate, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Offer } from "#components/Lookup";
import { Part } from "#components/Record";
import { Facts, Moment } from "#components/Show";
import { Words } from "#components/Words";
import { CustomerId, TicketId } from "#domain/Ids";
import type { StaffTicketEntry } from "#domain/Support";
import { StaffTicketView } from "#domain/Support";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { openOf } from "./TicketCustomer.ts";

class FindTickets extends UiHttpApi.QueryService<FindTickets>()("staff/FindTicketsToMerge", {
  ...queries,
  group: "staffTickets",
  endpoint: "list",
}) {}
class GetOther extends UiHttpApi.QueryService<GetOther>()("staff/GetTicketToMerge", {
  ...queries,
  group: "staffTickets",
  endpoint: "get",
}) {}
class MergeTickets extends UiHttpApi.CommandService<MergeTickets>()("staff/MergeTickets", {
  ...commands,
  group: "staffTickets",
  endpoint: "merge",
}) {}

const Merger = Schema.Struct({ other: TicketId, stays: TicketId });

const MergeForm = Form.about("MergeForm", TicketId, {
  input: Merger,
  command: MergeTickets,
  args: ({ other, stays }, id) => ({ payload: { tickets: [id, other], into: stays } }),
  isOnceOnly: true,
});

const decode = Schema.decodeOption(TicketId);

const offerOf = ({
  id,
  number,
  requester,
  subject,
}: Pick<StaffTicketEntry, "id" | "number" | "requester" | "subject">): Offer => ({
  value: id,
  label: subject,
  detail: pipe([number, requester.name], Array.filter(String.isNonEmpty), Array.join(" · ")),
});

/** The tickets that a text finds, or without one what else the customer has open, and the one that was chosen. */
const Candidates = Html.component({
  name: "MergeCandidates",
  props: Schema.Struct({ chosen: Schema.String, search: Schema.String, customerId: Schema.NullOr(CustomerId) }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    found: {
      query: FindTickets,
      args: ({ props: { customerId, search } }) =>
        String.isNonEmpty(search)
          ? { query: { search } }
          : customerId === null
            ? undefined
            : { query: openOf(customerId) },
      debounce: "250 millis",
    },
    other: {
      query: GetOther,
      args: ({ props: { chosen } }) => Option.getOrUndefined(Option.map(decode(chosen), (id) => ({ params: { id } }))),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  parts: (p) => ({
    found: Option.match(AsyncResult.value(p.queries.found), { onNone: () => [], onSome: ({ entries }) => entries }),
    isLooking: p.queries.found.waiting,
    other: p.props.chosen === "" ? null : Option.getOrNull(AsyncResult.value(p.queries.other)),
  }),
});

const Message = UiSchema.TaggedEnum({ Sent: { id: TicketId } });
const Events = UiSchema.TaggedEnum({ Merged: { id: TicketId } });

const ownerOf = ({ requester }: StaffTicketView) => (requester._tag === "Customer" ? requester.id : requester.email);
const filesOf = ({ replies }: StaffTicketView) => Array.flatMap(replies, ({ attachments }) => attachments).length;

export const Merging = Html.component({
  name: "Merging",
  props: Schema.Struct({ ticket: StaffTicketView }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Sent: ($, { id }) => $.emit(Events.Merged({ id })) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { merging: own, ticket: labels, tickets } = texts.support;
      const { ticket } = h.props;
      const { format } = words;
      const customerId = ticket.requester._tag === "Customer" ? ticket.requester.id : null;
      return MergeForm(h, {
        props: { subject: ticket.id, initial: { other: "", stays: ticket.id } },
        onEmit: { Sent: ({ result }) => Message.Sent({ id: result }) },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const { path, set, value } = form.whole;
          const cell: Form.Cell<string, typeof value> = {
            path: `${path}other`,
            value: value.other,
            // The one that was to stay may be none of the two any more.
            set: (other) => set({ other, stays: ticket.id }),
          };
          return Candidates(h, {
            props: { chosen: cell.value, search: String.trim(fields.looking(cell)), customerId },
            view: ({ found, isLooking, other }) => {
              const leaving = value.stays === ticket.id ? other : ticket;
              // What was proposed to somebody is not for somebody else.
              const lost =
                other === null || leaving === null || ownerOf(other) === ownerOf(ticket) ? 0 : leaving.fees.length;
              const both = other === null || other.id === ticket.id ? null : ([ticket, other] as const);
              const offers = Array.filter(
                Array.dedupeWith(other === null ? found : [other, ...found], (one, two) => one.id === two.id),
                ({ id }) => id !== ticket.id,
              );
              return fields.form(
                fields.lookup(cell, {
                  label: own.other,
                  hint: own.hint,
                  found: Array.map(offers, offerOf),
                  empty: isLooking ? words.messages.common.loading : own.nothing,
                }),
                both !== null &&
                  fields.radios(fields.cell("stays"), {
                    label: own.stays,
                    ends: labels.opened,
                    options: Array.map(both, (one) => ({
                      value: one.id,
                      label: one.subject,
                      about: own.holds(one.number, format.count(one.replies.length), format.count(filesOf(one))),
                      end: format.instant(one.createdAt),
                    })),
                  }),
                both !== null &&
                  Part(
                    h,
                    { title: own.after },
                    Facts(h, [
                      [
                        words.messages.common.conversation.label,
                        format.number(both[0].replies.length + both[1].replies.length),
                      ],
                      [own.files, format.number(filesOf(both[0]) + filesOf(both[1]))],
                      [
                        labels.answerBy,
                        Option.match(
                          Array.head(
                            Array.sort(
                              Array.filter([both[0].dueAt, both[1].dueAt], Predicate.isNotNull),
                              DateTime.Order,
                            ),
                          ),
                          { onNone: () => null, onSome: (due) => Moment(h, words, due) },
                        ),
                      ],
                      [texts.frame.consequences.proposals, lost === 0 ? null : format.number(lost)],
                      [tickets.assignee, both[0].assignee?.name ?? both[1].assignee?.name ?? tickets.nobody],
                    ]),
                    h.p.class("small").children(own.consequence),
                  ),
                fields.finish(tickets.deeds.merge, StaffRoute.Ticket.href({ params: { id: ticket.id } })),
              );
            },
          });
        },
      });
    },
  })
  .pipe(Component.provide([FindTickets.layer, GetOther.layer, MergeTickets.layer]));
