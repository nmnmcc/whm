/**
 * What happened, from all logs in one list: who did what, what other systems
 * were asked, which mails went out, and which work was given up. The ID of an
 * entry tells its age, whichever log it is from.
 */
import { Array, Effect, HashMap, Order } from "effect";

import { NotFound } from "#domain/Errors";
import { EventName, needsOfEvent } from "#domain/Hooks";
import { ActivityId, EmailLogId, FailureId, ModuleLogId } from "#domain/Ids";
import { type HistoryFilter, TimelineEntry, type TimelineFilter, TimelineKind } from "#domain/Logs";
import type { RelatedKind } from "#domain/Matter";
import { type Page, size } from "#domain/Page";
import { grants } from "#domain/Permission";

import * as Failures from "./Failures.ts";
import * as Logs from "./Logs.ts";
import * as Mails from "./Mails.ts";
import * as Search from "./Search.ts";
import { self } from "./Staff.ts";

const latestFirst = Order.flip(Order.mapInput(Order.String, ({ id }: TimelineEntry) => id));

/** An entry of one log is a place in all of them. */
const since = <Id>(ids: { readonly make: (id: string) => Id }, before: string | undefined) =>
  before === undefined ? {} : { before: ids.make(before) };

const marked =
  <A>(mark: (entry: A) => TimelineEntry) =>
  <E, R>(part: Effect.Effect<Page<A>, E, R>) =>
    Effect.map(part, ({ entries, isLast }): Page<TimelineEntry> => ({ entries: Array.map(entries, mark), isLast }));

/** A part of some logs, as one. Of what was done, only what is of some kinds, if any are named. */
const partOf = Effect.fnUntraced(function* (
  { before, ...filter }: Omit<TimelineFilter, "kind">,
  kinds: ReadonlyArray<TimelineKind>,
  events?: ReadonlyArray<EventName>,
) {
  const { Activity, Call, Failure, Mail } = TimelineEntry.cases;
  const logs = {
    Activity: () =>
      Logs.activities({ ...filter, ...since(ActivityId, before) }, events).pipe(
        marked((entry) => Activity.make(entry)),
      ),
    Call: () => Logs.calls({ ...filter, ...since(ModuleLogId, before) }).pipe(marked((entry) => Call.make(entry))),
    Mail: () => Mails.log({ ...filter, ...since(EmailLogId, before) }).pipe(marked((entry) => Mail.make(entry))),
    Failure: () =>
      Failures.list({ ...filter, ...since(FailureId, before) }).pipe(marked((entry) => Failure.make(entry))),
  };
  const parts = yield* Effect.forEach(kinds, (kind) => logs[kind](), { concurrency: 3 });
  const entries = Array.sort(
    Array.flatMap(parts, (part) => part.entries),
    latestFirst,
  );
  return {
    entries: Array.take(entries, size),
    isLast: entries.length <= size && Array.every(parts, ({ isLast }) => isLast),
  } satisfies Page<TimelineEntry>;
});

/** What happened to anything at all, the latest first. */
export const list = Effect.fn("Timeline.list")(({ kind, ...filter }: TimelineFilter) =>
  partOf(filter, kind === undefined ? TimelineKind.literals : [kind]),
);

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
    ? yield* partOf(filter, only === undefined ? TimelineKind.literals : ["Activity", "Mail", "Failure"])
    : yield* partOf(
        filter,
        ["Activity"],
        Array.filter(EventName.literals, (event) => grants(permissions, needsOfEvent[event])),
      );
});
