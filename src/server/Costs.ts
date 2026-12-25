/**
 * What registrars ask of the operator for extensions. They are asked once a day
 * and whenever staff want it. What they said is kept, and what they have
 * changed since the time before is written down.
 */
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { Array, Effect, Equal, HashMap, HashSet, Option, pipe, Struct } from "effect";

import { type Asked, Kind } from "#domain/Costs";
import type { RegistrarName } from "#domain/Modules";
import type { CurrencyCode, Extension } from "#domain/Text";

import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import { costChanges, costReadings, registrarCosts, tlds } from "./database/schema/index.ts";
import * as Modules from "./Modules.ts";
import { audit, Office } from "./Operation.ts";
import { abilitiesOf } from "./plugins/Registry.ts";
import { offered } from "./Registrars.ts";

/** How many rows are written at once, as a statement takes only so many values. */
const atOnce = 1000;

interface AskedFor {
  readonly tld: Extension;
  readonly costs: Asked;
}

/** The registrars in use that tell what they ask. */
export const tellers = Effect.flatMap(
  Modules.registrarsInUse,
  Effect.filter((name) =>
    Effect.map(abilitiesOf(name), (abilities) => abilities !== null && Array.contains(abilities, "prices")),
  ),
).pipe(Effect.withSpan("Costs.tellers"));

/** Asks a registrar for its whole list of prices. */
export const listOf = Effect.fn("Costs.listOf")(function* (name: RegistrarName) {
  const registrar = yield* Modules.registrar(name);
  const prices = yield* offered(registrar.prices);
  const found = yield* prices.pipe(Modules.logged(name, "prices", "", Modules.nothing));
  return Array.map(found, ({ extension: tld, register, renew, restore, transfer }): AskedFor => ({
    tld,
    costs: { register, transfer, renew, redemption: restore },
  }));
});

/** Keeps what a registrar asks now, and answers for which extensions it asks something else than before. */
export const note = Effect.fn("Costs.note")(function* (registrar: RegistrarName, found: ReadonlyArray<AskedFor>) {
  const writer = yield* Writer;
  const { now: readAt } = yield* Office;
  // Whoever takes in the same list at the same time waits here.
  yield* writer
    .insert(costReadings)
    .values({ registrar, readAt })
    .onConflictDoUpdate({ target: costReadings.registrar, set: { readAt } });
  const kept = yield* writer.select().from(registrarCosts).where(eq(registrarCosts.registrar, registrar));
  const before = HashMap.fromIterable(Array.map(kept, ({ costs, tld }) => [tld, costs] as const));
  const after = HashMap.fromIterable(Array.map(found, ({ costs, tld }) => [tld, costs] as const));

  const fresh = Array.filter(found, ({ costs, tld }) => !Equal.equals(HashMap.get(before, tld), Option.some(costs)));
  yield* Effect.forEach(
    Array.chunksOf(fresh, atOnce),
    (some) =>
      writer
        .insert(registrarCosts)
        .values(Array.map(some, (one) => ({ ...one, registrar })))
        .onConflictDoUpdate({
          target: [registrarCosts.registrar, registrarCosts.tld],
          set: { costs: sql`excluded.costs` },
        }),
    { discard: true },
  );
  const gone = Array.filter(Array.map(kept, Struct.get("tld")), (tld) => !HashMap.has(after, tld));
  yield* writer
    .delete(registrarCosts)
    .where(and(eq(registrarCosts.registrar, registrar), inArray(registrarCosts.tld, gone)));

  const changes = Array.flatMap(kept, ({ costs, tld }) => {
    const now = Option.getOrNull(HashMap.get(after, tld));
    return Array.flatMap(Kind.literals, (kind) => {
      const is = now?.[kind] ?? null;
      return Equal.equals(costs[kind], is)
        ? []
        : [{ registrar, tld, kind, before: costs[kind], after: is, changedAt: readAt }];
    });
  });
  if (!Array.isReadonlyArrayNonEmpty(changes)) return [];
  yield* Effect.forEach(Array.chunksOf(changes, atOnce), (some) => writer.insert(costChanges).values(some), {
    discard: true,
  });
  const extensions = Array.dedupe(Array.map(changes, Struct.get("tld")));
  yield* audit({ _tag: "CostsChanged", registrar: yield* Modules.nameOf(registrar), extensions: extensions.length });
  return extensions;
});

/** The registrars that tell what they ask, and what is known of it. */
export const registrarsAsked = Effect.gen(function* () {
  const { read } = yield* Database;
  const names = yield* tellers;
  const known = HashSet.fromIterable(Array.map(yield* Currencies.list, Struct.get("code")));
  const readings = yield* read.query.costReadings.findMany();
  const unsold = yield* read
    .select({ registrar: registrarCosts.registrar, count: sql<number>`count(*)::int` })
    .from(registrarCosts)
    .leftJoin(tlds, eq(tlds.tld, registrarCosts.tld))
    .where(isNull(tlds.tld))
    .groupBy(registrarCosts.registrar);
  const asked = yield* read
    .selectDistinct({
      registrar: registrarCosts.registrar,
      currency: sql<CurrencyCode>`jsonb_path_query(${registrarCosts.costs}, '$.*.currency') #>> '{}'`,
    })
    .from(registrarCosts);
  return Array.map(names, (registrar) => ({
    registrar,
    readAt: pipe(
      Array.findFirst(readings, (one) => one.registrar === registrar),
      Option.match({ onNone: () => null, onSome: Struct.get("readAt") }),
    ),
    unsold: pipe(
      Array.findFirst(unsold, (one) => one.registrar === registrar),
      Option.match({ onNone: () => 0, onSome: Struct.get("count") }),
    ),
    withoutRate: Array.flatMap(asked, (one) =>
      one.registrar === registrar && !HashSet.has(known, one.currency) ? [one.currency] : [],
    ),
  }));
}).pipe(Effect.withSpan("Costs.registrarsAsked"));
