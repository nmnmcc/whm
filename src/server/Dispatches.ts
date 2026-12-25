/**
 * Reports and exports that go out by themselves as one mail again and again. Whoever says what goes to whom must be
 * allowed to see all of it, for they could have it sent to themselves, and the same is true of the colleagues who get
 * it: one who may not see all of it any more gets it no longer.
 */
import { and, eq, lt } from "drizzle-orm";
import { Array, ByteSize, Data, DateTime, Effect, Option, pipe, Ref, Stream, Struct } from "effect";

import { type CalendarDate, ofInstant } from "#domain/CalendarDate";
import { type DispatchInput, type DispatchView, lastTime, needsOf, nextTime, spanFor } from "#domain/Dispatches";
import type { DispatchId } from "#domain/Ids";
import { covers, grants } from "#domain/Permission";
import { reports } from "#domain/Reports";
import { companyCountry } from "#domain/Settings";

import { Actor, system } from "./Actor.ts";
import { beyond } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Exports from "./Exports.ts";
import { mail } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import type { Enclosure } from "./mail/Enclosures.ts";
import { asked, audit, first, known, Office, office, operation } from "./Operation.ts";
import * as Reports from "./Reports.ts";
import * as Site from "./Site.ts";
import { requireOwn, self } from "./Staff.ts";
import { type Reads, wordingFor } from "./Wording.ts";

const { dispatchAdmins, dispatches, dispatchExports } = tables;

/** What goes out with each, and those of the staff who are to get it. */
const parts = {
  exports: { orderBy: { name: "asc", id: "asc" } },
  admins: { with: { role: true }, orderBy: { name: "asc", id: "asc" } },
} as const;

const one = (id: DispatchId) =>
  asked(Database.use(({ read }) => read.query.dispatches.findFirst({ where: { id }, with: parts })));
type Stored = Effect.Success<ReturnType<typeof one>>;

/** Whether somebody gets it: they still work here and may see all of it. */
const isReached = (dispatch: Stored, { disabled, role }: Stored["admins"][number]): boolean =>
  !disabled && role !== null && covers(role.permissions, needsOf(dispatch));

/** Those of the staff who get it. */
export const colleaguesOf = (dispatch: Stored) => Array.filter(dispatch.admins, (admin) => isReached(dispatch, admin));

/** Whom a mail with it goes to. */
export const subscribersOf = Effect.fn("Dispatches.subscribersOf")(function* (id: DispatchId) {
  const dispatch = yield* one(id);
  return { colleagues: colleaguesOf(dispatch), addresses: dispatch.addresses };
});

const viewOf = (dispatch: Stored, here: DateTime.Zoned): DispatchView => ({
  ...Struct.pick(dispatch, [
    "id",
    "reports",
    "rhythm",
    "hour",
    "period",
    "withFiles",
    "addresses",
    "enabled",
    "sentAt",
  ]),
  exports: Array.map(dispatch.exports, Struct.pick(["id", "name", "kind"])),
  colleagues: Array.map(dispatch.admins, (admin) => ({
    id: admin.id,
    name: admin.name,
    isReached: isReached(dispatch, admin),
  })),
  nextAt: dispatch.enabled ? Option.getOrNull(Option.map(nextTime(dispatch, here), DateTime.toUtc)) : null,
});

/** The hour of the operator. */
const here = Effect.map(Office, ({ now, settings }) => DateTime.setZone(now, settings.timeZone));

/** All of which the one who asks may see everything that goes out. */
export const list = Effect.gen(function* () {
  // The next time comes by itself.
  yield* beyond;
  const { read } = yield* Database;
  const { permissions } = yield* self;
  const now = yield* here;
  const found = yield* read.query.dispatches.findMany({ with: parts, orderBy: { id: "asc" } });
  return Array.flatMap(found, (dispatch) => (covers(permissions, needsOf(dispatch)) ? [viewOf(dispatch, now)] : []));
}).pipe(Effect.withSpan("Dispatches.list"));

/** Those of the staff who can get reports, as they may see any. */
export const recipients = Effect.gen(function* () {
  const { read } = yield* Database;
  const found = yield* read.query.admins.findMany({
    where: { disabled: false },
    columns: { id: true, name: true },
    with: { role: { columns: { permissions: true } } },
    orderBy: { name: "asc", id: "asc" },
  });
  return Array.flatMap(found, ({ role, ...colleague }) =>
    role !== null && grants(role.permissions, "reports") ? [colleague] : [],
  );
}).pipe(Effect.withSpan("Dispatches.recipients"));

