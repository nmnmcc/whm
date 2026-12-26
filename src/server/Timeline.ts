/**
 * What happened, from all logs in one list: who did what, what other systems
 * were asked, which mails went out and came in, which work was given up, and
 * at what wsctl itself has failed. The ID of an
 * entry tells its age, whichever log it is from.
 */
import { Array, Effect, HashMap, Order, Struct } from "effect";

import { NotFound } from "#domain/Errors";
import { EventName, needsOfEvent } from "#domain/Hooks";
import { EmailLogId, FailureId } from "#domain/Ids";
import {
  type ActivityEntry,
  type HistoryFilter,
  TimelineEntry,
  type TimelineFilter,
  TimelineKind,
  type TimelineRecord,
  TimelineView,
} from "#domain/Logs";
import type { RecordId, RelatedKind } from "#domain/Matter";
import { type Page, size } from "#domain/Page";
import { grants } from "#domain/Permission";

import * as Failures from "./Failures.ts";
import * as Incoming from "./Incoming.ts";
import * as Logs from "./Logs.ts";
import * as Mails from "./Mails.ts";
import * as Search from "./Search.ts";
import { self } from "./Staff.ts";

const latestFirst = Order.flip(Order.mapInput(Order.String, ({ id }: TimelineEntry) => id));

const marked =
  <A>(mark: (entry: A) => TimelineEntry) =>
  <E, R>(part: Effect.Effect<Page<A>, E, R>) =>
    Effect.map(part, ({ entries, isLast }): Page<TimelineEntry> => ({ entries: Array.map(entries, mark), isLast }));

/** A part of some logs, as one. Of what was done, only what is of some kinds, if any are named. */
const partOf = Effect.fnUntraced(function* (
  { before, ...filter }: TimelineFilter,
  kinds: ReadonlyArray<TimelineKind>,
  events?: ReadonlyArray<EventName>,
) {
  const { Activity, Call, Failure, Incoming: Arrived, Mail, Mistake } = TimelineEntry.cases;
  const since = before === undefined ? {} : { before };
  const asked = { ...filter, ...since };
  const logs = {
    Activity: () => Logs.activities(asked, events).pipe(marked((entry) => Activity.make(entry))),
    Call: () => Logs.calls(asked).pipe(marked((entry) => Call.make(entry))),
    Mail: () => Mails.log(asked).pipe(marked((entry) => Mail.make(entry))),
    Incoming: () => Incoming.list(asked).pipe(marked((entry) => Arrived.make(entry))),
    Failure: () =>
      Failures.logged({ ...filter, ...(before === undefined ? {} : { before: FailureId.make(before) }) }).pipe(
        marked((entry) => Failure.make(entry)),
      ),
    Mistake: () => Logs.mistakes(asked).pipe(marked((entry) => Mistake.make(entry))),
  };
  const parts = yield* Effect.forEach(kinds, (kind) => logs[kind](), { concurrency: 3 });
  const all = Array.flatMap(parts, (part) => part.entries);
  const open = Array.flatMap(all, (entry) => (entry._tag === "Failure" ? [entry.id] : []));
  // Work that waits for somebody to look at it stands there as itself. That it has failed is said again once it is off
  // the list.
  const isSaid = ({ activity }: ActivityEntry) =>
    activity._tag === "JobFailed" && Array.contains(open, activity.failureId);
  const entries = Array.sort(
    Array.filter(all, (entry) => entry._tag !== "Activity" || !isSaid(entry)),
    latestFirst,
  );
  return {
    entries: Array.take(entries, size),
    isLast: entries.length <= size && Array.every(parts, ({ isLast }) => isLast),
  } satisfies Page<TimelineEntry>;
});

/** What not every log knows, and which do. */
const known = {
  actor: ["Activity"],
  adminId: ["Activity"],
  program: ["Activity"],
  area: ["Activity"],
  event: ["Activity"],
  network: ["Activity"],
  module: ["Call"],
  mailAccountId: ["Mail", "Incoming"],
} as const satisfies Partial<Record<keyof TimelineFilter, ReadonlyArray<TimelineKind>>>;

/** The logs that know of all that is asked. What was done went well. */
const kindsFor = (filter: TimelineFilter): ReadonlyArray<TimelineKind> =>
  Array.filter(
    TimelineKind.literals,
    (kind) =>
      (filter.kind === undefined || filter.kind === kind) &&
      (filter.only === undefined || kind !== "Activity") &&
      Array.every(Struct.keys(known), (name) => filter[name] === undefined || Array.contains(known[name], kind)),
  );

/** What happened to anything at all, the latest first. */
export const list = Effect.fn("Timeline.list")((filter: TimelineFilter) => partOf(filter, kindsFor(filter)));

/** An entry of any log, with what else belongs to the same occasion. */
export const view = Effect.fn("Timeline.view")(function* (id: RecordId) {
  const { Activity, Call, Failure, Incoming: Arrived, Mail, Mistake } = TimelineView.cases;
  // No two entries have the same ID, whichever log they are of.
  const { entry, occasion } = yield* Effect.firstSuccessOf([
    Effect.map(Logs.activityOf(id), (found) => ({ ...found, entry: Activity.make(found.entry) })),
    Effect.map(Logs.callOf(id), (found) => ({ ...found, entry: Call.make(found.entry) })),
    Effect.map(Mails.logged(EmailLogId.make(id)), (found) => ({ ...found, entry: Mail.make(found.entry) })),
    Effect.map(Incoming.view(id), (found) => ({ ...found, entry: Arrived.make(found.entry) })),
    Effect.map(Failures.one(id), (found) => ({ ...found, entry: Failure.make(found.entry) })),
    Effect.map(Logs.mistakeOf(id), (found) => ({ ...found, entry: Mistake.make(found.entry) })),
  ]);
  const { entries } = occasion === null ? { entries: [] } : yield* list({ occasion });
  const related = Array.reverse(Array.filter(entries, (other) => other.id !== entry.id));
  return { entry, occasion: Array.isReadonlyArrayEmpty(related) ? null : occasion, related } satisfies TimelineRecord;
});

/**
 * What happened to one record, for whoever may see it. Whoever may not read
 * the logs learns what was done of the kinds of events that they may see, and
 * nothing of what other systems were asked or of what went wrong.
 */
export const of = Effect.fn("Timeline.of")(function* (kind: RelatedKind, id: string, { before, only }: HistoryFilter) {
  const { permissions } = yield* self;
  if (HashMap.isEmpty(yield* Search.shown(kind, [id]))) return yield* new NotFound();
  const filter = { about: id, ...(before === undefined ? {} : { before }) };
  return grants(permissions, "logs")
    ? yield* partOf(filter, only === undefined ? kindsFor(filter) : ["Activity", "Mail", "Failure"])
    : yield* partOf(
        filter,
        ["Activity"],
        Array.filter(EventName.literals, (event) => grants(permissions, needsOfEvent[event])),
      );
});
