/**
 * What staff see of a ticket. It knows what had happened to the ticket when
 * they began to work on it, and tells them what others have done since.
 */
import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Conversation, type Voice } from "#components/Conversation";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Unlinked } from "#components/Prose";
import { Badge, Facts, Moment } from "#components/Show";
import { TicketBadge } from "#components/Status";
import { Words } from "#components/Words";
import { ActivityId, TicketId, TicketReplyId } from "#domain/Ids";
import { endonyms } from "#domain/Language";
import { addressIn } from "#domain/Site";
import { type StaffReplyView, StaffTicketView, type TicketEvent } from "#domain/Support";

import { addresses, commands } from "../../Client.ts";
import { CustomerLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { activityText } from "../logs/ActivityText.ts";
import { Composer } from "./Composer.ts";
import { choices, choicesLayer } from "./Desk.ts";
import { Filing } from "./Filing.ts";
import { Holdings } from "./Holdings.ts";
import { Moving } from "./Moving.ts";
import { Others } from "./Others.ts";
import { Plans } from "./Plans.ts";
import { Rewriting } from "./Rewriting.ts";

class RemoveTicket extends UiHttpApi.CommandService<RemoveTicket>()("staff/RemoveTicket", {
  ...commands,
  group: "staffTickets",
  endpoint: "remove",
}) {}
class RemoveReply extends UiHttpApi.CommandService<RemoveReply>()("staff/RemoveReply", {
  ...commands,
  group: "staffTickets",
  endpoint: "removeReply",
}) {}

class WatchTicket extends UiHttpApi.CommandService<WatchTicket>()("staff/WatchTicket", {
  ...commands,
  group: "staffTickets",
  endpoint: "watch",
}) {}

class FindWaiting extends UiHttpApi.CommandService<FindWaiting>()("staff/FindWaiting", {
  ...commands,
  invalidates: () => [],
  group: "staffTickets",
  endpoint: "nextWaiting",
}) {}

const RemoveButton = Action.make("RemoveButton", TicketId, {
  command: RemoveTicket,
  args: (id) => ({ params: { id } }),
});
const RemoveReplyButton = Action.make("RemoveReplyButton", Schema.Struct({ id: TicketId, replyId: TicketReplyId }), {
  command: RemoveReply,
  args: (params) => ({ params }),
});

const WatchButton = Action.make("WatchButton", Schema.Struct({ id: TicketId, watches: Schema.Boolean }), {
  command: WatchTicket,
  args: ({ id, watches }) => ({ params: { id }, payload: { watches } }),
});

const Latest = Schema.NullOr(ActivityId);

const Message = UiSchema.TaggedEnum({
  /** What has happened up to this is known now, be it because they did it themselves. */
  Known: { latest: Latest },
  /** The same after something that stood in the address of the page. */
  Finished: { latest: Latest },
  Written: { latest: Latest, isNote: Schema.Boolean },
  /** The ticket with which to go on. */
  Found: { next: Schema.NullOr(TicketId) },
  Removed: {},
});

const { Ticket: address, Tickets: list } = Router.navigable(StaffRoute);

const latestOf = ({ events }: StaffTicketView) => events[0]?.id ?? null;

export const Talk = Html.component({
  name: "Talk",
  props: Schema.Struct({
    ticket: StaffTicketView,
    /** Whether it could not be loaded again. */
    isStale: Schema.Boolean,
    search: Schema.Struct({
      form: Schema.optionalKey(Schema.Literals(["requester", "plan"])),
      reply: Schema.optionalKey(TicketReplyId),
    }),
  }),
  /** The last thing that had happened when they began, or that they know of since. */
  model: Schema.Struct({ seen: Latest }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: choices,
})
  .make({
    init: ($) => ({ seen: latestOf($.props.ticket) }),
    update: {
      Known: (_, { latest }) => ({ seen: latest }),
      Finished: ($, { latest }) =>
        $.set({ seen: latest }).run(address.push({ params: { id: $.props.ticket.id } }).pipe(Command.asNoop)),
      Written: ($, { isNote, latest }) => {
        const then = isNote ? "stay" : ($.reads.visit.session?.afterAnswer ?? "stay");
        const known = $.set({ seen: latest });
        return then === "stay"
          ? known
          : then === "list"
            ? known.run(list.push().pipe(Command.asNoop))
            : known.run(
                FindWaiting.make({}).pipe(
                  Command.match({
                    onSuccess: (next) => Message.Found({ next }),
                    onFailure: () => Message.Found({ next: null }),
                  }),
                ),
              );
      },
      // If nothing waits any more, the list shows that.
      Found: ($, { next }) =>
        $.run((next === null ? list.push() : address.push({ params: { id: next } })).pipe(Command.asNoop)),
      Removed: ($) => $.run(list.push().pipe(Command.asNoop)),
    },
    view: (h, { seen }) => {
      const { texts, visit, words } = h.reads;
      const { ticket: own, tickets } = texts.support;
      const { common, vocabulary } = words.messages;
      const { isStale, search, ticket } = h.props;
      const { colleagues, departments, statuses } = h.queries;
      const { id, language, requester } = ticket;
      const asking = requester._tag === "Customer" ? (requester.contact ?? requester) : requester;
      const roles = { staff: own.staff, customer: own.customer, guest: own.guest };
      const isWatched = Array.some(ticket.watchers, (watcher) => watcher.id === visit.session?.id);
      const news = Array.filter(ticket.events, (event) => seen === null || event.id > seen);

      const voiceOf = ({ author, internal, name }: StaffReplyView): Voice => ({
        side: internal ? "note" : author === "staff" ? "own" : "other",
        name: name ?? roles[author],
        role: internal ? own.note : name === null ? null : roles[author],
      });

      const happened = ({ activity, actor, createdAt, id: event, name }: TicketEvent) =>
        h.li
          .key(event)
          .children(
            activityText(h.reads, activity),
            h.div
              .class("faint small")
              .children(name ?? vocabulary.actorKind[actor], " · ", Moment(h, words, createdAt)),
          );

      const below = (reply: StaffReplyView) =>
        search.reply === reply.id
          ? Rewriting(h, {
              props: { ticketId: id, reply },
              onEmit: { Rewritten: ({ latest }) => Message.Finished({ latest }) },
            })
          : h.div.children(
              reply.rating !== null &&
                h.p.class("small").children(common.conversation.stars(words.format.number(reply.rating))),
              h.div.class("row small").children(
                reply.editedAt !== null &&
                  h.span.class("faint").children(common.conversation.edited, " ", Moment(h, words, reply.editedAt)),
                h.a
                  .attr("href", StaffRoute.Ticket.href({ params: { id }, search: { reply: reply.id } }))
                  .children(common.edit),
                visit.may("support.delete") &&
                  RemoveReplyButton(h, {
                    key: reply.id,
                    props: {
                      subject: { id, replyId: reply.id },
                      label: common.remove,
                      look: "plain",
                      doubt: { question: own.removeReply, consequence: own.removeReplyConsequence },
                    },
                    onEmit: { Done: ({ result }) => Message.Known({ latest: result }) },
                  }),
              ),
            );

      return Page(h, {
        props: { title: ticket.subject },
        view: (page) =>
          h.section.class("stack").children(
            h.div
              .class("row-apart")
              .children(
                page.title(h.h1),
                h.div
                  .class("row")
                  .children(
                    ticket.priority === "high" && Badge(h, "bad", tickets.high),
                    ticket.pinned && Badge(h, "warn", tickets.pinned),
                    TicketBadge(h, words, ticket.status),
                  ),
              ),
            h.div.class("beside").children(
              h.div.class("stack").children(
                Conversation(h, words, ticket.replies, {
                  voice: voiceOf,
                  href: (file) => addressIn(visit.site, addresses.staffTickets.download({ params: { id: file } })),
                  below,
                }),
                isStale && h.p.class("notice notice-warn").attr("role", "status").children(common.conversation.stale),
                h.div.attr("role", "status").children(
                  Array.isReadonlyArrayNonEmpty(news) &&
                    h.div.class("notice notice-warn stack").children(
                      h.p(own.meanwhile),
                      h.ul(...Array.map(news, happened)),
                      h.div(
                        h.button
                          .class("button")
                          .attr("type", "button")
                          .on("click", Message.Known({ latest: latestOf(ticket) }))
                          .children(own.noticed),
                      ),
                    ),
                ),
                Composer(h, {
                  props: {
                    ticketId: id,
                    departmentId: ticket.departmentId,
                    requester: asking.name,
                    language,
                    seen,
                    replies: ticket.replies,
                  },
                  onEmit: { Written: ({ isNote, latest }) => Message.Written({ latest, isNote }) },
                }),
              ),
              h.aside.class("stack").children(
                h.section.class("card stack").children(
                  Facts(h, [
                    [
                      requester._tag === "Customer" ? own.customer : own.guest,
                      requester._tag === "Customer" ? CustomerLink(h, visit, requester) : requester.name,
                    ],
                    [own.contact, requester._tag === "Customer" ? (requester.contact?.name ?? null) : null],
                    [texts.support.newTicket.email, h.a.attr("href", `mailto:${asking.email}`).children(asking.email)],
                    [own.service, ticket.service === null ? null : ServiceLink(h, words, visit, ticket.service)],
                    [own.language, endonyms[language]],
                    [own.number, ticket.number],
                    [common.conversation.formerNumbers, words.format.list(ticket.formerNumbers)],
                    [own.opened, Moment(h, words, ticket.createdAt)],
                    [own.watchers, words.format.list(Array.map(ticket.watchers, ({ name }) => name))],
                  ]),
                  WatchButton(h, {
                    props: { subject: { id, watches: !isWatched }, label: isWatched ? own.unwatch : own.watch },
                  }),
                  !isWatched && h.p.class("faint small").children(own.watchHint),
                  search.form === "requester"
                    ? Moving(h, {
                        props: { ticketId: id, requester },
                        onEmit: { Moved: ({ latest }) => Message.Finished({ latest }) },
                      })
                    : visit.may("customers") &&
                        h.a
                          .attr("href", StaffRoute.Ticket.href({ params: { id }, search: { form: "requester" } }))
                          .children(own.move),
                ),
                Loaded(h, words, AsyncResult.all({ colleagues, departments, statuses }), (offered) =>
                  h.div.class("stack").children(
                    Filing(h, {
                      props: { ticket, seen, choices: offered },
                      onEmit: { Filed: ({ latest }) => Message.Known({ latest }) },
                    }),
                    Plans(h, {
                      props: { ticketId: id, plans: ticket.plans, choices: offered, isOpen: search.form === "plan" },
                      onEmit: {
                        Planned: ({ latest }) => Message.Finished({ latest }),
                        Dropped: ({ latest }) => Message.Known({ latest }),
                      },
                    }),
                  ),
                ),
                ticket.opinion !== null &&
                  h.section.class("card stack").children(
                    h.h2(own.opinion),
                    Facts(
                      h,
                      Array.map(ticket.opinion.scores, ({ name, score }) => [
                        name,
                        score === null ? null : common.conversation.stars(words.format.number(score)),
                      ]),
                    ),
                    Unlinked(h, ticket.opinion.comment),
                  ),
                requester._tag === "Customer" && Holdings(h, { props: { customerId: requester.id } }),
                requester._tag === "Customer" && Others(h, { props: { customerId: requester.id, ticketId: id } }),
                h.section.class("card stack").children(
                  h.h2(own.more),
                  ticket.replies.length > 1 &&
                    h.a.attr("href", StaffRoute.SplitTicket.href({ params: { id } })).children(own.split),
                  visit.may("support.delete") &&
                    RemoveButton(h, {
                      props: {
                        subject: id,
                        label: own.remove,
                        look: "bad",
                        doubt: { question: own.removeQuestion, consequence: own.removeConsequence },
                      },
                      onEmit: { Done: () => Message.Removed() },
                    }),
                  h.details.children(
                    h.summary(own.history),
                    h.ul.class("brief").children(...Array.map(ticket.events, happened)),
                  ),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([choicesLayer, RemoveTicket.layer, RemoveReply.layer, WatchTicket.layer, FindWaiting.layer]));