/** What it is called in the log: what goes out, in the language of the operator. */
const titleOf = Effect.fnUntraced(function* ({ exports, reports: names }: Pick<Stored, "exports" | "reports">) {
  const { settings } = yield* Office;
  const { format, messages } = wordingFor(yield* readsOfOffice, settings);
  return format.list([
    ...Array.map(names, (name) => messages.report.report[name].title),
    ...Array.map(exports, ({ name }) => name),
  ]);
});

/** Files are made once for all who get them, for the spreadsheets of the country and the language of the operator. */
const readsOfOffice = Effect.map(Office, ({ settings }): Reads => ({
  language: settings.language,
  region: companyCountry(settings),
  timeZone: null,
}));

/** Says what goes out with it, and to whom. An address of somebody who works here stands for them, wherever they read next. */
const fill = Effect.fnUntraced(function* (id: DispatchId, input: DispatchInput) {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const theirs = yield* read.query.admins.findMany({
    where: { email: { in: [...input.addresses] } },
    columns: { id: true, email: true },
  });
  const colleagues = Array.union(input.colleagues, Array.map(theirs, Struct.get("id")));
  const addresses = Array.filter(input.addresses, (address) => !Array.some(theirs, ({ email }) => email === address));
  yield* writer.update(dispatches).set({ addresses }).where(eq(dispatches.id, id));
  yield* writer.delete(dispatchExports).where(eq(dispatchExports.dispatchId, id));
  yield* writer.delete(dispatchAdmins).where(eq(dispatchAdmins.dispatchId, id));
  if (Array.isReadonlyArrayNonEmpty(input.exports)) {
    yield* known(
      writer.insert(dispatchExports).values(Array.map(input.exports, (exportId) => ({ dispatchId: id, exportId }))),
    );
  }
  if (Array.isReadonlyArrayNonEmpty(colleagues)) {
    yield* known(
      writer.insert(dispatchAdmins).values(Array.map(colleagues, (adminId) => ({ dispatchId: id, adminId }))),
    );
  }
  const dispatch = yield* one(id);
  yield* requireOwn(needsOf(dispatch));
  if (!Array.every(dispatch.admins, (admin) => isReached(dispatch, admin))) return yield* refuse("not_for_assignee");
  return yield* audit({ _tag: "RecordSaved", record: "dispatch", name: yield* titleOf(dispatch) });
});

/** What of an input stands in a row of its own. Until now nobody wanted anything to go out. */
const rowOf = Effect.fnUntraced(function* (input: DispatchInput) {
  const { now } = yield* Office;
  return {
    ...Struct.pick(input, ["reports", "rhythm", "hour", "period", "withFiles", "addresses"]),
    settledAt: now,
  };
});

export const add = Effect.fn("Dispatches.add")(function* (input: DispatchInput) {
  const writer = yield* Writer;
  const { id } = yield* known(
    first(
      writer
        .insert(dispatches)
        .values(yield* rowOf(input))
        .returning({ id: dispatches.id }),
    ),
  );
  yield* fill(id, input);
  return id;
});

/** One that the one who acts may handle, as they may see all that goes out with it. */
const handled = Effect.fnUntraced(function* (id: DispatchId) {
  const writer = yield* Writer;
  yield* asked(first(writer.select({ id: dispatches.id }).from(dispatches).where(eq(dispatches.id, id)).for("update")));
  const dispatch = yield* one(id);
  yield* requireOwn(needsOf(dispatch));
  return dispatch;
});

export const edit = Effect.fn("Dispatches.edit")(function* (id: DispatchId, input: DispatchInput) {
  const writer = yield* Writer;
  yield* handled(id);
  yield* writer
    .update(dispatches)
    .set(yield* rowOf(input))
    .where(eq(dispatches.id, id));
  yield* fill(id, input);
});

/** Pauses it, or has it go on. What would have gone out meanwhile does not. */
export const turn = Effect.fn("Dispatches.turn")(function* (id: DispatchId, enabled: boolean) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const dispatch = yield* handled(id);
  yield* writer.update(dispatches).set({ enabled, settledAt: now }).where(eq(dispatches.id, id));
  yield* audit({ _tag: "RecordSaved", record: "dispatch", name: yield* titleOf(dispatch) });
});

export const remove = Effect.fn("Dispatches.remove")(function* (id: DispatchId) {
  const writer = yield* Writer;
  const dispatch = yield* handled(id);
  yield* writer.delete(dispatches).where(eq(dispatches.id, id));
  yield* audit({ _tag: "RecordDeleted", record: "dispatch", name: yield* titleOf(dispatch) });
});

