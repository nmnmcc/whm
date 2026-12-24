/** A ticket with its messages, for the customer who wrote it, or for a guest who comes with the key from a link. */
import { Array, Predicate, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Conversation, type Voice } from "#components/Conversation";
import * as Fields from "#components/Fields";
import { Enclosures, Files, packing } from "#components/Files";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Detail, Figures } from "#components/Record";
import { Facts, Moment } from "#components/Show";
import { OwnTicketBadge } from "#components/Status";
import { keptOf, Unsent } from "#components/Unsent";
import { Words } from "#components/Words";
import { quotesIn } from "#components/Writing";
import { mayAccess } from "#domain/Access";
import type { AttachmentId } from "#domain/Ids";
import { addressIn } from "#domain/Site";
import { isLatestFirst, ReplyInput, type ReplyView, TicketNumber } from "#domain/Support";

import { addresses, commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Copies } from "./Copies.ts";
import { Opinion } from "./Opinion.ts";
import { either, Reference, shown } from "./Reference.ts";
import { Stars } from "./Stars.ts";
import { TicketFields } from "./TicketFields.ts";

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
      args: ({ props: { route } }) => (route.search.key === undefined ? { params: route.params } : undefined),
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
      const { common, vocabulary } = words.messages;
      const { question, ticket: own, tickets } = texts.support;
      const { params, search } = h.props.route;
      const reference: Reference = { number: params.number, key: search.key };
      const isGuest = search.key !== undefined;
      const result = isGuest ? h.queries.guest : h.queries.own;
      const { companyName } = visit.site;
      // Only who is signed in is known to be the same person when they come back.
      const kept =
        isGuest || visit.session === null
          ? null
          : keptOf(unsent, `${visit.session.id} ${CustomerRoute.Ticket.href({ params })}`);

      const voiceOf = ({ author, name }: ReplyView): Voice =>
        author === "staff"
          ? { side: "other", name: name ?? companyName, role: name === null ? null : companyName }
          : { side: "own", name: name ?? own.you, role: null };

      return LoadedPage(
        h,
        words,
        result,
        ({
          copies,
          department,
          fields: asked,
          formerNumbers,
          invoices,
          isClosable,
          keptFields,
          number,
          opinion,
          priority,
          replies,
          service,
          status,
          subject,
        }) => {
          const first = isLatestFirst(replies) ? replies.at(-1) : replies[0];
          return Page(h, {
            props: { title: subject, isPrivate: true },
            view: (page) =>
              Detail(
                h,
                {
                  title: page.title(h.h1),
                  state: OwnTicketBadge(h, words, status),
                  actions: [isClosable && CloseButton(h, { props: { subject: reference, label: own.close } })],
                  figures: Figures(h, [
                    [own.number, number],
                    [tickets.department, words.translate(department)],
                    [
                      question.service,
                      Predicate.isNull(service)
                        ? null
                        : visit.session !== null && mayAccess(visit.session, "services")
                          ? h.a
                              .attr("href", CustomerRoute.Service.href({ params: { id: service.id } }))
                              .children(words.translate(service.product))
                          : words.translate(service.product),
                    ],
                    [
                      texts.titles.Invoice,
                      Array.isReadonlyArrayEmpty(invoices)
                        ? null
                        : h.div.class("row").children(
                            Array.map(invoices, (invoice) =>
                              visit.session !== null && mayAccess(visit.session, "billing")
                                ? h.a
                                    .key(invoice.id)
                                    .attr("href", CustomerRoute.Invoice.href({ params: { id: invoice.id } }))
                                    .children(invoice.number)
                                : h.span.key(invoice.id).children(invoice.number),
                            ),
                          ),
                    ],
                    [question.priority, vocabulary.priority[priority]],
                  ]),
                  aside: [
                    (Array.isReadonlyArrayNonEmpty(asked) || Array.isReadonlyArrayNonEmpty(keptFields)) &&
                      TicketFields(h, { props: { ticket: reference, fields: asked, keptFields } }),
                    !isGuest && Copies(h, { props: { number, copies, isEdited: search.edit === "copies" } }),
                    ((isGuest && Array.isReadonlyArrayNonEmpty(copies)) ||
                      Array.isReadonlyArrayNonEmpty(formerNumbers)) &&
                      Facts(h, [
                        [common.conversation.formerNumbers, words.format.list(formerNumbers)],
                        [own.copies.title, isGuest ? words.format.list(copies) : null],
                      ]),
                    isGuest && h.p.class("notice").children(own.guest),
                  ],
                },
                Conversation(h, words, replies, {
                  voice: voiceOf,
                  href: (id) => addressIn(visit.site, pathOf(reference, id)),
                  actions: () => null,
                  // What begins a conversation is no answer.
                  below: ({ author, editedAt, id, rating }) =>
                    h.div.children(
                      editedAt !== null &&
                        h.p.class("faint small").children(common.conversation.edited, " ", Moment(h, words, editedAt)),
                      author === "staff" &&
                        id !== first?.id &&
                        Stars(h, { props: { ticket: reference, replyId: id, rating } }),
                    ),
                }),
                result._tag === "Failure"
                  ? h.p.class("notice notice-warn").attr("role", "status").children(common.conversation.stale)
                  : null,
                opinion !== null && Opinion(h, { props: { ticket: reference, opinion } }),
                h.section.class("stack").children(
                  h.h2(own.reply),
                  status.meaning === "done" && h.p.children(own.closed),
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
                          label: question.message,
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
              ),
          });
        },
      );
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
    ]),
  );
