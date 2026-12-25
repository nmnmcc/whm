/**
 * How often somebody was turned away by a block, and how often people were asked to show that they are there. Programs
 * bring this about by the thousand, so it is counted here and written down together every few seconds: being refused makes
 * the database work for nobody.
 */
import { inArray, lt, sql } from "drizzle-orm";
import { Array, Context, DateTime, Effect, Layer, MutableHashMap, Option, Schedule } from "effect";

import { toldDays } from "#domain/Blocks";
import { addDays, ofInstant } from "#domain/CalendarDate";
import type { CaptchaPlace } from "#domain/Captcha";
import type { BlockId } from "#domain/Ids";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { office, onItsOwn } from "./Operation.ts";

const { blockDays, blocks, captchaDays } = tables;

interface Hits {
  readonly hits: number;
  readonly lastAt: DateTime.Utc;
}

interface Checks {
  readonly asked: number;
  readonly passed: number;
}

/** Takes out all that was counted so far. */
const taken = <Key, Count>(all: MutableHashMap.MutableHashMap<Key, Count>) =>
  Effect.sync(() => {
    const counted = Array.fromIterable(all);
    MutableHashMap.clear(all);
    return counted;
  });

const writeHits = Effect.fnUntraced(function* (counted: ReadonlyArray<readonly [BlockId, Hits]>) {
  const writer = yield* Writer;
  const { settings } = yield* office;
  const ids = Array.map(counted, ([id]) => id);
  // A block may be removed meanwhile, and what it did goes with it.
  const there = yield* writer.select({ id: blocks.id }).from(blocks).where(inArray(blocks.id, ids)).for("key share");
  const rows = Array.flatMap(counted, ([blockId, { hits, lastAt }]) =>
    Array.some(there, ({ id }) => id === blockId)
      ? [{ blockId, day: ofInstant(DateTime.setZone(lastAt, settings.timeZone)), hits, lastAt }]
      : [],
  );
  if (!Array.isReadonlyArrayNonEmpty(rows)) return;
  yield* writer
    .insert(blockDays)
    .values(rows)
    .onConflictDoUpdate({
      target: [blockDays.blockId, blockDays.day],
      set: { hits: sql`${blockDays.hits} + excluded.hits`, lastAt: sql`excluded.last_at` },
    });
});

const writeChecks = Effect.fnUntraced(function* (counted: ReadonlyArray<readonly [CaptchaPlace, Checks]>) {
  if (!Array.isReadonlyArrayNonEmpty(counted)) return;
  const writer = yield* Writer;
  const { settings } = yield* office;
  const day = ofInstant(DateTime.setZone(yield* DateTime.now, settings.timeZone));
  yield* writer
    .insert(captchaDays)
    .values(Array.map(counted, ([place, checks]) => ({ place, day, ...checks })))
    .onConflictDoUpdate({
      target: [captchaDays.day, captchaDays.place],
      set: {
        asked: sql`${captchaDays.asked} + excluded.asked`,
        passed: sql`${captchaDays.passed} + excluded.passed`,
      },
    });
});

/** Older days are not shown. */
const forgetOld = Effect.gen(function* () {
  const writer = yield* Writer;
  const { settings } = yield* office;
  const first = addDays(ofInstant(DateTime.setZone(yield* DateTime.now, settings.timeZone)), 1 - toldDays);
  yield* writer.delete(blockDays).where(lt(blockDays.day, first));
  yield* writer.delete(captchaDays).where(lt(captchaDays.day, first));
});

export class Tallies extends Context.Service<
  Tallies,
  {
    /** Counts that a block has turned somebody away. */
    readonly hit: (id: BlockId) => Effect.Effect<void>;
    /** Counts that somebody was asked to show that they are there, or has shown it. */
    readonly check: (place: CaptchaPlace, how: keyof Checks) => Effect.Effect<void>;
    /** Writes down what was counted. */
    readonly write: Effect.Effect<void>;
  }
>()("wsctl/server/Tallies") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const services = yield* Effect.context<Database>();
      const blocked = MutableHashMap.empty<BlockId, Hits>();
      const checked = MutableHashMap.empty<CaptchaPlace, Checks>();

      const write = Effect.gen(function* () {
        const hits = yield* taken(blocked);
        const checks = yield* taken(checked);
        if (Array.isReadonlyArrayEmpty(hits) && Array.isReadonlyArrayEmpty(checks)) return;
        const { transaction } = yield* Database;
        yield* transaction(Effect.all([writeHits(hits), writeChecks(checks), forgetOld], { discard: true }));
      }).pipe(
        (effect) => onItsOwn(effect, "How often somebody was turned away was not written down"),
        Effect.provideContext(services),
      );
      yield* Effect.addFinalizer(() => write);

      return Tallies.of({
        hit: (id) =>
          Effect.map(DateTime.now, (lastAt) => {
            const before = Option.match(MutableHashMap.get(blocked, id), {
              onNone: () => 0,
              onSome: ({ hits }) => hits,
            });
            MutableHashMap.set(blocked, id, { hits: before + 1, lastAt });
          }),
        check: (place, how) =>
          Effect.sync(() => {
            const before = Option.getOrElse(MutableHashMap.get(checked, place), () => ({ asked: 0, passed: 0 }));
            MutableHashMap.set(checked, place, { ...before, [how]: before[how] + 1 });
          }),
        write,
      });
    }),
  );

  /** Writes down what was counted for as long as wsctl serves. */
  static readonly writing = Layer.effectDiscard(
    this.use(({ write }) => write.pipe(Effect.repeat(Schedule.spaced("5 seconds")), Effect.forkScoped)),
  );
}
