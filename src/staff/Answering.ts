/**
 * What whoever answers tickets does there, for as long as the window is open: what they write is saved, colleagues see
 * which ticket they have open, and an answer that waits to be sent can be taken back from whatever page comes next.
 */
import { DateTime, Duration, Effect, Equal, Layer, Schedule, Schema, Stream } from "effect";
import { Command, Component, Router, Subscription, UiHttpApi, UiSchema } from "effect/ui";
import { HtmlSubscription } from "effect/ui/html";
import { Toaster } from "effect/ui/kit";

import { explain, Failure, isDenial } from "#components/Failure";
import { reversible, told } from "#components/Toasts";
import { undone } from "#components/Undo";
import { Words } from "#components/Words";
import { above, blankDraft, DraftInput, Drafts, DraftView, Present, Sending, Unsent } from "#domain/Drafts";
import { AdminId, TicketId } from "#domain/Ids";

import { commands } from "./Client.ts";
import { StaffRoute } from "./routes.ts";
import { Texts } from "./Texts.ts";

/** What changes nothing of what the page shows. */
const quiet = { ...commands, invalidates: () => [] } as const;

class SaveTicketDraft extends UiHttpApi.CommandService<SaveTicketDraft>()("staff/SaveTicketDraft", {
  ...quiet,
  group: "staffTickets",
  endpoint: "saveDraft",
}) {}
class TakeDraft extends UiHttpApi.CommandService<TakeDraft>()("staff/TakeDraft", {
  ...commands,
  group: "staffTickets",
  endpoint: "takeDraft",
}) {}
class TakeBack extends UiHttpApi.CommandService<TakeBack>()("staff/TakeBackAnswer", {
  ...commands,
  group: "staffTickets",
  endpoint: "takeBack",
}) {}
/** Looks what has become of an answer, and has the page look for it, too. */
class LookAfter extends UiHttpApi.CommandService<LookAfter>()("staff/LookAfterAnswer", {
  ...commands,
  group: "staffTickets",
  endpoint: "drafts",
}) {}
class Arrive extends UiHttpApi.CommandService<Arrive>()("staff/ArriveAtTicket", {
  ...quiet,
  group: "staffTickets",
  endpoint: "arrive",
}) {}
class Leave extends UiHttpApi.CommandService<Leave>()("staff/LeaveTicket", {
  ...quiet,
  group: "staffTickets",
  endpoint: "leave",
}) {}

/** Tells something wherever they are by now, as what is told on a page goes with it. */
class Tell extends Command.Service<Tell>()("staff/TellOfAnswer", {
  args: { text: Schema.String, action: Schema.NullOr(Schema.String) },
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Toaster,
      (toaster) =>
        ({ action, text }) =>
          toaster.add((action === null ? told(text) : reversible(sentId, text, action, waits)).toast),
    ),
  );
}

/** What is told of an answer has this name, and takes the place of what was told of the one before. */
const sentId = "sent-answer";

/** How long there is something to take back. */
const waits = Duration.seconds(30);
/** The server looks every few seconds what is to be sent. */
const settles = Duration.seconds(6);
/** Whoever is not heard of for two minutes counts as gone. */
const pulse = Schedule.spaced("20 seconds");
/** How long somebody has written on before it is saved, and how long it rests if that has failed. */
const paces = { usual: Duration.seconds(2), slow: Duration.seconds(15) };

/** What stands in the field of a ticket. */
const Written = Schema.Struct({ ticketId: TicketId, draft: DraftInput });
export const Kept = Schema.Struct({
  ...Written.fields,
  /** When the server got it, or null if it does not have it yet. */
  at: Schema.NullOr(Schema.DateTimeUtc),
});
type Kept = typeof Kept.Type;
/** An answer that is sent in a moment. */
const Waiting = Schema.Struct({ ticketId: TicketId, sending: Sending });
/** A text that comes into the field from elsewhere. */
export const Returned = Schema.Struct({
  ...Written.fields,
  /** Each has another one, so that the same text can come back twice. */
  number: Schema.Int,
  /** Whether it has what stands in the field already, and does not only go above it. */
  isWhole: Schema.Boolean,
  /** Why it was not sent, if nobody has taken it back. */
  unsent: Schema.NullOr(Unsent),
});

