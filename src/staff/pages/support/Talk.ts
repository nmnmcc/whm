/**
 * What staff see of a ticket. If others have written while they did, what was
 * said stands beside what was not sent.
 */
import { Array, DateTime, Option, pipe, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { Button, DownloadButton, LinkButton } from "#components/Button";
import { Conversation, type Voice } from "#components/Conversation";
import { Doubting } from "#components/Doubt";
import { explain, Failure } from "#components/Failure";
import { Front } from "#components/Front";
import { GoingOn, goneTo } from "#components/GoingOn";
import { Icon } from "#components/Icon";
import { Loaded } from "#components/Loaded";
import { Log } from "#components/Log";
import { Page } from "#components/Page";
import { Around } from "#components/Place";
import { Prose, Unlinked } from "#components/Prose";
import { Beside, Detail, Figures, Part } from "#components/Record";
import { Rights } from "#components/Rights";
import { Facts, Moment, Status } from "#components/Show";
import { TicketBadge } from "#components/Status";
import { told } from "#components/Toasts";
import { undoable, undone } from "#components/Undo";
import * as Wish from "#components/Wish";
import { Words } from "#components/Words";
import { Drafts, Sending, Unsent } from "#domain/Drafts";
import { ActivityId, TicketId, TicketReplyId } from "#domain/Ids";
import { addressIn } from "#domain/Site";
import {
  isLatestFirst,
  type StaffReplyView,
  StaffTicketView,
  TicketEdit,
  type TicketEvent,
  type TicketFiling,
} from "#domain/Support";
import { activityText } from "#localization/ActivityText";

import * as Answering from "../../Answering.ts";
import { addresses, commands } from "../../Client.ts";
import { CustomerLink, ServiceLink } from "../../Links.ts";
import { NotesAbout } from "../../NotesAbout.ts";
import { StaffRoute, TicketForm } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Billing } from "./Billing.ts";
import { ClosedCourse, ClosedFigures, closerOf } from "./Closed.ts";
import { Composer, Composition, spoken } from "./Composer.ts";
import { Describing } from "./Describing.ts";
import { type Choices, choices, choicesLayer, DueBy, isSeenBy, latestOf } from "./Desk.ts";
import { EditTicket, Filing, filingOf } from "./Filing.ts";
import { HandingOver } from "./HandingOver.ts";
import { HeldMail } from "./HeldMail.ts";
import { Merging } from "./Merging.ts";
import { MessageMenu } from "./MessageMenu.ts";
import { Online } from "./Online.ts";
import { People } from "./People.ts";
import { Planning, Plans } from "./Plans.ts";
import { Redacting } from "./Redacting.ts";
import { Related } from "./Related.ts";
import { TicketCustomer } from "./TicketCustomer.ts";
import { Filling, hasFields, TicketFields } from "./TicketFields.ts";
import { TicketMenu } from "./TicketMenu.ts";

class FindWaiting extends UiHttpApi.CommandService<FindWaiting>()("staff/FindWaiting", {
  ...commands,
  invalidates: () => [],
  group: "staffTickets",
  endpoint: "nextWaiting",
}) {}

const Message = UiSchema.TaggedEnum({
  Changed: { filing: TicketEdit },
  /** The question whether to give the ticket away is answered. */
  Kept: {},
  Given: {},
  Filed: {},
  Failed: { filing: TicketEdit, before: TicketEdit, failure: Failure },
  TookBack: {},
  /** What was in front of the page is done. */
  Finished: {},
  /** Somebody else takes care of it now, perhaps in another department. */
  HandedOver: { isAway: Schema.Boolean },
  Written: { isNote: Schema.Boolean },
  /** An answer has come back unsent. */
  CameBack: { ticketId: TicketId, unsent: Unsent },
  /** One was refused, as something has happened since they knew this of the ticket. */
  Overtaken: { seen: Schema.NullOr(ActivityId) },
  /** What was not sent is thrown away. */
  Discarded: {},
  Recalled: { sending: Sending },
  /** The ticket with which to go on. */
  Found: { next: Schema.NullOr(TicketId) },
  Removed: {},
});

