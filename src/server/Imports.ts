/**
 * Takes over the records of a provider who has used another system. The files are checked as a whole before anything is
 * written, and then everything is written in one transaction or nothing is. Which record there each one here was is kept,
 * so files can be read again: what came before is left as it is here.
 *
 * Nobody is written to, no account at a panel is touched, and nothing is ordered at a registrar: what is taken over is
 * there already.
 */
import { and, desc, eq, lt } from "drizzle-orm";
import { Array, Data, Effect, Option, Record, String, Struct } from "effect";

import {
  choiceIn,
  type ImportCount,
  type ImportEntry,
  ImportKind,
  type ImportMode,
  type ImportPlan,
  type ImportReport,
  type ImportView,
  type OriginSearch,
} from "#domain/Imports";
import { pageOf, size } from "#domain/Page";

import { Actor, adminId } from "./Actor.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { type Ground, survey } from "./imports/Ground.ts";
import * as Holdings from "./imports/Holdings.ts";
import { money } from "./imports/Money.ts";
import * as People from "./imports/People.ts";
import { type Files, read, type Tables } from "./imports/Reading.ts";
import { sumsOf } from "./imports/Sums.ts";
import * as Tickets from "./imports/Tickets.ts";
import { type Judged, remember, write } from "./imports/Writing.ts";
import { throughout } from "./Lease.ts";
import * as Numbers from "./Numbers.ts";
import { audit, Office, operation } from "./Operation.ts";

export { names } from "./imports/Ground.ts";
export type { Files } from "./imports/Reading.ts";

/** Ends the transaction of an import that was only tried, so that nothing of it stays. */
class Tried extends Data.TaggedError("Tried")<{ readonly report: ImportReport }> {}

/** Judges every record, in the order in which they need each other. */
const judge = Effect.fnUntraced(function* (ground: Ground, files: Tables, source: string) {
  const customers = yield* People.customers(ground, files);
  const contacts = yield* People.contacts(ground, files, customers);
  const services = yield* Holdings.services(ground, files, customers);
  const domains = yield* Holdings.domains(ground, files, customers);
  return {
    customers,
    contacts,
    services,
    domains,
    money: yield* money(ground, files, customers, services, domains, source),
    conversations: yield* Tickets.tickets(ground, files, customers, services),
  } satisfies Judged;
});

const entriesOf = ({ contacts, conversations, customers, domains, money: { invoices, payments }, services }: Judged) =>
  Array.flatMap(
    [customers, contacts, services, domains, invoices, payments, conversations.tickets, conversations.messages],
    ({ entries }) => entries,
  );

const countsOf = (entries: ReadonlyArray<ImportEntry>): ReadonlyArray<ImportCount> =>
  Array.map(ImportKind.literals, (kind) => {
    const own = Array.filter(entries, (entry) => entry.kind === kind);
    const count = (outcome: ImportEntry["outcome"]) => Array.countBy(own, (entry) => entry.outcome === outcome);
    return { kind, added: count("added"), known: count("known"), changed: count("changed"), refused: count("refused") };
  });

/**
 * What stands in the files where one of a few things belongs, and is none of them. A record is refused for it, or goes
 * without it.
 */
const unassignedIn = (files: Tables, entries: ReadonlyArray<ImportEntry>): ImportReport["unassigned"] => {
  const cells = Record.map(files, (rows) => new Map(Array.map(rows, (row) => [row.line, row.cells])));
  const wrong = Array.flatMap(entries, ({ kind, line: own, problems, remarks }) => [
    ...Array.flatMap(problems, ({ column, fault, file, line }) =>
      fault._tag === "Unassigned" || fault._tag === "Field" ? [{ file, line, column }] : [],
    ),
    ...Array.flatMap(remarks, (remark) =>
      remark._tag === "LeftOut" && own !== null ? [{ file: kind, line: own, column: remark.column }] : [],
    ),
  ]);
  const found = Array.flatMap(wrong, ({ column, file, line }) => {
    if (column === null || Option.isNone(choiceIn(file, column))) return [];
    const value = String.trim(cells[file].get(line)?.[column] ?? "");
    return String.isEmpty(value) ? [] : [{ file, column, value }];
  });
  const each = new Map(Array.map(found, (one) => [`${one.file}.${one.column}.${one.value}`, one]));
  return Array.fromIterable(each.values());
};

