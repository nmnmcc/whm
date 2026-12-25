/** The credit notes and debit notes of all customers: who issued each of them, and what became of it. */
import { and, count, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { Array, Effect, Match, Number, Order, pipe, Struct } from "effect";

import type {
  CorrectionResult,
  CorrectionSummary,
  CorrectionSummaryFilter,
  StaffCorrectionEntry,
  StaffCorrectionFilter,
  StaffCorrectionSelection,
} from "#domain/Corrections";
import type { CorrectionId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import type { InvoiceName } from "#domain/Reference";
import type { CorrectionKind, InvoiceStatus } from "#domain/Vocabulary";

import { changeOf } from "./Corrections.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, containing } from "./database/Search.ts";
import { ofCustomer, ofInvoice } from "./Reference.ts";

const { admins, corrections, customers, invoices } = tables;

const yearOf = sql<string>`to_char(${corrections.issuedOn}, 'YYYY')`;

/** The condition that a filter makes. */
const meant = ({ currency, customerId, issuer, kind, search, year }: StaffCorrectionSelection) => {
  const like = search === undefined || search === "" ? undefined : containing(search);
  return and(
    kind === undefined ? undefined : eq(corrections.kind, kind),
    customerId === undefined ? undefined : eq(invoices.customerId, customerId),
    currency === undefined ? undefined : eq(customers.currency, currency),
    year === undefined ? undefined : eq(yearOf, year),
    issuer === undefined
      ? undefined
      : issuer === "system"
        ? sql`${corrections.adminId} is null`
        : eq(corrections.adminId, issuer),
    like === undefined
      ? undefined
      : or(
          ilike(corrections.number, like),
          ilike(corrections.reason, like),
          ilike(invoices.number, like),
          ilike(customers.name, like),
        ),
  );
};

/** The notes that match, for a query about something else of them. */
export const thoseThatMatch = (filter: StaffCorrectionSelection) =>
  Database.useSync(({ read }) =>
    read
      .select({ id: corrections.id })
      .from(corrections)
      .innerJoin(invoices, eq(invoices.id, corrections.invoiceId))
      .innerJoin(customers, eq(customers.id, invoices.customerId))
      .where(meant(filter)),
  );

/** The latest of those that match, each with the invoice that it corrects. */
export const newest = Effect.fn("CorrectionList.newest")(function* (filter: StaffCorrectionSelection, most: number) {
  const { read } = yield* Database;
  return yield* read
    .select(Struct.pick(corrections, ["id", "invoiceId", "number"]))
    .from(corrections)
    .where(inArray(corrections.id, yield* thoseThatMatch(filter)))
    .orderBy(desc(corrections.id))
    .limit(most);
});

interface Note {
  readonly id: CorrectionId;
  readonly kind: CorrectionKind;
  readonly returned: ReadonlyArray<unknown>;
  readonly granted: ReadonlyArray<unknown>;
  readonly invoice: {
    readonly status: InvoiceStatus;
    readonly replacedBy: typeof InvoiceName.Type | null;
    /** The last note about the invoice, which is the one that has ended it if it is over. */
    readonly corrections: ReadonlyArray<{ readonly id: CorrectionId }>;
  };
}

const resultOf = ({ granted, id, invoice, kind, returned }: Note): CorrectionResult => {
  if (kind === "debit_note") {
    return Match.value(invoice.status).pipe(
      Match.withReturnType<CorrectionResult>(),
      Match.whenOr("draft", "unpaid", () => ({ _tag: "Unpaid" })),
      Match.when("cancelled", () => ({ _tag: "Cancelled" })),
      Match.whenOr("paid", "refunded", () => ({ _tag: "Paid" })),
      Match.exhaustive,
    );
  }
  const isLast = Array.some(invoice.corrections, (last) => last.id === id);
  if (isLast && invoice.replacedBy !== null) return { _tag: "Replaced", by: invoice.replacedBy };
  if (Array.isReadonlyArrayNonEmpty(returned)) return { _tag: "Refunded" };
  if (Array.isReadonlyArrayNonEmpty(granted)) return { _tag: "Credited" };
  return { _tag: isLast && invoice.status === "cancelled" ? "Cancelled" : "Deducted" };
};

/** The notes that match, the latest first. */
export const list = Effect.fn("CorrectionList.list")(function* ({ before, ...filter }: StaffCorrectionFilter) {
  const { read } = yield* Database;
  const matching = yield* thoseThatMatch(filter);
  const found = yield* read.query.corrections.findMany({
    columns: { id: true, kind: true, number: true, issuedOn: true, reason: true, total: true },
    where: { id: after(before), RAW: ({ id }) => inArray(id, matching) },
    with: {
      admin: { columns: { name: true } },
      returned: { columns: { invoiceId: true }, limit: 1 },
      granted: { columns: { id: true }, limit: 1 },
      invoice: {
        columns: { id: true, number: true, status: true },
        with: {
          customer: ofCustomer,
          replacedBy: ofInvoice,
          corrections: { columns: { id: true }, orderBy: { id: "desc" }, limit: 1 },
        },
      },
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(
    Array.map(found, (note): StaffCorrectionEntry => {
      const { money: currency, ...customer } = note.invoice.customer;
      return {
        ...Struct.pick(note, ["id", "kind", "number", "issuedOn", "reason"]),
        amount: { amount: changeOf(note.kind, note.total), currency },
        invoice: { id: note.invoice.id, number: note.invoice.number ?? "" },
        customer,
        admin: note.admin?.name ?? null,
        result: resultOf(note),
      };
    }),
  );
});

/** How many there are of each kind, and by what the list can be narrowed down. */
export const summary = Effect.fn("CorrectionList.summary")(function* (filter: CorrectionSummaryFilter) {
  const { read } = yield* Database;
  const parts = yield* read
    .select({ kind: corrections.kind, year: yearOf, id: corrections.adminId, name: admins.name, count: count() })
    .from(corrections)
    .leftJoin(admins, eq(admins.id, corrections.adminId))
    .where(inArray(corrections.id, yield* thoseThatMatch(filter)))
    .groupBy(corrections.kind, yearOf, corrections.adminId, admins.name);
  const of = (...kinds: ReadonlyArray<CorrectionKind>) =>
    Number.sumAll(Array.map(parts, (part) => (Array.contains(kinds, part.kind) ? part.count : 0)));
  return {
    all: of("credit_note", "debit_note"),
    credit_note: of("credit_note"),
    debit_note: of("debit_note"),
    years: pipe(Array.map(parts, Struct.get("year")), Array.dedupe, Array.sortBy(Order.flip(Order.String))),
    issuers: pipe(
      Array.flatMap(parts, ({ id, name }) => (id === null || name === null ? [] : [{ id, name }])),
      Array.dedupeWith((one, other) => one.id === other.id),
      Array.sortBy(Order.mapInput(Order.String, ({ name }) => name)),
    ),
  } satisfies CorrectionSummary;
});
