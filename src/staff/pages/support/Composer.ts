/**
 * Where staff answer a ticket, or leave a note for each other. What stands there is saved while they write. An answer
 * waits for a moment before it goes out, and then there are only the ways to begin the next one.
 */
import { Array, DateTime, Equal, Option, pipe, Schema, String, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { Button } from "#components/Button";
import { Segments } from "#components/Control";
import * as Fields from "#components/Fields";
import { Enclosures, Files, packing } from "#components/Files";
import * as Form from "#components/Form";
import { Outcome, Submit } from "#components/Submission";
import { told } from "#components/Toasts";
import { Holding } from "#components/Unsaved";
import { Words, type Wording } from "#components/Words";
import { quotesIn } from "#components/Writing";
import { above, blankDraft, DraftInput, DraftView, Sending } from "#domain/Drafts";
import { ActivityId, AdminId, CannedReplyId, DepartmentId, TicketId } from "#domain/Ids";
import { endonyms } from "#domain/Language";
import { StaffReplyInput, StaffTicketView } from "#domain/Support";
import { TicketStatusId } from "#domain/TicketStatus";
import { statusName } from "#localization/Statuses";

import * as Answering from "../../Answering.ts";
import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { colleaguesIn, latestOf, ListColleagues, ListStatuses, mentionsIn, statusesIn, thoseAt } from "./Desk.ts";
import { chosen, ReadyTexts } from "./ReadyTexts.ts";

const pack = packing(StaffReplyInput);
const reply = {
  ...commands,
  group: "staffTickets",
  args: { params: Schema.Struct({ id: TicketId }), input: StaffReplyInput, files: Files },
  request: ({
    files,
    input,
    params,
  }: {
    readonly files: ReadonlyArray<File>;
    readonly input: StaffReplyInput;
    readonly params: { readonly id: TicketId };
  }) => ({ params, payload: pack(input, files) }),
} as const;

class AddTicketNote extends UiHttpApi.CommandService<AddTicketNote>()("staff/AddTicketNote", {
  ...reply,
  endpoint: "answer",
}) {}
class SendAnswer extends UiHttpApi.CommandService<SendAnswer>()("staff/SendAnswer", {
  ...reply,
  endpoint: "answerSoon",
}) {}

/** A note stands in the ticket at once. An answer can be taken back for a moment. */
const Give: Form.Sender<
  { readonly params: { readonly id: TicketId }; readonly input: StaffReplyInput; readonly files: ReadonlyArray<File> },
  Sending | void,
  AddTicketNote | SendAnswer
> = {
  success: Schema.Union([SendAnswer.success, AddTicketNote.success]),
  make: (args) => (args.input.internal === true ? AddTicketNote.make(args) : SendAnswer.make(args)),
};

const Latest = Schema.NullOr(ActivityId);

/** Stands for no one among those who can take care of a ticket. */
const Nobody = Schema.Literal("nobody");

const AnswerForm = Form.about(
  "AnswerForm",
  Schema.Struct({
    id: TicketId,
    seen: Latest,
    /** What of the text is lost with a step: the server may have it already, or the window, or neither. */
    loses: Holding,
  }),
  {
    input: Schema.Struct({
      message: StaffReplyInput.fields.message,
      internal: Schema.Boolean,
      note: DraftInput.fields.note,
      /** The canned replies that were put in. */
      canned: Schema.Array(CannedReplyId),
      /** Nothing leaves it to the server what becomes of the ticket. */
      status: Schema.NullOr(TicketStatusId),
      assignee: Schema.NullOr(Schema.Union([Nobody, AdminId])),
      enclosures: Enclosures,
    }),
    command: Give,
    args: ({ assignee, canned, enclosures, internal, message, note, status }, { id, seen }) => ({
      params: { id },
      input: {
        message,
        internal,
        ...(note === "" ? {} : { note }),
        ...(Array.isReadonlyArrayEmpty(canned) ? {} : { canned }),
        // What others have done meanwhile does not make a note wrong.
        ...(internal
          ? {}
          : {
              seen,
              ...(status === null ? {} : { status }),
              ...(assignee === null ? {} : { assigneeId: assignee === "nobody" ? null : assignee }),
            }),
      },
      files: enclosures.files,
    }),
    loses: ({ enclosures }, { loses }) => (Array.isReadonlyArrayEmpty(enclosures.files) ? loses : "page"),
    // After a note the next message is a note again, so that nothing goes to the other side that was not meant for it.
    forget: (values) => ({
      ...values,
      message: "",
      note: "",
      canned: [],
      status: null,
      assignee: null,
      enclosures: { ...values.enclosures, files: [] },
    }),
  },
);

const isBlank = ({ message, note }: DraftInput) =>
  String.isEmpty(String.trim(message)) && String.isEmpty(String.trim(note));

/** What the message is with a text that was ready, and the number that tells one such change from the next. */
const Extended = Schema.Struct({ ...chosen, number: Schema.Int });

/** What one does with what stands there. */
const deeds = {
  Sent: { result: Schema.NullOr(Sending) },
  Began: { internal: Schema.Boolean },
  Discarded: {},
};
const Deed = UiSchema.TaggedEnum({ ...deeds, Chose: chosen });
const Message = UiSchema.TaggedEnum({
  ...deeds,
  Wrote: { draft: DraftInput },
  /** What came back stands in the form. */
  Took: {},
  /** An answer was refused, as somebody else was faster. */
  WasOvertaken: {},
  /** Something has happened to the ticket, or what was sent has come back. */
  Refreshed: {},
});
const Events = UiSchema.TaggedEnum({
  Written: { isNote: Schema.Boolean },
  /** Somebody else has done something since the answer was begun. */
  Overtaken: { seen: Latest },
  Discarded: {},
});

const Sheets = Schema.Struct({
  isOpen: Schema.Boolean,
  /** What the form began with, and how many there were before it. */
  begun: DraftInput,
  count: Schema.Int,
  isBlank: Schema.Boolean,
  /** The last thing of the ticket that they knew of when they began to write. */
  seen: Latest,
  /** What the form is to take in. */
  returned: Schema.NullOr(Answering.Returned),
});

const Desk = Component.sharedKey({
  name: "Composer",
  schema: Sheets,
  message: Message,
  receives: ["Wrote", "Took", "WasOvertaken", "Sent", "Began", "Discarded"],
});

const props = Schema.Struct({
  ticket: StaffTicketView,
  departmentId: DepartmentId,
  /** What the server had of it when the page came. */
  draft: Schema.NullOr(DraftView),
  /** What they had written when they left a ticket last. */
  left: Schema.NullOr(Answering.Kept),
  /** What has come back last, to whichever ticket. */
  returned: Schema.NullOr(Answering.Returned),
  /** Whether it stands beside what others have written meanwhile. */
  isBehind: Schema.Boolean,
});

/** Knows what is written in a ticket, from the first word until it is sent and comes back. */
export const Composition = Html.component({
  name: "Composer",
  props,
  model: Schema.Struct({
    ...Sheets.fields,
    /** The number of the last that came back and was taken in. */
    number: Schema.Int,
  }),
  message: Message,
  events: Events,
  shares: {
    key: Desk,
    value: ({ model }) => Struct.omit(model, ["number"]),
    schema: Sheets,
    receives: ["Wrote", "Took", "WasOvertaken", "Sent", "Began", "Discarded"],
  },
  reads: { words: Words },
}).make({
  init: ({ props: { draft, left, returned, ticket } }) => {
    // What they had written when they left goes before, unless they have gone on with it elsewhere.
    const isLast =
      left?.ticketId === ticket.id &&
      (left.at === null || (draft !== null && !DateTime.isLessThan(left.at, draft.changedAt)));
    const begun = isLast
      ? left.draft
      : draft === null
        ? blankDraft
        : Struct.pick(draft, ["message", "internal", "note"]);
    return {
      isOpen: true,
      begun,
      count: 0,
      isBlank: isBlank(begun),
      seen: latestOf(ticket),
      returned: null,
      number: returned?.number ?? 0,
    };
  },
  onPropsChange: ({ returned, ticket }, previous) =>
    latestOf(ticket) === latestOf(previous.ticket) && Equal.equals(returned, previous.returned)
      ? undefined
      : Message.Refreshed(),
  update: ($, message) => {
    const { model } = $;
    const { returned, ticket } = $.props;
    const { id: ticketId } = ticket;
    const begin = (begun: DraftInput) => ({
      ...model,
      isOpen: true,
      begun,
      count: model.count + 1,
      isBlank: isBlank(begun),
      seen: latestOf(ticket),
    });
    return Message.match(message, {
      Wrote: ({ draft }) =>
        $.set({ ...model, isBlank: isBlank(draft) }).send(Answering.Answering, Answering.Wrote({ ticketId, draft })),
      Took: () => ({ ...model, returned: null }),
      WasOvertaken: () => $.emit(Events.Overtaken({ seen: model.seen })),
      Sent: ({ result }) =>
        result === null
          ? $.emit(Events.Written({ isNote: true })).send(ToastProvider, told($.reads.words.messages.common.saved))
          : $.set({ ...model, isOpen: false, isBlank: true })
              .emit(Events.Written({ isNote: false }))
              .send(Answering.Answering, Answering.Sent({ ticketId, sending: result })),
      Began: ({ internal }) => begin({ ...blankDraft, internal }),
      Discarded: () =>
        $.set(begin(blankDraft))
          .emit(Events.Discarded())
          .send(Answering.Answering, Answering.Wrote({ ticketId, draft: blankDraft })),
      Refreshed: () => {
        const known = model.isBlank ? { ...model, seen: latestOf(ticket) } : model;
        if (returned === null || returned.ticketId !== ticketId || returned.number === model.number) return known;
        return model.isOpen
          ? { ...known, returned, number: returned.number, seen: latestOf(ticket) }
          : { ...begin(returned.draft), number: returned.number };
      },
    });
  },
  parts: () => ({}),
});

const KeeperMessage = UiSchema.TaggedEnum({
  Wrote: {},
  WasOvertaken: {},
  CameBack: { returned: Answering.Returned },
  WasExtended: { extended: Extended },
});
const KeeperEvents = UiSchema.TaggedEnum({ Joined: { draft: DraftInput }, Extended: chosen });

/** Tells the desk what is written in the form, and the form what comes into it from elsewhere. */
const Keeper = Html.component({
  name: "Keeper",
  props: Schema.Struct({ draft: DraftInput, isOvertaken: Schema.Boolean, extended: Schema.NullOr(Extended) }),
  model: Schema.Null,
  message: KeeperMessage,
  events: KeeperEvents,
  reads: {
    desk: {
      provider: Desk,
      optional: true,
      onChange: ({ returned }) => (returned === null ? undefined : KeeperMessage.CameBack({ returned })),
    },
  },
}).make({
  init: () => null,
  onPropsChange: ({ draft, extended, isOvertaken }, previous) =>
    extended !== null && extended.number !== previous.extended?.number
      ? KeeperMessage.WasExtended({ extended })
      : isOvertaken && !previous.isOvertaken
        ? KeeperMessage.WasOvertaken()
        : Equal.equals(draft, previous.draft)
          ? undefined
          : KeeperMessage.Wrote(),
  update: {
    Wrote: ($) => $.send(Desk, Message.Wrote({ draft: $.props.draft })),
    WasOvertaken: ($) => $.send(Desk, Message.WasOvertaken()),
    WasExtended: ($, { extended: { cannedId, text } }) => $.emit(KeeperEvents.Extended({ text, cannedId })),
    CameBack: ($, { returned: { draft, isWhole } }) =>
      $.emit(KeeperEvents.Joined({ draft: isWhole ? draft : above(draft, $.props.draft) })).send(Desk, Message.Took()),
  },
  view: (h) => h.span.attr("hidden", ""),
});

/** A moment as one says it on the same day, and later. */
export const spoken = ({ format, openedAt }: Pick<Wording, "format" | "openedAt">, at: DateTime.Utc) =>
  format.dayOf(at) === format.dayOf(openedAt) ? format.time(at) : format.instant(at);

/** Where they write, or begin the next message. */
const Place = Html.ref("Place", "section");

/** Draws it, within its composition. */
export const Composer = Html.component({
  name: "Sheet",
  props,
  model: Schema.Struct({ extended: Schema.NullOr(Extended) }),
  message: Deed,
  reads: { words: Words, texts: Texts, visit: Visit, answering: Answering.Answering, desk: Desk },
  queries: {
    statuses: { query: ListStatuses, args: () => ({}) },
    colleagues: { query: ListColleagues, args: () => ({}) },
  },
})
  .make({
    init: () => ({ extended: null }),
    update: ($, message) =>
      message._tag === "Chose"
        ? { extended: { ...Struct.pick(message, ["text", "cannedId"]), number: ($.model.extended?.number ?? 0) + 1 } }
        : message._tag === "Sent"
          ? // The field was as long as its text, so without it the page is much shorter.
            $.send(Desk, message).run(
              HtmlCommand.ScrollIntoView.make({ ref: Place, options: { block: "nearest" } }).pipe(Command.asNoop),
            )
          : $.send(Desk, message),
    view: (h, { extended }) => {
      const { begun, count, isBlank: isEmpty, isOpen, seen } = h.reads.desk;
      const { answering, texts, visit, words } = h.reads;
      const { composer: own, ticket: about, tickets } = texts.support;
      const { common } = words.messages;
      const { departmentId, draft, isBehind, ticket } = h.props;
      const { copies, id, language, requester } = ticket;
      const colleagues = Option.getOrElse(AsyncResult.value(h.queries.colleagues), Array.empty);
      const statuses = Option.getOrElse(AsyncResult.value(h.queries.statuses), Array.empty);
      const answered = Array.findFirst(statuses, (status) => status.id === "answered");

      const { email } = requester._tag === "Customer" ? (requester.contact ?? requester) : requester;
      // Whoever answers what is nobody's takes care of it.
      const taker = ticket.assignee ?? visit.session;
      const savedAt = answering.saved?.ticketId === id ? answering.saved.at : (draft?.changedAt ?? null);
      const state = answering.isLost
        ? h.span.class("late small").children(own.lost)
        : isEmpty || savedAt === null
          ? null
          : h.span
              .class("faint small")
              .children(isBehind ? spoken(words, savedAt) : own.draftAt(spoken(words, savedAt)));

      const next = () =>
        h.section
          .ref(Place)
          .class("row")
          .attr("aria-label", about.write)
          .children(
            Button(h, { label: about.answer, onPress: Deed.Began({ internal: false }) }),
            Button(h, { label: about.note, onPress: Deed.Began({ internal: true }) }),
          );
      const writing = () =>
        AnswerForm(h, {
          key: `${count}`,
          props: {
            success: null,
            subject: {
              id,
              seen: isBehind ? latestOf(ticket) : seen,
              loses: answering.isLost ? "page" : answering.isSaved ? "nothing" : "window",
            },
            initial: {
              ...begun,
              canned: [],
              status: null,
              assignee: null,
              enclosures: { files: [], limits: visit.site.files.messages },
            },
          },
          onEmit: { Sent: ({ result }) => Deed.Sent({ result: result === undefined ? null : result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const message = fields.cell("message");
            const internal = fields.cell("internal");
            const note = fields.cell("note");
            const canned = fields.cell("canned");
            const isNote = internal.value;
            const { submission } = form;
            const isOvertaken =
              submission._tag === "Failed" &&
              submission.failure._tag === "Refused" &&
              submission.failure.rule === "ticket_changed";
            const ready = (first: "articles" | "replies") =>
              ReadyTexts(h, {
                key: first,
                props: {
                  ticketId: id,
                  text: message.value,
                  first,
                  names: { replies: texts.titles.CannedReplies, articles: texts.titles.Articles },
                },
                onEmit: { Inserted: ({ cannedId, text }) => Deed.Chose({ text, cannedId }) },
              });
            const written = { message: message.value, internal: internal.value, note: note.value };
            return h.section
              .ref(Place)
              .class("composer", isNote && "message-note")
              .attr("aria-label", about.write)
              .children(
                form.control(h, "keeper", (within, tell) =>
                  Keeper(within, {
                    props: { draft: written, isOvertaken, extended },
                    onEmit: {
                      Joined: ({ draft: joined }) => tell({ ...form.whole.value, ...joined }),
                      Extended: ({ cannedId, text }) =>
                        tell({
                          ...form.whole.value,
                          message: text,
                          canned: Array.union(canned.value, Array.fromNullishOr(cannedId)),
                        }),
                    },
                  }),
                ),
                fields.form(
                  h.div.class("row-apart").children(
                    isBehind
                      ? h.h2(own.draft)
                      : form.control(h, internal.path, (within, tell) =>
                          Segments(within, {
                            label: about.write,
                            name: form.id(internal.path),
                            options: [
                              { value: "answer", label: about.answer },
                              { value: "note", label: about.note },
                            ],
                            value: isNote ? "note" : "answer",
                            onPick: (picked) => tell(internal.set(picked === "note")),
                          }),
                        ),
                    h.div.attr("role", "status").children(state),
                  ),
                  isBehind
                    ? null
                    : h.div.class("composer-to").children(
                        ...(isNote
                          ? [h.span(about.noteHint)]
                          : [
                              h.span.class("faint small").children(about.recipient),
                              h.span(words.format.list(Array.dedupe([email, ...copies]))),
                              language !== words.language && h.span.class("faint small").children(endonyms[language]),
                              h.a
                                .class("faint small")
                                .attr("href", StaffRoute.Ticket.href({ params: { id }, search: { form: "people" } }))
                                .children(about.copies),
                            ]),
                      ),
                  h.div.class("composer-text").children(
                    fields.writing(message, {
                      label: isNote ? about.note : about.answer,
                      hint:
                        isNote || visit.session === null || visit.session.signature === "" ? undefined : about.signed,
                      rows: 7,
                      isAwaited: count > 0,
                      isOwn: true,
                      lang: isNote ? undefined : language,
                      ready: [
                        ...(isNote ? [mentionsIn(texts, colleagues, departmentId, visit.session)] : []),
                        quotesIn(
                          words,
                          ticket.replies,
                          ({ author, name }) =>
                            name ?? { staff: about.staff, customer: about.customer, guest: about.guest }[author],
                        ),
                      ],
                      enclosures: fields.cell("enclosures"),
                      tools: ({ files, lists, preview }) =>
                        isNote
                          ? [...lists, files, preview]
                          : [ready("replies"), files, ...lists, ready("articles"), preview],
                    }),
                    String.isNonEmpty(note.value) && fields.area(note, { label: about.note, rows: 2 }),
                  ),
                  h.div.class("composer-end").children(
                    isBehind || isNote
                      ? null
                      : h.div.class("composer-filed").children(
                          fields.optionalSelect(fields.cell("status"), {
                            label: tickets.state,
                            none: Option.match(answered, {
                              onNone: () => texts.support.actions.unchanged,
                              onSome: (status) => statusName(words, status),
                            }),
                            // A message does not make a ticket one that waits for staff.
                            options: statusesIn(
                              words,
                              Array.filter(
                                statuses,
                                ({ id: status, meaning }) => status !== "answered" && meaning !== "waiting",
                              ),
                            ),
                          }),
                          fields.optionalSelect(fields.cell("assignee"), {
                            label: tickets.assignee,
                            none: taker?.name ?? tickets.nobody,
                            options: [
                              ...pipe(
                                colleaguesIn(thoseAt(colleagues, departmentId), visit.session, tickets.me),
                                Array.filter(({ value }) => value !== taker?.id),
                              ),
                              { value: "nobody", label: tickets.nobody },
                            ],
                          }),
                        ),
                    isBehind && isOvertaken ? null : Outcome(h, words, submission),
                    h.div
                      .class("row")
                      .children(
                        ...(isBehind
                          ? [
                              isNote ? null : Submit(h, texts.support.newTicket.send, submission),
                              form.sends(Button(h, { label: own.asNote }), internal.set(true)),
                              Button(h, { label: own.discard, onPress: Deed.Discarded() }),
                            ]
                          : isNote
                            ? [Submit(h, common.save, submission)]
                            : [
                                Submit(h, texts.support.newTicket.send, submission),
                                form.sends(Button(h, { label: own.sendAndClose }), fields.cell("status").set("closed")),
                              ]),
                      ),
                  ),
                ),
              );
          },
        });
      return h.div.class("as-is").children(isOpen ? writing() : next());
    },
  })
  .pipe(Component.provide([ListStatuses.layer, ListColleagues.layer, AddTicketNote.layer, SendAnswer.layer]));