/** The ticket that a page shows. */
const Shown = Schema.Struct({
  ticketId: TicketId,
  /** An answer that was sent before the page was there, and waits. */
  sending: Schema.NullOr(Sending),
});

const Message = UiSchema.TaggedEnum({
  Opened: { shown: Schema.NullOr(Shown) },
  Turned: { isVisible: Schema.Boolean },
  Ticked: {},
  Met: { ticketId: TicketId, present: Schema.Array(Present) },
  Wrote: Written.fields,
  Rested: {},
  Saved: { ...Written.fields, kept: Schema.NullOr(DraftView) },
  NotSaved: { ticketId: TicketId, failure: Failure },
  /** They have sent an answer just now. */
  Sent: Waiting.fields,
  Settled: {},
  Looked: { ticketId: TicketId, drafts: Schema.NullOr(Drafts) },
  TookBack: Waiting.fields,
  CameBack: Waiting.fields,
  /** They go on with what a colleague has begun. */
  TookOver: { ticketId: TicketId, from: AdminId },
  Taken: { ticketId: TicketId, draft: DraftView },
  Failed: { failure: Failure },
});

const { Ticket: address } = Router.navigable(StaffRoute);

const draftIn = ({ internal, message, note }: DraftInput): DraftInput => ({ internal, message, note });

const saving = ({ draft, ticketId }: typeof Written.Type) =>
  SaveTicketDraft.make({ params: { id: ticketId }, payload: draft }).pipe(
    Command.match({
      onSuccess: (kept) => Message.Saved({ ticketId, draft, kept }),
      onFailure: (failure) => Message.NotSaved({ ticketId, failure }),
    }),
  );
const arriving = (ticketId: TicketId) =>
  Arrive.make({ params: { id: ticketId } }).pipe(
    Command.match({
      onSuccess: (present) => Message.Met({ ticketId, present }),
      onFailure: () => Message.Met({ ticketId, present: [] }),
    }),
  );
const leaving = (ticketId: TicketId) =>
  Leave.make({ params: { id: ticketId } }).pipe(
    Command.match({ onSuccess: () => Component.noop, onFailure: () => Component.noop }),
  );
const taking = ({ from, ticketId }: { readonly from: AdminId; readonly ticketId: TicketId }) =>
  TakeDraft.make({ params: { id: ticketId }, payload: { adminId: from } }).pipe(
    Command.match({
      onSuccess: (draft) => Message.Taken({ ticketId, draft }),
      onFailure: (failure) => Message.Failed({ failure }),
    }),
  );
const looking = (ticketId: TicketId) =>
  LookAfter.make({ params: { id: ticketId } }).pipe(
    Command.match({
      onSuccess: (drafts) => Message.Looked({ ticketId, drafts }),
      onFailure: () => Message.Looked({ ticketId, drafts: null }),
    }),
  );
const telling = (text: string, action: string | null = null) => Command.asNoop(Tell.make({ text, action }));

/** With what came back above it, if it was written in the same ticket. */
const withAbove = (kept: Kept | null, ticketId: TicketId, draft: DraftInput): Kept | null =>
  kept?.ticketId === ticketId ? { ticketId, draft: above(draft, kept.draft), at: null } : kept;