const { Ticket: address } = Router.navigable(StaffRoute);

export const Talk = Html.component({
  name: "Talk",
  props: Schema.Struct({
    ticket: StaffTicketView,
    drafts: Drafts,
    /** Whether it could not be loaded again. */
    isStale: Schema.Boolean,
    search: Schema.Struct({ form: Schema.optionalKey(TicketForm), reply: Schema.optionalKey(TicketReplyId) }),
  }),
  model: Schema.Struct({
    /** Why what they have written was not sent, and since when others have been faster. */
    unsent: Schema.NullOr(Unsent),
    /** What was changed about how it is filed. */
    wish: Wish.Wish(TicketEdit),
    /** The change that takes the ticket out of sight, and is asked for once more. */
    asked: Schema.NullOr(TicketEdit),
    /** Whether they do not see it any more, so that nothing of it is kept. */
    isGone: Schema.Boolean,
  }),
  message: Message,
  reads: {
    around: Around,
    words: Words,
    texts: Texts,
    visit: Visit,
    rights: Rights,
    going: GoingOn,
    answering: {
      provider: Answering.Answering,
      report: (_, { drafts, ticket }) => ({ ticketId: ticket.id, sending: drafts.sending }),
      onChange: ({ returned }) =>
        returned === null || returned.unsent === null
          ? undefined
          : Message.CameBack({ ticketId: returned.ticketId, unsent: returned.unsent }),
    },
  },
  queries: choices,
})
  .make({
    init: ($) => ({
      unsent: $.props.drafts.own?.unsent ?? null,
      wish: Wish.none,
      asked: null,
      isGone: false,
    }),
    update: ($, message) => {
      const { model } = $;
      const { ticket } = $.props;
      const { wish } = model;
      const { around, going, visit, words } = $.reads;
      const { id } = ticket;
      const filed = Wish.shown(filingOf(ticket), wish, going);
      /** The next ticket of the list that this one stands beside, or the list. */
      const away = goneTo(around.beside?.next ?? StaffRoute.Tickets.href());

      /** Whether somebody who files it like that sees it no more, as neither it nor its department is theirs. */
      const isAway = ({ assigneeId, departmentId }: TicketFiling) =>
        assigneeId !== visit.session?.id &&
        !isSeenBy(
          visit.session,
          Option.getOrElse(AsyncResult.value($.queries.departments), () => []),
          departmentId,
        );
      const file = (filing: TicketEdit, canBeTakenBack: boolean) => {
        const change = { params: { id }, payload: { ...filing, seen: latestOf(ticket) } };
        const next = Wish.wished(filingOf(ticket), wish, going, filing);
        const { before } = next;
        return $.set({ ...model, asked: null, wish: { ...next, before: canBeTakenBack ? before : null } }).run(
          EditTicket.make(change).pipe(
            Command.match({
              onSuccess: () => Message.Filed(),
              onFailure: (failure) => Message.Failed({ filing, before, failure }),
            }),
          ),
        );
      };
      const landed = { ...model, wish: Wish.granted(wish, going) };

      return Message.match(message, {
        Changed: ({ filing }) => (isAway({ ...filed, ...filing }) ? { ...model, asked: filing } : file(filing, true)),
        Kept: () => ({ ...model, asked: null }),
        Given: () => (model.asked === null ? model : file(model.asked, false)),
        Filed: () =>
          isAway(filed)
            ? $.set({ ...landed, isGone: true })
                .send(GoingOn, away)
                .send(ToastProvider, told(words.messages.common.saved))
            : $.set(landed).send(
                ToastProvider,
                wish.before === null ? told(words.messages.common.undone) : undoable(words, id),
              ),
        Failed: ({ before, failure, filing }) =>
          $.set({ ...model, wish: Wish.refused(wish, going, filing, before) }).send(
            ToastProvider,
            told(explain(failure, words)),
          ),
        TookBack: () => (wish.before === null ? model : file(wish.before, false)),
        Finished: () => $.run(address.push({ params: { id } }).pipe(Command.asNoop)),
        HandedOver: ({ isAway: isElsewhere }) =>
          isElsewhere
            ? $.set({ ...model, isGone: true }).send(GoingOn, away)
            : $.send(GoingOn, goneTo(StaffRoute.Ticket.href({ params: { id } }))),
        CameBack: ({ ticketId, unsent }) => (ticketId === id ? { ...model, unsent } : model),
        Overtaken: ({ seen }) => ({
          ...model,
          unsent: {
            rule: "ticket_changed" as const,
            since: pipe(
              Array.findFirst(ticket.events, (event) => event.id === seen),
              Option.match({ onNone: () => ticket.createdAt, onSome: ({ createdAt }) => createdAt }),
            ),
          },
        }),
        Discarded: () => ({ ...model, unsent: null }),
        Recalled: ({ sending }) => $.send(Answering.Answering, Answering.TookBack({ ticketId: id, sending })),
        Written: ({ isNote }) => {
          const known = { ...model, unsent: null };
          // Beside a list, whoever has answered goes on in that list.
          const then = isNote || around.beside !== null ? "stay" : (visit.session?.afterAnswer ?? "stay");
          return then === "stay"
            ? known
            : then === "list"
              ? $.set(known).send(GoingOn, away)
              : $.set(known).run(
                  FindWaiting.make({}).pipe(
                    Command.match({
                      onSuccess: (next) => Message.Found({ next }),
                      onFailure: () => Message.Found({ next: null }),
                    }),
                  ),
                );
        },
        // If nothing waits any more, the list shows that.
        Found: ({ next }) =>
          next === null ? $.send(GoingOn, away) : $.run(address.push({ params: { id: next } }).pipe(Command.asNoop)),
        Removed: () => ({ ...model, isGone: true }),
      });
    },
    subscriptions: ({ props }) => [undone(props.ticket.id, () => Message.TookBack())],
    view: (h, { asked, isGone, unsent, wish }) => {
      const { answering, around, going, rights, texts, visit, words } = h.reads;
      const { beside } = around;
      const { composer, plans, ticket: own, tickets } = texts.support;
      const { common, vocabulary } = words.messages;
      const { drafts, isStale, search, ticket } = h.props;
      const { colleagues, departments, placeholders, statuses } = h.queries;
      const { id, requester } = ticket;
      const seen = latestOf(ticket);
      const sending = answering.sent?.ticketId === id ? answering.sent.sending : drafts.sending;
      const asking = requester._tag === "Customer" ? (requester.contact ?? requester) : requester;
      const roles = { staff: own.staff, customer: own.customer, guest: own.guest };
      const filed = filingOf(ticket);
      const filing = Wish.shown(
        // It says already what it is in a moment.
        sending === null
          ? filed
          : { ...filed, assigneeId: sending.assigneeId, status: sending.status ?? ticket.status.id },
        wish,
        going,
      );

      const voiceOf = ({ author, held, internal, name }: StaffReplyView): Voice => ({
        side: internal || held ? "note" : author === "staff" ? "staff" : "requester",
        name: name ?? roles[author],
        role: internal ? own.note : held ? own.held.role : name === null ? null : roles[author],
      });

      const lineOf = ({ activity, actor, createdAt, id: event, name }: TicketEvent) => ({
        key: event,
        when: words.format.instant(createdAt),
        who: name ?? vocabulary.actorKind[actor],
        what: activityText(h.reads.words, activity),
      });
      const since = <A extends { readonly createdAt: DateTime.Utc }>(all: ReadonlyArray<A>): ReadonlyArray<A> =>
        unsent === null ? [] : Array.filter(all, ({ createdAt }) => DateTime.isGreaterThan(createdAt, unsent.since));
      const said = since(ticket.replies);
      const done = Array.filter(
        since(ticket.events),
        ({ activity, isOwn }) => !isOwn && activity._tag !== "TicketReplied" && activity._tag !== "TicketNoted",
      );

      const below = (reply: StaffReplyView) =>
        h.div
          .class("stack")
          .children(
            reply.isUseful !== null && h.p.class("small").children(reply.isUseful ? own.useful : own.useless),
            reply.editedAt !== null &&
              h.p.class("faint small").children(common.conversation.edited, " ", Moment(h, words, reply.editedAt)),
            reply.held &&
              HeldMail(h, { key: reply.id, props: { mail: { id, reply: reply.id }, sender: reply.sender } }),
          );

      const change = (label: string, next: TicketEdit) =>
        rights.may() && Button(h, { label, onPress: Message.Changed({ filing: next }) });

      const status = Option.getOrElse(
        Array.findFirst(
          Option.getOrElse(AsyncResult.value(statuses), () => []),
          (one) => one.id === filing.status,
        ),
        () => ticket.status,
      );

      const offers = AsyncResult.all({ colleagues, departments, statuses, placeholders });
      const finished = () => Message.Finished();
      /** The form in front of the page that the address names. */
      const front = (offered: Choices) => {
        const { form } = search;
        if (form === "description") {
          return {
            title: own.describe,
            form: Describing(h, {
              props: { ticketId: id, subject: ticket.subject },
              onEmit: { Described: finished },
            }),
          };
        }
        if (form === "fields") {
          return {
            title: own.fields,
            form: Filling(h, { props: { ticketId: id, fields: ticket.fields, seen }, onEmit: { Filled: finished } }),
          };
        }
        if (form === "hand") {
          return {
            title: own.give.question,
            form: HandingOver(h, {
              props: { ticket, seen, departments: offered.departments },
              onEmit: { HandedOver: ({ isAway }) => Message.HandedOver({ isAway }) },
            }),
          };
        }
        if (form === "people") {
          return {
            title: texts.support.people.title,
            form: People(h, {
              props: { ticket, seen, colleagues: offered.colleagues },
              onEmit: { Involved: finished },
            }),
          };
        }
        if (form === "merge") {
          return {
            title: texts.support.merging.title,
            form: Merging(h, { props: { ticket } }),
          };
        }
        if (form === "plan") {
          return {
            title: plans.add,
            form: Planning(h, {
              props: { ticketId: id, departmentId: ticket.departmentId, choices: offered },
              onEmit: { Planned: finished },
            }),
          };
        }
        return form === "bill" && requester._tag === "Customer"
          ? {
              title: texts.titles.NewBillable,
              form: Billing(h, {
                props: { ticketId: id, email: requester.email },
                onEmit: { Billed: finished },
              }),
            }
          : { title: null, form: null };
      };
      const fronts = (offered: Choices) => {
        const { form, title } = front(offered);
        return Front(h, { key: "form", props: { name: "form", title }, slots: { form } });
      };
      const redactedIn = Option.getOrUndefined(Array.findFirst(ticket.replies, (reply) => reply.id === search.reply));

      const asksToGive = Doubting(h, words, {
        doubt: { question: own.give.question, consequence: own.give.consequence },
        isBad: true,
        isOpen: asked !== null,
        label: own.give.label,
        onClosed: Message.Kept(),
        onConfirmed: Message.Given(),
      });

      const log = Part(h, { title: own.history }, Log(h, Array.map(ticket.events, lineOf)));

      const customerId = requester._tag === "Customer" ? requester.id : null;
      const isClosed = ticket.status.id === "closed";
      const closer = isClosed ? closerOf(ticket) : null;
      const opinion =
        ticket.opinion !== null &&
        Part(
          h,
          { title: own.opinion },
          Facts(h, [
            ...Array.map(
              ticket.opinion.scores,
              ({ name, score }) => [name, score === null ? null : vocabulary.rating[score]] as const,
            ),
            [own.ratedAt, ticket.ratedAt === null ? null : Moment(h, words, ticket.ratedAt)],
          ]),
          Unlinked(h, ticket.opinion.comment),
        );
      const aside = [
        Online(h, { props: { ticketId: id, others: drafts.others } }),
        Loaded(h, words, offers, (offered) =>
          h.div.class("stack stack-l").children(
            Filing(h, {
              props: { filing, assignee: ticket.assignee, customerId, choices: offered, isBrief: beside !== null },
              onEmit: { Changed: ({ filing: next }) => Message.Changed({ filing: next }) },
            }),
            beside === null &&
              hasFields(ticket) &&
              TicketFields(h, { props: Struct.pick(ticket, ["id", "fields", "keptFields"]) }),
          ),
        ),
        requester._tag === "Customer" &&
          TicketCustomer(h, {
            props: {
              customer: Struct.pick(requester, ["id", "name", "group"]),
              contact: requester.contact?.name ?? null,
              email: asking.email,
              userId: ticket.userId,
              ticketId: id,
              isBrief: beside !== null,
            },
          }),
      ] as const;
      const further = [
        Loaded(h, words, offers, (offered) =>
          Plans(h, { props: { ticketId: id, plans: ticket.plans, choices: offered } }),
        ),
        Related(h, { props: { ticketId: id, customerId, ...Struct.pick(ticket, ["fees", "invoices"]) } }),
        NotesAbout(h, { props: { about: { _tag: "Ticket", id } } }),
        !isClosed && opinion,
        (Array.isReadonlyArrayNonEmpty(ticket.formerNumbers) ||
          Array.isReadonlyArrayNonEmpty(ticket.watchers) ||
          closer !== null) &&
          Part(
            h,
            { title: own.about },
            Facts(h, [
              [common.conversation.formerNumbers, words.format.list(ticket.formerNumbers)],
              [own.watchers, words.format.list(Array.map(ticket.watchers, ({ name }) => name))],
              [own.closer, closer],
            ]),
          ),
      ] as const;

      const conversation = (replies: ReadonlyArray<StaffReplyView>) =>
        Conversation(h, words, replies, {
          voice: voiceOf,
          href: (file) => addressIn(visit.site, addresses.staffTickets.download({ params: { id: file } })),
          actions: (reply) =>
            MessageMenu(h, {
              key: reply.id,
              props: {
                ticketId: id,
                reply,
                label: own.ofMessage(voiceOf(reply).name),
                isOnly: ticket.replies.length === 1,
              },
            }),
          below,
        });
      /** An answer that goes out in a moment stands where it will. */
      const onItsWay =
        sending !== null &&
        h.div
          .class("message", sending.internal ? "message-note" : "message-staff")
          .children(
            h.div
              .class("row-apart")
              .children(
                h.strong(visit.session?.name),
                rights.may() && Button(h, { label: common.undo, look: "text", onPress: Message.Recalled({ sending }) }),
              ),
            Prose(h, sending.message),
          );
      const isFirst = isLatestFirst(ticket.replies);

      const composed = {
        ticket,
        departmentId: filing.departmentId,
        draft: drafts.own,
        left: answering.left,
        returned: answering.returned,
        isBehind: unsent !== null,
      };

      const talk = [
        h.div
          .class("talk stack")
          .attrs({ role: "group", "aria-label": common.conversation.label })
          .children(
            ...(unsent === null
              ? [isFirst && onItsWay, conversation(ticket.replies), !isFirst && onItsWay]
              : [
                  Array.isReadonlyArrayNonEmpty(said) && Part(h, { title: composer.newMessages }, conversation(said)),
                  Array.isReadonlyArrayNonEmpty(done) &&
                    Part(h, { title: composer.changes }, Log(h, Array.map(done, lineOf))),
                ]),
          ),
        isStale && h.p.class("notice notice-warn").attr("role", "status").children(common.conversation.stale),
        !isGone &&
          rights.may() &&
          Composition(h, {
            props: composed,
            onEmit: {
              Written: ({ isNote }) => Message.Written({ isNote }),
              Overtaken: ({ seen: known }) => Message.Overtaken({ seen: known }),
              Discarded: () => Message.Discarded(),
            },
            view: () => Composer(h, { props: composed }),
          }),
      ] as const;
      const last = Array.reduce(said, unsent?.since ?? ticket.createdAt, (latest, { createdAt }) =>
        DateTime.isGreaterThan(createdAt, latest) ? createdAt : latest,
      );
      const notice =
        unsent !== null &&
        h.div
          .class("notice notice-warn")
          .attr("role", "status")
          .children(
            Icon(h, "warning"),
            Array.isReadonlyArrayNonEmpty(said)
              ? h.span(composer.overtaken(spoken(words, last)))
              : h.div.children(h.strong(composer.unsent), h.div(words.messages.rule[unsent.rule])),
          );

      /** All that there is to it. */
      const whole = <T extends View.Children<typeof Message.Type>[number]>(title: T) =>
        Detail(
          h,
          {
            title,
            state: h.div
              .class("row")
              .children(
                TicketBadge(h, words, status),
                filing.priority === "high" && Status(h, "bad", tickets.high),
                filing.pinned && Status(h, "warn", tickets.pinned),
                ...Array.map(answering.present, ({ id: colleague, name, writes }) =>
                  writes === null
                    ? null
                    : h.span.key(colleague).children(Status(h, "info", texts.support.online.isWriting(name))),
                ),
                h.span.class("faint number").children(ticket.number),
              ),
            actions: [
              status.id !== "closed" &&
                rights.may() &&
                LinkButton(h, {
                  label: own.give.label,
                  href: StaffRoute.Ticket.href({ params: { id }, search: { form: "hand" } }),
                }),
              status.meaning === "done"
                ? change(own.reopen, { status: "open" })
                : change(own.close, { status: "closed" }),
              status.id === "closed" &&
                DownloadButton(h, visit.site, {
                  label: texts.billing.pdf,
                  path: addresses.staffTickets.document({ params: { id } }),
                }),
              TicketMenu(h, { props: { ticket }, onEmit: { Removed: () => Message.Removed() } }),
            ],
            timeline: status.id === "closed" && ClosedCourse(h, { texts, words }, ticket),
            figures:
              status.id === "closed"
                ? ClosedFigures(h, { texts, words }, visit, ticket)
                : Figures(h, [
                    requester._tag === "Customer"
                      ? [texts.titles.Customer, CustomerLink(h, words, visit, requester)]
                      : [own.guest, requester.name],
                    [
                      texts.support.newTicket.email,
                      requester._tag === "Guest"
                        ? h.a.attr("href", `mailto:${requester.email}`).children(requester.email)
                        : null,
                    ],
                    [own.answerBy, ticket.dueAt === null ? null : DueBy(h, words, ticket.dueAt)],
                    [own.opened, Moment(h, words, ticket.createdAt)],
                    [own.source, own.sources[ticket.source]],
                    [own.service, ticket.service === null ? null : ServiceLink(h, words, visit, ticket.service)],
                  ]),
            notices: [notice],
            // What the help was worth is what there is to know once it is over.
            aside: unsent === null ? [isClosed && opinion, ...aside, ...further] : [],
          },
          ...talk,
          unsent === null && log,
        );
      /** Beside a list, what somebody needs who answers one after the other. The way to all else is there too. */
      const brief = <T extends View.Children<typeof Message.Type>[number]>(
        title: T,
        open: { readonly label: string; readonly href: string },
      ) =>
        h.article
          .class("stack stack-l")
          .children(
            h.header
              .class("card stack stack-s")
              .children(
                h.div
                  .class("row-apart")
                  .children(
                    h.span.class("faint small").children(ticket.number),
                    h.a.attr("href", open.href).children(open.label),
                  ),
                title,
                ticket.dueAt !== null &&
                  h.p
                    .class("row")
                    .children(h.span.class("faint small").children(tickets.dueAt), DueBy(h, words, ticket.dueAt)),
              ),
            notice,
            Beside(h, unsent === null ? aside : [], ...talk),
          );

      return Page(h, {
        props: { title: ticket.subject },
        view: (page) =>
          h.div.class("as-is", unsent !== null && "overtaken").children(
            beside === null ? whole(page.title(h.h1)) : brief(page.title(h.h1), beside.open),
            asksToGive,
            Option.match(AsyncResult.value(offers), { onNone: () => null, onSome: fronts }),
            Front(h, {
              key: "reply",
              props: { name: "reply", title: redactedIn === undefined ? null : own.redact },
              slots: {
                form:
                  redactedIn === undefined
                    ? null
                    : Redacting(h, {
                        props: { ticketId: id, replies: ticket.replies, first: redactedIn },
                        onEmit: { Redacted: finished },
                      }),
              },
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([choicesLayer, EditTicket.layer, FindWaiting.layer]));
