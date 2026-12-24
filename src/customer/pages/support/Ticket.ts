/** A ticket with its messages, for the customer who wrote it, or for a guest who comes with the key from a link. */
import { Array, DateTime, Duration, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Conversation, type Voice } from "#components/Conversation";
import * as Fields from "#components/Fields";
import { Enclosures, Files, packing } from "#components/Files";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Lines } from "#components/Lines";
import { isNowhere, LoadedPage } from "#components/Loaded";
import { Log } from "#components/Log";
import { Page } from "#components/Page";
import { Detail, Figures, Part } from "#components/Record";
import { Moment } from "#components/Show";
import { FeeBadge, OwnTicketBadge } from "#components/Status";
import { keptOf, Unsent } from "#components/Unsent";
import { Words } from "#components/Words";
import { quotesIn } from "#components/Writing";
import { mayAccess } from "#domain/Access";
import type { AttachmentId, TicketFeeId } from "#domain/Ids";
import { addressIn } from "#domain/Site";
import {
  isLatestFirst,
  ReplyInput,
  type ReplyView,
  TicketNumber,
  TicketStep,
  type TicketView,
  turnOf,
} from "#domain/Support";

import { addresses, commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Copies } from "./Copies.ts";
import { Fee } from "./Fee.ts";
import { LostTicket } from "./LostTicket.ts";
import { Offered, placesIn } from "./Offered.ts";
import { Opinion } from "./Opinion.ts";
import { either, Reference, shown } from "./Reference.ts";
import { TicketFields } from "./TicketFields.ts";
import { Useful } from "./Useful.ts";

/** An answer appears while the page is looked at. */
const refetchInterval = "20 seconds";

class GetTicket extends UiHttpApi.QueryService<GetTicket>()("customer/GetTicket", {
  ...queries,
  group: "tickets",
  endpoint: "get",
  refetchInterval,
}) {}
class GetTicketAsGuest extends UiHttpApi.QueryService<GetTicketAsGuest>()("customer/GetTicketAsGuest", {
  ...queries,
  group: "guestTickets",
  endpoint: "get",
  refetchInterval,
}) {}

const pack = packing(ReplyInput);
const written = { params: Schema.Struct({ number: TicketNumber }), input: ReplyInput, files: Files };

class ReplyAsCustomer extends UiHttpApi.CommandService<ReplyAsCustomer>()("customer/ReplyAsCustomer", {
  ...commands,
  group: "tickets",
  endpoint: "reply",
  args: written,
  request: ({ files, input, params }) => ({ params, payload: pack(input, files) }),
}) {}
class ReplyAsGuest extends UiHttpApi.CommandService<ReplyAsGuest>()("customer/ReplyAsGuest", {
  ...commands,
  group: "guestTickets",
  endpoint: "reply",
  args: { ...written, query: Schema.Struct({ key: Schema.Redacted(Schema.String) }) },
  request: ({ files, input, params, query }) => ({ params, query, payload: pack(input, files) }),
}) {}
class CloseAsCustomer extends UiHttpApi.CommandService<CloseAsCustomer>()("customer/CloseAsCustomer", {
  ...commands,
  group: "tickets",
  endpoint: "close",
}) {}
class CloseAsGuest extends UiHttpApi.CommandService<CloseAsGuest>()("customer/CloseAsGuest", {
  ...commands,
  group: "guestTickets",
  endpoint: "close",
}) {}
class ReopenAsCustomer extends UiHttpApi.CommandService<ReopenAsCustomer>()("customer/ReopenAsCustomer", {
  ...commands,
  group: "tickets",
  endpoint: "reopen",
}) {}
class ReopenAsGuest extends UiHttpApi.CommandService<ReopenAsGuest>()("customer/ReopenAsGuest", {
  ...commands,
  group: "guestTickets",
  endpoint: "reopen",
}) {}

const ReplyForm = Form.about("ReplyForm", Reference, {
  input: Schema.Struct({ ...ReplyInput.fields, enclosures: Enclosures }),
  command: either(ReplyAsCustomer, ReplyAsGuest),
  args: ({ enclosures, ...input }, { key, number }) => ({
    key,
    args: { params: { number }, input, files: enclosures.files },
  }),
  isOnceOnly: true,
  keeps: (whole) => [Form.at(whole, "message")],
});
const CloseButton = Action.make("CloseButton", Reference, {
  command: either(CloseAsCustomer, CloseAsGuest),
  args: ({ key, number }) => ({ key, args: { params: { number } } }),
});
const ReopenButton = Action.make("ReopenButton", Reference, {
  command: either(ReopenAsCustomer, ReopenAsGuest),
  args: ({ key, number }) => ({ key, args: { params: { number } } }),
});

const feePage = (number: TicketNumber, fee: TicketFeeId) =>
  CustomerRoute.Ticket.href({ params: { number }, search: { fee } });

const pathOf = ({ key, number }: Reference, id: AttachmentId): string => {
  const params = { number, id };
  return key === undefined
    ? addresses.tickets.download({ params })
    : addresses.guestTickets.download({ params, ...shown(key) });
};

