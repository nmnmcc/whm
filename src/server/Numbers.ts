/** The numbers of documents. Each kind counts for itself, without gaps. */
import { eq } from "drizzle-orm";
import { Array, Effect, Predicate, Result } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import { Refused } from "#domain/Errors";
import * as Numbering from "#domain/Numbering";
import type { Settings } from "#domain/Settings";
import type { DocumentKind } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { asked, audit, Office } from "./Operation.ts";

const { counters } = tables;
type Counter = typeof counters.$inferSelect;

/** The sequences that are in use. */
const seriesOf = (settings: Settings): Readonly<Record<DocumentKind, Numbering.Series | null>> => ({
  invoice: settings.invoiceNumbers,
  proforma: settings.proformaNumbers,
  credit_note: settings.creditNoteNumbers,
  debit_note: settings.debitNoteNumbers,
});

/**
 * The next number, and the day by which it counts. That never goes back, also
 * if the operator moves to another time zone.
 */
const after = ({ last, lastOn }: Counter, series: Numbering.Series, today: CalendarDate.CalendarDate) => {
  const day = CalendarDate.max(lastOn ?? today, today);
  const isAnew = Predicate.isNotNull(lastOn) && Numbering.isAnew(series, lastOn, day);
  return { day, next: isAnew ? 1 : last + 1 };
};

const counterOf = (found: ReadonlyArray<Counter>, document: DocumentKind) =>
  Effect.orDie(Effect.fromOption(Array.findFirst(found, (counter) => counter.document === document)));

/** Locks all counters, so that two operations that need several of them do not wait for each other. */
const locked = Writer.use((writer) => writer.select().from(counters).orderBy(counters.document).for("update"));

/**
 * Takes the next number of a kind of document, for one of today. What has no numbers of its own counts with the
 * invoices.
 */
export const take = Effect.fn("Numbers.take")(function* (document: DocumentKind) {
  const writer = yield* Writer;
  const { settings, today } = yield* Office;
  const own = seriesOf(settings)[document];
  const [counting, series] = own === null ? (["invoice", settings.invoiceNumbers] as const) : [document, own];
  const { day, next } = after(yield* counterOf(yield* locked, counting), series, today);
  yield* writer.update(counters).set({ last: next, lastOn: day }).where(eq(counters.document, counting));
  return Numbering.write(series, next, day);
});

/** The next number of each sequence that is in use. */
export const list = Effect.fn("Numbers.list")(function* () {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  const found = yield* read.select().from(counters).orderBy(counters.document);
  return Array.filterMap(found, (counter) => {
    const series = seriesOf(settings)[counter.document];
    if (series === null) return Result.failVoid;
    const { day, next } = after(counter, series, today);
    const entry: Numbering.NextNumber = {
      document: counter.document,
      next,
      written: Numbering.write(series, next, day),
    };
    return Result.succeed(entry);
  });
});

/** Lets the numbers of a sequence go on from a higher one, as for an operator who has used other numbers before. */
export const advance = Effect.fn("Numbers.advance")(function* (
  document: DocumentKind,
  { next }: Numbering.NumberChange,
) {
  const writer = yield* Writer;
  const { settings, today } = yield* Office;
  const series = yield* asked(Effect.succeed(seriesOf(settings)[document] ?? undefined));
  const due = after(yield* counterOf(yield* locked, document), series, today);
  if (next < due.next) return yield* new Refused({ rule: "number_given" });
  yield* writer
    .update(counters)
    .set({ last: next - 1, lastOn: due.day })
    .where(eq(counters.document, document));
  return yield* audit({ _tag: "NumberAdvanced", document, number: Numbering.write(series, next, due.day) });
});
