/**
 * What registrars know of domains and what was recorded can differ: somebody
 * has renewed a domain elsewhere, or moved it away. Each difference is written
 * down, whether the record follows it or staff shall decide, and staff get
 * them summed up once a day.
 */
import { eq, isNull } from "drizzle-orm";
import { Array, Effect, Option } from "effect";

import { differing, type DomainFacts, type DomainFinding, type DomainFindingFilter } from "#domain/Domains";
import type { DomainId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";

import { Database, Writer } from "./database/Database.ts";
import { domainFindings } from "./database/schema/index.ts";
import { after, given } from "./database/Search.ts";
import { mailStaff } from "./Jobs.ts";
import { audit, Office } from "./Operation.ts";
import { ofCustomer } from "./Reference.ts";

const isSame = (one: DomainFacts, other: DomainFacts) => differing(one, other).length === 0;

interface Comparison {
  readonly recorded: DomainFacts;
  readonly found: DomainFacts;
  /** Whether the record follows the registrar now. */
  readonly isTaken: boolean;
}

/**
 * Writes down where a registrar differs. What staff have not decided about is
 * replaced, and gone if there is no difference any more. They are not told
 * twice of the same.
 */
export const note = Effect.fn("Findings.note")(function* (
  domainId: DomainId,
  { found, isTaken, recorded }: Comparison,
) {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const { now } = yield* Office;
  const open = Option.fromUndefinedOr(
    yield* read.query.domainFindings.findFirst({ where: { domainId, isTaken: false } }),
  );
  const isKnown =
    !isTaken && Option.exists(open, (known) => isSame(known.found, found) && isSame(known.recorded, recorded));
  if (isKnown) return;
  if (Option.isSome(open)) yield* writer.delete(domainFindings).where(eq(domainFindings.id, open.value.id));
  if (isSame(recorded, found)) return;
  yield* writer.insert(domainFindings).values({ domainId, recorded, found, isTaken, foundAt: now });
});

/** What was found since staff were told last. */
export const untold = Database.use(({ read }) =>
  read.query.domainFindings.findMany({
    where: { toldOn: { isNull: true } },
    columns: { domainId: true },
    orderBy: { id: "asc" },
  }),
);

/** Tells staff of what was found since they were told last, if there is anything, and answers how much that is. */
export const sumUp = Effect.gen(function* () {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const found = (yield* untold).length;
  if (found === 0) return 0;
  yield* writer.update(domainFindings).set({ toldOn: today }).where(isNull(domainFindings.toldOn));
  yield* mailStaff({ _tag: "StaffDomains", day: today });
  yield* audit({ _tag: "DomainsDiffer", domains: found });
  return found;
}).pipe(Effect.withSpan("Findings.sumUp"));

/** What was found, the latest first. */
export const list = Effect.fn("Findings.list")(function* ({ before, only }: DomainFindingFilter) {
  const { read } = yield* Database;
  const found = yield* read.query.domainFindings.findMany({
    where: { id: after(before), isTaken: given(only === undefined ? undefined : false) },
    columns: { id: true, recorded: true, found: true, isTaken: true, foundAt: true },
    with: { domain: { columns: { id: true, name: true }, with: { customer: ofCustomer } } },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(
    Array.map(found, ({ domain: { customer, ...domain }, ...finding }): DomainFinding => ({
      ...finding,
      domain,
      customer,
    })),
  );
});