export const Ticket = Html.component({
  name: "Ticket",
  props: Schema.Struct({ route: CustomerRoute.subset(["Ticket"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit, unsent: Unsent },
  queries: {
    own: {
      query: GetTicket,
      args: ({ props: { route }, reads: { visit } }) => (visit.session === null ? undefined : { params: route.params }),
    },
    guest: {
      query: GetTicketAsGuest,
      args: ({ props: { route } }) =>
        route.search.key === undefined ? undefined : { params: route.params, ...shown(route.search.key) },
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, unsent, visit, words } = h.reads;
      const { format, messages, translate } = words;
      const { common, vocabulary } = messages;
      const { question, ticket: own, tickets } = texts.support;
      const { params, search } = h.props.route;
      // What somebody asked as a guest may be in their account by now, and the links in older mails still have a key.
      const isGuest = search.key !== undefined && !AsyncResult.isSuccess(h.queries.own);
      const result = isGuest ? h.queries.guest : h.queries.own;
      if (visit.session === null && (search.key === undefined || isNowhere(result))) {
        return LostTicket(h, { props: params });
      }
      const reference: Reference = { number: params.number, key: isGuest ? search.key : undefined };
      const { companyName } = visit.site;
      const mayOpen = (area: "billing" | "quotes" | "services") =>
        visit.session !== null && mayAccess(visit.session, area);
      // Only who is signed in is known to be the same person when they come back.
      const kept =
        isGuest || visit.session === null
          ? null
          : keptOf(unsent, `${visit.session.id} ${CustomerRoute.Ticket.href({ params })}`);

      const voiceOf = ({ author, name }: ReplyView): Voice =>
        author === "staff"
          ? { side: "staff", name: name ?? companyName, role: name === null ? null : companyName }
          : { side: "requester", name: name ?? own.you, role: null };

      const stepText = TicketStep.match({
        Opened: () => own.steps.opened,
        Moved: ({ department }) => own.steps.moved(translate(department)),
        Assigned: ({ name }) => own.steps.assigned(name),
        Merged: ({ numbers }) => own.steps.merged(format.list(numbers)),
        Split: ({ number }) => own.steps.split(number),
        Closed: () => own.steps.closed,
        Reopened: () => own.steps.reopened,
      });

      /** What matters of it depends on whose turn it is: until when staff answer, when it closes, or how long it took. */
      const figures = (ticket: TicketView) => {
        const { closesAt, dueAt, invoices, lastReplyAt, marks, overdue, service } = ticket;
        const turn = turnOf(ticket.status);
        const replies = isLatestFirst(ticket.replies) ? Array.reverse(ticket.replies) : ticket.replies;
        const opened = Option.map(Array.head(replies), Struct.get("createdAt"));
        const answered = Option.map(
          Array.findFirst(replies, ({ author }) => author === "staff"),
          Struct.get("createdAt"),
        );
        const closed = Option.map(
          Array.findFirst(marks, ({ step }) => step._tag === "Closed"),
          Struct.get("createdAt"),
        );
        const moment = (at: Option.Option<DateTime.Utc>) =>
          Option.match(at, { onNone: () => null, onSome: (found) => Moment(h, words, found) });
        return Figures(h, [
          [vocabulary.ticketField.assignee, ticket.assignee],
          [tickets.department, translate(ticket.department)],
          [
            question.service,
            service === null
              ? null
              : mayOpen("services")
                ? h.a
                    .attr("href", CustomerRoute.Service.href({ params: { id: service.id } }))
                    .children(translate(service.product))
                : translate(service.product),
          ],
          [
            texts.titles.Invoice,
            Array.isReadonlyArrayNonEmpty(invoices)
              ? h.div.class("row").children(
                  Array.map(invoices, ({ id, number }) =>
                    mayOpen("billing")
                      ? h.a
                          .key(id)
                          .attr("href", CustomerRoute.Invoice.href({ params: { id } }))
                          .children(number)
                      : h.span.key(id).children(number),
                  ),
                )
              : null,
          ],
          [own.copies.address, ticket.guestEmail],
          [question.priority, isGuest || turn === "closed" ? null : vocabulary.priority[ticket.priority]],
          [
            question.answerBy,
            turn !== "open" || dueAt === null
              ? null
              : h.span.class(overdue !== null && "late").children(Moment(h, words, dueAt)),
          ],
          [
            own.overdue,
            turn !== "open" || overdue === null
              ? null
              : h.span.class("late").children(format.duration(Duration.minutes(overdue))),
          ],
          [tickets.lastReply, turn === "yours" ? Moment(h, words, lastReplyAt) : null],
          [own.closesOn, closesAt === null ? null : Moment(h, words, closesAt)],
          [
            own.firstReply,
            turn === "closed"
              ? Option.match(Option.all([opened, answered]), {
                  onNone: () => null,
                  onSome: ([from, to]) =>
                    format.duration(Duration.max(DateTime.distance(from, to), Duration.minutes(1))),
                })
              : null,
          ],
          [own.opened, turn === "closed" ? moment(opened) : null],
          [own.closedOn, turn === "closed" ? moment(closed) : null],
        ]);
      };

      return LoadedPage(h, words, result, (ticket) => {
        const { copies, fields: asked, keptFields, marks, number, opinion, replies, status, subject } = ticket;
        const first = isLatestFirst(replies) ? replies.at(-1) : replies[0];
        const isClosed = turnOf(status) === "closed";
        // Whoever may accept quotes also says yes to paid work.
        const open = mayOpen("quotes") ? Array.filter(ticket.fees, ({ standing }) => standing === "offered") : [];
        const chosen = Array.findFirst(open, ({ id }) => id === search.fee);
        return Page(h, {
          props: { title: subject, isPrivate: true },
          view: (page) =>
            Detail(
              h,
              {
                title: page.title(h.h1),
                about: number,
                state: OwnTicketBadge(h, words, status),
                actions: [
                  ...Array.map(open, ({ id, total }) =>
                    LinkButton(h, {
                      label: texts.support.fee.acceptFor(format.money(total)),
                      href: feePage(params.number, id),
                    }).key(id),
                  ),
                  ticket.isClosable &&
                    CloseButton(h, { props: { subject: reference, label: own.close, icon: "check" } }),
                  isClosed && ReopenButton(h, { props: { subject: reference, label: own.reopen } }),
                ],
                notices: [
                  Front(h, {
                    props: { title: Option.isSome(chosen) ? texts.support.fee.accept : null, name: "fee" },
                    slots: {
                      form: Option.isSome(chosen)
                        ? Fee(h, { props: { number: params.number, id: chosen.value.id } })
                        : null,
                    },
                  }),
                ],
                figures: figures(ticket),
                aside: [
                  Array.isReadonlyArrayNonEmpty(ticket.fees) &&
                    Part(
                      h,
                      { title: texts.support.fee.title },
                      Lines(
                        h,
                        texts.support.fee.title,
                        Array.map(ticket.fees, ({ description, id, standing, total }) => ({
                          key: id,
                          name: description,
                          about: format.money(total),
                          href: Array.some(open, (fee) => fee.id === id) ? feePage(params.number, id) : undefined,
                          end: FeeBadge(h, words, standing),
                        })),
                      ),
                    ),
                  opinion !== null && Opinion(h, { props: { ticket: reference, opinion } }),
                  (Array.isReadonlyArrayNonEmpty(asked) || Array.isReadonlyArrayNonEmpty(keptFields)) &&
                    TicketFields(h, {
                      props: { ticket: reference, fields: asked, keptFields, isEdited: search.edit === "fields" },
                    }),
                  (!isGuest || Array.isReadonlyArrayNonEmpty(copies)) &&
                    Copies(h, { props: { ticket: reference, copies, isEdited: search.edit === "copies" } }),
                  Part(
                    h,
                    { title: texts.frame.history },
                    Log(
                      h,
                      Array.map(marks, ({ by, createdAt, step }, index) => ({
                        key: `${index}`,
                        when: format.instant(createdAt),
                        who: by.name ?? vocabulary.actorKind[by.kind],
                        what: stepText(step),
                      })),
                    ),
                  ),
                ],
              },
              Conversation(h, words, replies, {
                voice: voiceOf,
                href: (id) => addressIn(visit.site, pathOf(reference, id)),
                actions: () => null,
                // What begins a conversation is no answer.
                below: ({ author, editedAt, id, isUseful, message }) =>
                  h.div
                    .class("stack")
                    .children(
                      editedAt !== null &&
                        h.p.class("faint small").children(common.conversation.edited, " ", Moment(h, words, editedAt)),
                      ...(author === "staff"
                        ? Array.map(placesIn(visit.site, message), (place) =>
                            Offered(h, { key: CustomerRoute.print(place), props: { place } }),
                          )
                        : []),
                      author === "staff" &&
                        id !== first?.id &&
                        Useful(h, { props: { ticket: reference, replyId: id, isUseful } }),
                    ),
              }),
              result._tag === "Failure"
                ? h.p.class("notice notice-warn").attr("role", "status").children(common.conversation.stale)
                : null,
              !isClosed &&
                ReplyForm(h, {
                  props: {
                    success: own.sent,
                    subject: reference,
                    kept,
                    initial: { message: "", enclosures: { files: [], limits: visit.site.files.messages } },
                  },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    return fields.form(
                      fields.writing(fields.cell("message"), {
                        label: own.reply,
                        rows: 6,
                        isOwn: false,
                        hint: kept === null ? undefined : common.writing.kept,
                        ready: [quotesIn(words, replies, (reply) => voiceOf(reply).name)],
                        enclosures: fields.cell("enclosures"),
                      }),
                      fields.submit(question.send),
                    );
                  },
                }),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetTicket.layer,
      GetTicketAsGuest.layer,
      ReplyAsCustomer.layer,
      ReplyAsGuest.layer,
      CloseAsCustomer.layer,
      CloseAsGuest.layer,
      ReopenAsCustomer.layer,
      ReopenAsGuest.layer,
    ]),
  );
