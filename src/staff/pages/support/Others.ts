/** What else a customer has asked and is not done with yet. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Loaded } from "#components/Loaded";
import { TicketBadge } from "#components/Status";
import { Words } from "#components/Words";
import { CustomerId, TicketId } from "#domain/Ids";
import { type TicketFilter, TicketMerger } from "#domain/Support";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListCustomerTickets } from "../customers/Records.ts";

const openOf = (customerId: CustomerId): TicketFilter => ({ customerId, status: "pending" });

export class MergeTickets extends UiHttpApi.CommandService<MergeTickets>()("staff/MergeTickets", {
  ...commands,
  group: "staffTickets",
  endpoint: "merge",
}) {}

const MergeButton = Action.make("MergeButton", TicketMerger, {
  command: MergeTickets,
  args: (payload) => ({ payload }),
});

const Message = UiSchema.TaggedEnum({ Merged: { id: TicketId } });

const { Ticket: address } = Router.navigable(StaffRoute);

export const Others = Html.component({
  name: "Others",
  props: Schema.Struct({ customerId: CustomerId, ticketId: TicketId }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    tickets: {
      query: ListCustomerTickets,
      args: ({ props: { customerId } }) => ({ query: openOf(customerId) }),
    },
  },
})
  .make({
    init: () => null,
    // Of the two it is the older one that stays.
    update: { Merged: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { ticket: own } = texts.support;
      const { customerId, ticketId } = h.props;
      return h.section.class("card stack").children(
        h.h2(own.others),
        Loaded(h, words, h.queries.tickets, ({ entries }) => {
          const others = Array.filter(entries, ({ id }) => id !== ticketId);
          return Array.isReadonlyArrayEmpty(others)
            ? h.p.class("faint").children(words.messages.common.nothing)
            : h.ul.class("brief").children(
                ...Array.map(others, ({ id, status, subject }) =>
                  h.li.key(id).children(
                    h.a.attr("href", StaffRoute.Ticket.href({ params: { id } })).children(subject),
                    TicketBadge(h, words, status),
                    MergeButton(h, {
                      key: id,
                      props: {
                        subject: { tickets: [ticketId, id] },
                        label: own.merge,
                        look: "plain",
                        doubt: { question: own.mergeQuestion(subject), consequence: own.mergeConsequence },
                      },
                      onEmit: { Done: ({ result }) => Message.Merged({ id: result }) },
                    }),
                  ),
                ),
              );
        }),
        h.a.attr("href", StaffRoute.Tickets.href({ search: { customerId } })).children(own.allOfCustomer),
      );
    },
  })
  .pipe(Component.provide([ListCustomerTickets.layer, MergeTickets.layer]));