/** Has the mail go out with the time counted from a day. */
const mailed = Effect.fnUntraced(function* (dispatch: Stored, day: CalendarDate) {
  yield* mail({ _tag: "Subscribers", dispatchId: dispatch.id }, { _tag: "StaffReports", dispatchId: dispatch.id, day });
  yield* audit({ _tag: "ReportsSent", reports: yield* titleOf(dispatch) });
});

/** Sends it now to all who get it. The next time stays as it is. */
export const send = Effect.fn("Dispatches.send")(function* (id: DispatchId) {
  const writer = yield* Writer;
  const { now, today } = yield* Office;
  const dispatch = yield* handled(id);
  yield* writer.update(dispatches).set({ sentAt: now }).where(eq(dispatches.id, id));
  yield* mailed(dispatch, today);
});

/** Sends all whose time has come. What was to go out several times while wsctl did not run goes out once. */
export const order = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now, settings } = yield* office;
  const zoned = DateTime.setZone(now, settings.timeZone);
  const found = yield* read.query.dispatches.findMany({ where: { enabled: true } });
  const due = Array.flatMap(found, (dispatch) =>
    pipe(
      lastTime(dispatch, zoned),
      Option.filter(DateTime.isGreaterThan(dispatch.settledAt)),
      Option.match({ onNone: () => [], onSome: (time) => [{ id: dispatch.id, time }] }),
    ),
  );
  yield* Effect.forEach(due, ({ id, time }) =>
    operation(
      Effect.gen(function* () {
        const writer = yield* Writer;
        const settledAt = DateTime.toUtc(time);
        const left = yield* writer
          .update(dispatches)
          .set({ settledAt, sentAt: now })
          .where(and(eq(dispatches.id, id), eq(dispatches.enabled, true), lt(dispatches.settledAt, settledAt)))
          .returning({ id: dispatches.id });
        if (Array.isReadonlyArrayNonEmpty(left)) yield* mailed(yield* one(id), ofInstant(time));
      }),
    ),
  );
}).pipe(Effect.provideService(Actor, system), Effect.withSpan("Dispatches.order"));

/** So much goes along with one mail at most, as many mailboxes take no more. */
const mostBytes = 10 * 1024 * 1024;

class TooLarge extends Data.TaggedError("TooLarge") {}

/**
 * What goes out with it when its time is counted from a day: each report and each export with what it comes to, and its
 * file unless there is no room for that any more.
 */
export const contentOf = Effect.fn("Dispatches.contentOf")(function* (id: DispatchId, day: CalendarDate) {
  const dispatch = yield* one(id);
  const reads = yield* readsOfOffice;
  const span = spanFor(dispatch.period, day);
  const room = yield* Ref.make(mostBytes);
  const enclosed = Effect.fnUntraced(function* <E, R>(
    file: Omit<Enclosure, "content"> & { readonly content: Stream.Stream<Uint8Array, E, R> },
  ) {
    const left = yield* Ref.get(room);
    const limited = Stream.limitBytes<E | TooLarge, R>(file.content, ByteSize.bytes(left), () =>
      Stream.fail(new TooLarge()),
    );
    const content = yield* Stream.mkUint8Array(limited).pipe(
      Effect.asSome,
      Effect.catchTag("TooLarge", () => Effect.succeedNone),
    );
    if (Option.isNone(content)) return { isTooLarge: true, file: null };
    yield* Ref.set(room, left - content.value.length);
    return { isTooLarge: false, file: { ...file, content: content.value } satisfies Enclosure };
  });
  const ofReports = yield* Effect.forEach(
    dispatch.reports,
    Effect.fnUntraced(function* (name) {
      return {
        name: { _tag: "Report", name } as const,
        sums: yield* Reports.totalsOf(name, span),
        ...(dispatch.withFiles
          ? yield* enclosed(yield* Reports.file(name, span, reads))
          : { isTooLarge: false, file: null }),
        link: yield* Site.staffReportPage(name, reports[name].span === null ? null : span),
      };
    }),
  );
  const ofExports = yield* Effect.forEach(
    dispatch.exports,
    Effect.fnUntraced(function* ({ id: exportId, name }) {
      const count = yield* Exports.count(exportId);
      return {
        name: { _tag: "Export", name } as const,
        sums: [{ column: null, cells: [{ _tag: "Count", value: count } as const] }],
        ...(yield* enclosed(yield* Exports.file(exportId, reads))),
        link: yield* Site.staffExportPage(exportId),
      };
    }),
  );
  return {
    /** None of what goes out is about some days if there are none. */
    span: Array.some(dispatch.reports, (name) => reports[name].span !== null) ? span : null,
    parts: [...ofReports, ...ofExports],
    /** Whoever does not work here comes to no page of the staff. */
    comeIn: Array.map(colleaguesOf(dispatch), ({ email }) => email),
  };
});
