/**
 * What staff see of a ticket. It knows what had happened to the ticket when
 * they began to work on it, and tells them what others have done since.
 */
import { Button, LinkButton } from "@nmnmcc/material/Button";
import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Conversation, type Voice } from "#components/Conversation";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Unlinked } from "#components/Prose";
import { Head } from "#components/Record";
import { Badge, Facts, Moment } from "#components/Show";
import { TicketBadge } from "#components/Status";
import { Unfold } from "#components/Unfold";
import { Words } from "#components/Words";
import { ActivityId, TicketId, TicketReplyId } from "#domain/Ids";
import { endonyms } from "#domain/Language";
import { addressIn } from "#domain/Site";
import { type StaffReplyView, StaffTicketView, type TicketEdit, type TicketEvent } from "#domain/Support";

import { addresses, commands } from "../../Client.ts";
import { CustomerLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { StickyNotes } from "../customers/StickyNotes.ts";
import { activityText } from "../logs/ActivityText.ts";
import { ProjectsOf } from "../projects/ProjectsOf.ts";
import { Billing } from "./Billing.ts";
import { Composer } from "./Composer.ts";
import { type Choices, choices, choicesLayer } from "./Desk.ts";
import { ChangeButton, EditTicket, Filing, filingOf } from "./Filing.ts";
import { HeldMail } from "./HeldMail.ts";
import { Holdings } from "./Holdings.ts";
import { Moving } from "./Moving.ts";
import { Others } from "./Others.ts";
import { Planning, Plans } from "./Plans.ts";
import { Rewriting } from "./Rewriting.ts";
import { TicketFields } from "./TicketFields.ts";
import { TicketMenu } from "./TicketMenu.ts";

class RemoveReply extends UiHttpApi.CommandService<RemoveReply>()("staff/RemoveReply", {
  ...commands,
  group: "staffTickets",
  endpoint: "removeReply",
}) {}

class FindWaiting extends UiHttpApi.CommandService<FindWaiting>()("staff/FindWaiting", {
  ...commands,
  invalidates: () => [],
  group: "staffTickets",
  endpoint: "nextWaiting",
}) {}

const RemoveReplyButton = Action.make("RemoveReplyButton", Schema.Struct({ id: TicketId, replyId: TicketReplyId }), {
  command: RemoveReply,
  args: (params) => ({ params }),
});

const Latest = Schema.NullOr(ActivityId);

const Message = UiSchema.TaggedEnum({
  /** What has happened up to this is known now, be it because they did it themselves. */
  Known: { latest: Latest },
  /** The same after something that stood in the address of the page. */
  Finished: { latest: Latest },
  Noticed: {},
  Written: { latest: Latest, isNote: Schema.Boolean },
  /** The ticket with which to go on. */
  Found: { next: Schema.NullOr(TicketId) },
  Removed: {},
});

const { Ticket: address, Tickets: list } = Router.navigable(StaffRoute);

const knowing = ({ result }: { readonly result: typeof Latest.Type }) => Message.Known({ latest: result });

const latestOf = ({ events }: StaffTicketView) => events[0]?.id ?? null;

export const Talk = Html.component({
  name: "Talk",
  props: Schema.Struct({
    ticket: StaffTicketView,
    /** Whether it could not be loaded again. */
    isStale: Schema.Boolean,
    search: Schema.Struct({
      form: Schema.optionalKey(Schema.Literals(["requester", "plan", "bill"])),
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
      Noticed: ($) => ({ seen: latestOf($.props.ticket) }),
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
      const { plans, ticket: own, tickets } = texts.support;
      const { common, vocabulary } = words.messages;
      const { isStale, search, ticket } = h.props;
      const { colleagues, departments, placeholders, statuses } = h.queries;
      const { id, language, requester } = ticket;
      const asking = requester._tag === "Customer" ? (requester.contact ?? requester) : requester;
      const roles = { staff: own.staff, customer: own.customer, guest: own.guest };
      const news = Array.filter(ticket.events, (event) => seen === null || event.id > seen);

      const voiceOf = ({ author, held, internal, name }: StaffReplyView): Voice => ({
        side: internal || held ? "note" : author === "staff" ? "own" : "other",
        name: name ?? roles[author],
        role: internal ? own.note : held ? own.held.role : name === null ? null : roles[author],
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
          : h.div.class("stack").children(
              reply.rating !== null &&
                h.p.class("small").children(common.conversation.stars(words.format.number(reply.rating))),
              h.div.class("row small").children(
                reply.editedAt !== null &&
                  h.span.class("faint").children(common.conversation.edited, " ", Moment(h, words, reply.editedAt)),
                reply.mail !== null &&
                  visit.sees("IncomingMails") &&
                  h.a.attr("href", StaffRoute.IncomingMails.href({ search: { open: reply.mail } })).children(own.whole),
                !reply.held &&
                  LinkButton(h, {
                    label: common.edit,
                    color: "text",
                    size: "extraSmall",
                    href: StaffRoute.Ticket.href({ params: { id }, search: { reply: reply.id } }),
                  }),
                !reply.held &&
                  ticket.replies.length > 1 &&
                  LinkButton(h, {
                    label: own.splitHere,
                    color: "text",
                    size: "extraSmall",
                    href: StaffRoute.SplitTicket.href({ params: { id }, search: { reply: reply.id } }),
                  }),
                !reply.held &&
                  visit.may("support.delete") &&
                  RemoveReplyButton(h, {
                    key: reply.id,
                    props: {
                      subject: { id, replyId: reply.id },
                      label: common.remove,
                      look: "plain",
                      doubt: { question: own.removeReply, consequence: own.removeReplyConsequence },
                    },
                    onEmit: { Done: knowing },
                  }),
              ),
              reply.held &&
                HeldMail(h, {
                  props: { mail: { id, reply: reply.id }, sender: reply.sender },
                  onEmit: { Decided: ({ latest }) => Message.Known({ latest }) },
                }),
            );

      const change = (key: string, label: string, filing: Partial<TicketEdit>) =>
        ChangeButton(h, {
          key,
          props: { subject: { id, seen, filing: { ...filingOf(ticket), ...filing } }, label },
          onEmit: { Done: knowing },
        });

      const head = <T extends View.Content<typeof Message.Type>>(title: T) =>
        Head(h, {
          title,
          state: h.div
            .class("row")
            .children(
              TicketBadge(h, words, ticket.status),
              ticket.priority === "high" && Badge(h, "bad", tickets.high),
              ticket.pinned && Badge(h, "warn", tickets.pinned),
            ),
          about: requester._tag === "Customer" ? CustomerLink(h, words, visit, requester) : requester.name,
          actions: [
            visit.session !== null &&
              ticket.assignee?.id !== visit.session.id &&
              change("take", own.take, { assigneeId: visit.session.id }),
            ticket.status.meaning !== "done" && change("close", own.close, { status: "closed" }),
            TicketMenu(h, { props: { ticket }, onEmit: { Removed: () => Message.Removed() } }),
          ],
        });

      const forms = (offered: Choices) =>
        Front(h, {
          props: {
            name: "form",
            title:
              search.form === "requester"
                ? own.move
                : search.form === "plan"
                  ? plans.add
                  : search.form === "bill" && requester._tag === "Customer"
                    ? texts.support.billing.title
                    : null,
          },
          slots: {
            form:
              search.form === "requester"
                ? Moving(h, {
                    props: { ticketId: id, requester },
                    onEmit: { Moved: ({ latest }) => Message.Finished({ latest }) },
                  })
                : search.form === "plan"
                  ? Planning(h, {
                      props: { ticketId: id, departmentId: ticket.departmentId, choices: offered },
                      onEmit: { Planned: ({ latest }) => Message.Finished({ latest }) },
                    })
                  : search.form === "bill" && requester._tag === "Customer"
                    ? Billing(h, {
                        props: { ticketId: id, customerId: requester.id },
                        onEmit: { Billed: ({ latest }) => Message.Finished({ latest }) },
                      })
                    : null,
          },
        });

      const aside = () =>
        h.aside.class("stack").children(
          h.section.class("card").children(
            Facts(h, [
              [own.contact, requester._tag === "Customer" ? (requester.contact?.name ?? null) : null],
              [texts.support.newTicket.email, h.a.attr("href", `mailto:${asking.email}`).children(asking.email)],
              [own.service, ticket.service === null ? null : ServiceLink(h, words, visit, ticket.service)],
              [own.language, endonyms[language]],
              [own.number, ticket.number],
              [common.conversation.formerNumbers, words.format.list(ticket.formerNumbers)],
              [own.opened, Moment(h, words, ticket.createdAt)],
              [own.watchers, words.format.list(Array.map(ticket.watchers, ({ name }) => name))],
            ]),
          ),
          (Array.isReadonlyArrayNonEmpty(ticket.fields) || Array.isReadonlyArrayNonEmpty(ticket.keptFields)) &&
            TicketFields(h, {
              props: { ticket, seen },
              onEmit: { Filled: ({ latest }) => Message.Known({ latest }) },
            }),
          Loaded(h, words, AsyncResult.all({ colleagues, departments, statuses, placeholders }), (offered) =>
            h.div.class("stack").children(
              Filing(h, {
                props: { ticket, seen, choices: offered },
                onEmit: { Filed: ({ latest }) => Message.Known({ latest }) },
              }),
              Plans(h, {
                props: { ticketId: id, plans: ticket.plans, choices: offered },
                onEmit: { Dropped: ({ latest }) => Message.Known({ latest }) },
              }),
              forms(offered),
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
          ProjectsOf(h, {
            props: {
              of: { _tag: "Ticket", ticketId: id, customerId: requester._tag === "Customer" ? requester.id : null },
            },
          }),
          h.section
            .class("card")
            .children(Unfold(h, own.history, h.ul.class("brief").children(...Array.map(ticket.events, happened)))),
        );

      return Page(h, {
        props: { title: ticket.subject },
        view: (page) =>
          h.article.class("stack stack-l").children(
            head(page.title(h.h1)),
            requester._tag === "Customer" && StickyNotes(h, { props: { customerId: requester.id } }),
            h.div.class("beside").children(
              h.div.class("stack").children(
                Conversation(h, words, ticket.replies, {
                  voice: voiceOf,
                  href: (file) => addressIn(visit.site, addresses.staffTickets.download({ params: { id: file } })),
                  below,
                }),
                isStale && h.p.class("notice notice-warn").attr("role", "status").children(common.conversation.stale),
                h.div
                  .attr("role", "status")
                  .children(
                    Array.isReadonlyArrayNonEmpty(news) &&
                      h.div
                        .class("notice notice-warn stack")
                        .children(
                          h.p(own.meanwhile),
                          h.ul(...Array.map(news, happened)),
                          Button(h, { label: own.noticed, color: "outlined", onPress: Message.Noticed() }),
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
              aside(),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([choicesLayer, EditTicket.layer, RemoveReply.layer, FindWaiting.layer]));