/** It is around all pages, as an answer is still on its way when the next page is there. */
export const Answering = Component.define({
  name: "Answering",
  model: Schema.Struct({
    /** The ticket that is open. */
    open: Schema.NullOr(TicketId),
    isVisible: Schema.Boolean,
    /** Who else has it open. */
    present: Schema.Array(Present),
    /** What they have written last. */
    written: Schema.NullOr(Kept),
    /** What they had written when they left its ticket, for when they come back to it. */
    left: Schema.NullOr(Kept),
    /** The ticket of which a draft is on its way to the server, so that the next one does not overtake it. */
    saving: Schema.NullOr(TicketId),
    /** Why the last draft was not saved: nobody was there, or it was not wanted. */
    trouble: Schema.NullOr(Schema.Literals(["unreachable", "refused"])),
    /** What the server has of what they are writing. */
    saved: Schema.NullOr(
      Schema.Struct({
        ticketId: TicketId,
        internal: Schema.Boolean,
        since: Schema.DateTimeUtc,
        at: Schema.DateTimeUtc,
      }),
    ),
    /** Whose draft they take over as soon as their own is saved. */
    takes: Schema.NullOr(Schema.Struct({ ticketId: TicketId, from: AdminId })),
    sent: Schema.NullOr(Waiting),
    /** How often it was looked after. */
    looks: Schema.Int,
    returned: Schema.NullOr(Returned),
  }),
  message: Message,
  shares: {
    value: ({ model: { left, present, returned, saved, sent, trouble, written } }) => ({
      left,
      present,
      returned,
      saved,
      sent,
      isLost: trouble !== null,
      isSaved: written === null || written.at !== null,
    }),
    receives: ["Wrote", "Sent", "TookBack", "TookOver"],
    collects: {
      schema: Shown,
      onChange: (shown) => Message.Opened({ shown: shown[0] ?? null }),
    },
  },
  reads: { words: Words, texts: Texts },
  // The server has what was written and what is on its way.
  restore: false,
}).make({
  init: () => ({
    open: null,
    isVisible: true,
    present: [],
    written: null,
    left: null,
    saving: null,
    trouble: null,
    saved: null,
    takes: null,
    sent: null,
    looks: 0,
    returned: null,
  }),
  update: ($, message) => {
    const { model } = $;
    const { texts, words } = $.reads;
    const { composer: own } = texts.support;
    /** Puts a text into the field of its ticket. */
    const returning = (values: Omit<typeof Returned.Type, "number">) => ({
      returned: { ...values, draft: draftIn(values.draft), number: (model.returned?.number ?? 0) + 1 },
      ...(values.isWhole
        ? {}
        : {
            written: withAbove(model.written, values.ticketId, values.draft),
            left: withAbove(model.left, values.ticketId, values.draft),
          }),
    });
    const { written } = model;
    const savedAs = (ticketId: TicketId, { changedAt, internal }: DraftView) => ({
      ticketId,
      internal,
      since: model.saved?.ticketId === ticketId ? model.saved.since : changedAt,
      at: changedAt,
    });
    const unsaved = written !== null && written.at === null ? written : null;

    return Message.match(message, {
      Opened: ({ shown }) => {
        const open = shown?.ticketId ?? null;
        const waiting = shown === null || shown.sending === null ? null : { ...shown, sending: shown.sending };
        const next = { ...model, sent: model.sent ?? waiting };
        return open === model.open
          ? next
          : $.set({ ...next, open, present: [], left: written }).run(
              ...(model.open === null ? [] : [leaving(model.open)]),
            );
      },
      // Whoever turns to something else may not come back, and what they have written is not to be lost.
      Turned: ({ isVisible }) => {
        const next = { ...model, isVisible };
        return isVisible || unsaved === null || model.saving !== null
          ? next
          : $.set({ ...next, saving: unsaved.ticketId }).run(saving(unsaved));
      },
      Ticked: () => (model.open === null ? model : $.run(arriving(model.open))),
      Met: ({ present, ticketId }) => (ticketId === model.open ? { ...model, present } : model),
      Wrote: ({ draft, ticketId }) => {
        const next = $.set({
          ...model,
          written: { ticketId, draft, at: null },
          trouble: model.trouble === "refused" ? null : model.trouble,
        });
        // What was written in another ticket is not forgotten over this.
        return unsaved === null || unsaved.ticketId === ticketId ? next : next.run(saving(unsaved));
      },
      Rested: () => (unsaved === null ? model : $.set({ ...model, saving: unsaved.ticketId }).run(saving(unsaved))),
      Saved: ({ draft, kept, ticketId }) => {
        const { takes } = model;
        const isThis = (one: Kept | null) => one?.ticketId === ticketId && Equal.equals(one.draft, draft);
        const now = kept === null ? null : { ticketId, draft, at: kept.changedAt };
        const next = $.set({
          ...model,
          written: isThis(written) ? now : written,
          left: isThis(model.left) ? now : model.left,
          saving: model.saving === ticketId ? null : model.saving,
          trouble: null,
          saved: kept === null ? null : savedAs(ticketId, kept),
          takes: null,
        });
        return takes === null ? next : next.run(taking(takes));
      },
      // Without a connection it is tried again. What the server does not want it will not want later.
      NotSaved: ({ failure, ticketId }) => ({
        ...model,
        saving: model.saving === ticketId ? null : model.saving,
        trouble: isDenial(failure) ? ("refused" as const) : ("unreachable" as const),
        takes: null,
      }),
      // A draft that was still on its way then is not to be there after the answer.
      Sent: (waiting) =>
        $.set({
          ...model,
          sent: waiting,
          saved: null,
          written: { ticketId: waiting.ticketId, draft: blankDraft, at: null },
        }).run(telling(own.sent, words.messages.common.undo)),
      Settled: () => (model.sent === null ? model : $.run(looking(model.sent.ticketId))),
      Looked: ({ drafts, ticketId }) => {
        const { sent } = model;
        if (sent?.ticketId !== ticketId) return model;
        const looked = { ...model, looks: model.looks + 1 };
        if (drafts?.sending != null) return looked;
        const unsent = drafts?.own?.unsent ?? null;
        return unsent === null
          ? { ...looked, sent: null }
          : $.set({
              ...looked,
              ...returning({ ticketId, draft: sent.sending, isWhole: false, unsent }),
              sent: null,
            }).run(telling(own.unsent));
      },
      TookBack: (waiting) =>
        $.run(
          TakeBack.make({ params: { id: waiting.ticketId } }).pipe(
            Command.match({
              onSuccess: () => Message.CameBack(waiting),
              onFailure: (failure) => Message.Failed({ failure }),
            }),
          ),
        ),
      CameBack: ({ sending, ticketId }) => {
        const next = $.set({
          ...model,
          ...returning({ ticketId, draft: sending, isWhole: false, unsent: null }),
          sent: model.sent?.ticketId === ticketId ? null : model.sent,
        });
        return ticketId === model.open
          ? next
          : next.run(address.push({ params: { id: ticketId } }).pipe(Command.asNoop));
      },
      TookOver: (takes) =>
        unsaved === null && model.saving === null
          ? $.run(taking(takes))
          : model.saving === null && unsaved !== null
            ? $.set({ ...model, saving: unsaved.ticketId, takes }).run(saving(unsaved))
            : { ...model, takes },
      Taken: ({ draft, ticketId }) =>
        $.set({
          ...model,
          ...returning({ ticketId, draft, isWhole: true, unsent: null }),
          written: { ticketId, draft: draftIn(draft), at: draft.changedAt },
          saved: savedAs(ticketId, draft),
        }).run(arriving(ticketId)),
      Failed: ({ failure }) => $.run(telling(explain(failure, words))),
    });
  },
  subscriptions: ({ model: { isVisible, looks, open, saving: underway, sent, trouble, written } }) => [
    HtmlSubscription.onVisibility((visible) => Message.Turned({ isVisible: visible })),
    open !== null &&
      isVisible &&
      Subscription.make("visiting", open, () =>
        Stream.concat(Stream.succeed(0), Stream.fromSchedule(pulse)).pipe(Stream.map(() => Message.Ticked())),
      ),
    written !== null &&
      written.at === null &&
      underway === null &&
      trouble !== "refused" &&
      Subscription.make("resting", trouble === null, (isUsual) =>
        Stream.fromEffect(Effect.as(Effect.sleep(isUsual ? paces.usual : paces.slow), Message.Rested())),
      ),
    sent !== null && undone(sentId, () => Message.TookBack(sent)),
    sent !== null &&
      Subscription.make("settling", [sent.ticketId, DateTime.toEpochMillis(sent.sending.sendsAt), looks], () =>
        Stream.fromEffect(
          Effect.gen(function* () {
            const now = yield* DateTime.now;
            const until = DateTime.addDuration(sent.sending.sendsAt, settles);
            yield* Effect.sleep(DateTime.isGreaterThan(until, now) ? DateTime.distance(now, until) : settles);
            return Message.Settled();
          }),
        ),
      ),
  ],
});

/** How it reaches the server and the edge of the window. */
export const layer = Layer.mergeAll(
  SaveTicketDraft.layer,
  TakeDraft.layer,
  TakeBack.layer,
  LookAfter.layer,
  Arrive.layer,
  Leave.layer,
  Tell.layer,
);

/** What readers tell it. */
export const { Sent, TookBack, TookOver, Wrote } = Message;