const attempt = Effect.fnUntraced(function* (files: Files, plan: ImportPlan, mode: ImportMode) {
  const { settings } = yield* Office;
  const { source, timeZone = settings.timeZone } = plan;
  const { faults, ignored, tables: rows } = yield* read(files, plan, timeZone);
  const nothing: ImportReport = {
    source,
    ...mode,
    isDone: false,
    id: null,
    faults,
    ignored,
    unassigned: [],
    counts: [],
    sums: [],
    numbers: [],
    entries: [],
  };
  if (Array.isReadonlyArrayNonEmpty(faults)) return nothing;

  const ground = yield* survey(source, rows);
  const judged = yield* judge(ground, rows, source);
  const entries = entriesOf(judged);
  const counts = countsOf(entries);
  const seen = { ...nothing, counts, entries, unassigned: unassignedIn(rows, entries) };
  const isWhole = Array.every(counts, ({ refused }) => refused === 0);
  if (!isWhole && !mode.isPartial && !mode.isTrial) return seen;

  yield* write(judged);
  const numbers = yield* Numbers.follow(
    Array.flatMap(judged.money.invoices.coming, ({ value: { invoice } }) =>
      Array.filter([invoice.number, invoice.proforma], (number) => number !== null),
    ),
  );
  const sums = yield* sumsOf(ground, rows, judged);
  const added = Array.reduce(counts, 0, (sum, count) => sum + count.added);
  const report = { ...seen, sums, numbers };
  if (added === 0) return report;
  const id = yield* remember(judged, { source, adminId: Option.getOrNull(adminId(yield* Actor)), counts, sums });
  yield* audit({ _tag: "ImportDone", source, added });
  if (!mode.isTrial) return { ...report, isDone: true, id };
  yield* Database.use(({ hold }) => hold);
  return yield* new Tried({ report });
});

/**
 * Takes over what the files say, or only tries to. A trial does everything as in earnest and then takes it back, so the
 * database has its say as well. If something is wrong with any record, nothing is taken over unless that was asked for.
 */
export const perform = Effect.fn("Imports.perform")((files: Files, plan: ImportPlan, mode: ImportMode) =>
  operation(attempt(files, plan, mode)).pipe(
    Effect.catchTag("Tried", ({ report }) => Effect.succeed(report)),
    throughout("import"),
  ),
);

/** The imports that were done, the newest first. */
export const list = Effect.gen(function* () {
  const { read: from } = yield* Database;
  const found = yield* from.query.imports.findMany({
    with: { admin: { columns: { id: true, name: true } } },
    orderBy: { id: "desc" },
  });
  return Array.map(found, (done): ImportView => Struct.omit(done, ["adminId"]));
}).pipe(Effect.withSpan("Imports.list"));

/** Where records here came from, the newest record first. */
export const origins = Effect.fn("Imports.origins")(function* ({ before, importId, kind, record }: OriginSearch) {
  const { read: from } = yield* Database;
  const { origins: table } = tables;
  const found = yield* from
    .select({
      source: table.source,
      kind: table.kind,
      id: table.foreignId,
      record: table.recordId,
      importId: table.importId,
    })
    .from(table)
    .where(
      and(
        importId === undefined ? undefined : eq(table.importId, importId),
        kind === undefined ? undefined : eq(table.kind, kind),
        record === undefined ? undefined : eq(table.recordId, record),
        before === undefined ? undefined : lt(table.recordId, before),
      ),
    )
    .orderBy(desc(table.recordId))
    .limit(size + 1);
  return pageOf(found);
});
