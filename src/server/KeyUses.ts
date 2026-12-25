/**
 * What programs do with their keys. Every call counts, whether its answer was
 * made or kept, so the calls are counted where they come in. They are written
 * down together every few seconds, as nobody waits for that.
 */
import { and, inArray, lt, sql } from "drizzle-orm";
import { Array, Context, DateTime, Effect, Layer, MutableHashMap, MutableRef, Option, pipe, Schedule } from "effect";

import { addDays, ofInstant } from "#domain/CalendarDate";
import type { ApiKeyId } from "#domain/Ids";
import { type KeyUse, toldDays } from "#domain/Staff";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { office, onItsOwn } from "./Operation.ts";

const { apiKeys, keyDays } = tables;

/** The key with which a request came, once it is known, for what counts the request from outside. */
export const Shown = Context.Reference<MutableRef.MutableRef<ApiKeyId | null> | null>("wsctl/server/KeyUses/Shown", {
  defaultValue: () => null,
});

/** Tells which key the request came with that is being answered. */
export const show = (id: ApiKeyId): Effect.Effect<void> =>
  Effect.map(Shown, (shown) => {
    if (shown !== null) MutableRef.set(shown, id);
  });

/** The key that was shown so far. */
export const shown: Effect.Effect<ApiKeyId | null> = Effect.map(Shown, (one) =>
  one === null ? null : MutableRef.get(one),
);

/** What was not written down yet of a key. */
interface Counted {
  readonly calls: number;
  readonly refused: number;
  readonly took: number;
  readonly last: KeyUse;
}

const isRefused = (status: number): boolean => status >= 400;

export class KeyUses extends Context.Service<
  KeyUses,
  {
    /** Counts a call, and how long its answer took in milliseconds. */
    readonly count: (id: ApiKeyId, use: KeyUse, took: number) => Effect.Effect<void>;
    /** Writes down what was counted. It happens every few seconds by itself. */
    readonly write: Effect.Effect<void>;
  }
>()("wsctl/server/KeyUses") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const services = yield* Effect.context<Database>();
      const all = MutableHashMap.empty<ApiKeyId, Counted>();

      const write = Effect.gen(function* () {
        const counted = Array.fromIterable(all);
        if (!Array.isReadonlyArrayNonEmpty(counted)) return;
        MutableHashMap.clear(all);
        const { transaction } = yield* Database;
        const { settings } = yield* office;
        yield* transaction(
          Effect.gen(function* () {
            const writer = yield* Writer;
            // A key may be removed meanwhile, and what it did goes with it.
            const there = yield* writer
              .select({ id: apiKeys.id })
              .from(apiKeys)
              .where(
                inArray(
                  apiKeys.id,
                  Array.map(counted, ([id]) => id),
                ),
              )
              .for("key share");
            const rows = Array.flatMap(counted, ([keyId, { calls, last, refused, took }]) =>
              Array.some(there, ({ id }) => id === keyId)
                ? [
                    {
                      keyId,
                      day: ofInstant(DateTime.setZone(last.at, settings.timeZone)),
                      calls,
                      refused,
                      took,
                      lastAt: last.at,
                      lastFrom: last.from,
                      lastStatus: last.status,
                    },
                  ]
                : [],
            );
            if (!Array.isReadonlyArrayNonEmpty(rows)) return;
            yield* writer
              .insert(keyDays)
              .values(rows)
              .onConflictDoUpdate({
                target: [keyDays.keyId, keyDays.day],
                set: {
                  calls: sql`${keyDays.calls} + excluded.calls`,
                  refused: sql`${keyDays.refused} + excluded.refused`,
                  took: sql`${keyDays.took} + excluded.took`,
                  lastAt: sql`excluded.last_at`,
                  lastFrom: sql`excluded.last_from`,
                  lastStatus: sql`excluded.last_status`,
                },
              });
            // Older days are not shown. A key that nobody uses keeps its last ones, which say when that was.
            const today = ofInstant(DateTime.setZone(yield* DateTime.now, settings.timeZone));
            yield* writer.delete(keyDays).where(
              and(
                inArray(
                  keyDays.keyId,
                  Array.map(rows, ({ keyId }) => keyId),
                ),
                lt(keyDays.day, addDays(today, 1 - toldDays)),
              ),
            );
          }),
        );
      }).pipe(
        (effect) => onItsOwn(effect, "What programs did with their keys was not written down"),
        Effect.provideContext(services),
      );

      yield* Effect.addFinalizer(() => write);
      yield* write.pipe(Effect.repeat(Schedule.spaced("5 seconds")), Effect.forkScoped);

      return KeyUses.of({
        count: (id, last, took) =>
          Effect.sync(() => {
            const before = pipe(
              MutableHashMap.get(all, id),
              Option.getOrElse(() => ({ calls: 0, refused: 0, took: 0 })),
            );
            MutableHashMap.set(all, id, {
              calls: before.calls + 1,
              refused: before.refused + (isRefused(last.status) ? 1 : 0),
              took: before.took + took,
              last,
            });
          }),
        write,
      });
    }),
  );
}
