/** The numbers of documents. Each kind counts for itself, without gaps. */
import { eq, inArray } from "drizzle-orm";
import { Array, Effect, Option, Predicate, Result, Schema } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import { Refused } from "#domain/Errors";
import * as Numbering from "#domain/Numbering";
import type { Settings } from "#domain/Settings";
import type { RuleName } from "#domain/SettingsVersions";
import { DocumentKind } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { audit, Office } from "./Operation.ts";

const { counters } = tables;
type Counter = typeof counters.$inferSelect;

/** The rule that has the sequence of a kind of document. */
export const ruleOf = {
  invoice: "invoiceNumbers",
  proforma: "proformaNumbers",
  credit_note: "creditNoteNumbers",
  debit_note: "debitNoteNumbers",
} as const satisfies Record<DocumentKind, RuleName>;

/** The sequence of a kind of document, if it has one. */
export const seriesOf = (settings: Settings, document: DocumentKind): Numbering.Series | null =>
  settings[ruleOf[document]];

/**
 * The next number, and the day by which it counts. That never goes back, also
 * if the operator moves to another time zone.
 */
export const after = (
  { last, lastOn }: Pick<Counter, "last" | "lastOn">,
  series: Numbering.Series,
  today: CalendarDate.CalendarDate,
) => {
  const day = CalendarDate.max(lastOn ?? today, today);
  const isAnew = Predicate.isNotNull(lastOn) && Numbering.isAnew(series, lastOn, day);
  return { day, next: isAnew ? 1 : last + 1 };
};

export const counterOf = (found: ReadonlyArray<Counter>, document: DocumentKind) =>
  Effect.orDie(Effect.fromOption(Array.findFirst(found, (counter) => counter.name === document)));

/** Locks the counters of all documents, so that two operations that need several of them do not wait for each other. */
const locked = Writer.use((writer) =>
  writer
    .select()
    .from(counters)
    .where(inArray(counters.name, DocumentKind.literals))
    .orderBy(counters.name)
    .for("update"),
);

/**
 * Takes the next number of a kind of document, for one of today. What has no numbers of its own counts with the
 * invoices.
 */
export const take = Effect.fn("Numbers.take")(function* (document: DocumentKind) {
  const writer = yield* Writer;
  const { settings, today } = yield* Office;
  const own = seriesOf(settings, document);
  const [counting, series] = own === null ? (["invoice", settings.invoiceNumbers] as const) : [document, own];
  const { day, next } = after(yield* counterOf(yield* locked, counting), series, today);
  yield* writer.update(counters).set({ last: next, lastOn: day }).where(eq(counters.name, counting));
  return Numbering.write(series, next, day);
});

/** The next number of each sequence that is in use. */
export const list = Effect.fn("Numbers.list")(function* () {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  const found = yield* read.select().from(counters).orderBy(counters.name);
  return Array.filterMap(found, ({ name: document, ...counter }) => {
    if (!Schema.is(DocumentKind)(document)) return Result.failVoid;
    const series = seriesOf(settings, document);
    if (series === null) return Result.failVoid;
    const { day, next } = after(counter, series, today);
    const entry: Numbering.NextNumber = {
      document,
      next,
      written: Numbering.write(series, next, day),
    };
    return Result.succeed(entry);
  });
});

/** Lets the numbers of a sequence go on from a higher one, as for an operator who has used other numbers before. */
export const advance = Effect.fn("Numbers.advance")(function* (
  document: DocumentKind,
  series: Numbering.Series,
  next: number,
) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const due = after(yield* counterOf(yield* locked, document), series, today);
  if (next < due.next) return yield* new Refused({ rule: "number_given" });
  if (next === due.next) return undefined;
  yield* writer
    .update(counters)
    .set({ last: next - 1, lastOn: due.day })
    .where(eq(counters.name, document));
  return yield* audit({ _tag: "NumberAdvanced", document, number: Numbering.write(series, next, due.day) });
});

/**
 * Lets the numbers go on behind those that another system has given, where a sequence here would come to one of them.
 * Answers with those that go on from elsewhere now.
 */
export const follow = Effect.fn("Numbers.follow")(function* (written: ReadonlyArray<string>) {
  const { settings, today } = yield* Office;
  const followed = yield* Effect.filter(yield* list(), ({ document, next }) => {
    const series = seriesOf(settings, document);
    if (series === null) return Effect.succeed(false);
    const last = Array.reduce(written, 0, (highest, each) =>
      Math.max(
        highest,
        Option.getOrElse(Numbering.read(series, each, today), () => 0),
      ),
    );
    return last < next ? Effect.succeed(false) : Effect.as(advance(document, series, last + 1), true);
  });
  return Array.filter(yield* list(), ({ document }) => Array.some(followed, (each) => each.document === document));
});
