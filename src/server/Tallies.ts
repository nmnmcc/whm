/**
 * How often somebody was turned away by a block, how often people were asked to show that they are there, how it ended
 * that other programs sent them here to sign in, how other services did with which they sign in, and how often own
 * websites asked the store. Programs bring this about by the thousand, so it is counted here and written down together
 * every few seconds: being refused makes the database work for nobody.
 */
import { inArray, lt, sql } from "drizzle-orm";
import { Array, Context, Data, DateTime, Effect, Layer, MutableHashMap, Option, Schedule } from "effect";

import type { SignInEnd } from "#domain/Applications";
import { toldDays } from "#domain/Blocks";
import { addDays, ofInstant } from "#domain/CalendarDate";
import type { CaptchaPlace } from "#domain/Captcha";
import type { ApplicationId, BlockId, IdentityProviderId } from "#domain/Ids";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { office, onItsOwn } from "./Operation.ts";

const { applicationDays, applications, blockDays, blocks, captchaDays, identityProviderDays, identityProviders } =
  tables;
const { websiteDays } = tables;

interface Hits {
  readonly hits: number;
  readonly lastAt: DateTime.Utc;
}

/** The hits of the past with one more, now. */
const oneMore = <Key>(all: MutableHashMap.MutableHashMap<Key, Hits>, key: Key) =>
  Effect.map(DateTime.now, (lastAt) => {
    const hits = Option.match(MutableHashMap.get(all, key), { onNone: () => 0, onSome: (before) => before.hits });
    MutableHashMap.set(all, key, { hits: hits + 1, lastAt });
  });

/** That a program sent somebody here, and how it ended. */
class SignIns extends Data.Class<{ readonly applicationId: ApplicationId; readonly end: SignInEnd }> {}

interface Checks {
  readonly asked: number;
  readonly passed: number;
}

/** What a service was asked: whether it did its part, and what it said the last time that it did not. */
interface Answers {
  readonly worked: number;
  readonly workedAt: DateTime.Utc | null;
  readonly failed: number;
  readonly failedAt: DateTime.Utc | null;
  readonly trouble: string | null;
}

const unanswered: Answers = { worked: 0, workedAt: null, failed: 0, failedAt: null, trouble: null };

/** What was counted of a key, with one more. */
const another = <Key, Count>(
  all: MutableHashMap.MutableHashMap<Key, Count>,
  key: Key,
  none: Count,
  more: (before: Count) => Count,
) =>
  Effect.sync(() => {
    MutableHashMap.set(all, key, more(Option.getOrElse(MutableHashMap.get(all, key), () => none)));
  });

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

const writeSignIns = Effect.fnUntraced(function* (counted: ReadonlyArray<readonly [SignIns, Hits]>) {
  const writer = yield* Writer;
  const { settings } = yield* office;
  const ids = Array.map(counted, ([{ applicationId }]) => applicationId);
  // Staff may delete a program meanwhile.
  const there = yield* writer
    .select({ id: applications.id })
    .from(applications)
    .where(inArray(applications.id, ids))
    .for("key share");
  const rows = Array.flatMap(counted, ([{ applicationId, end }, { hits, lastAt }]) =>
    Array.some(there, ({ id }) => id === applicationId)
      ? [{ applicationId, end, day: ofInstant(DateTime.setZone(lastAt, settings.timeZone)), count: hits, lastAt }]
      : [],
  );
  if (!Array.isReadonlyArrayNonEmpty(rows)) return;
  yield* writer
    .insert(applicationDays)
    .values(rows)
    .onConflictDoUpdate({
      target: [applicationDays.applicationId, applicationDays.day, applicationDays.end],
      set: { count: sql`${applicationDays.count} + excluded.count`, lastAt: sql`excluded.last_at` },
    });
});

const writeAnswers = Effect.fnUntraced(function* (counted: ReadonlyArray<readonly [IdentityProviderId, Answers]>) {
  const writer = yield* Writer;
  const { settings } = yield* office;
  const day = ofInstant(DateTime.setZone(yield* DateTime.now, settings.timeZone));
  const ids = Array.map(counted, ([id]) => id);
  // Staff may delete a service meanwhile.
  const there = yield* writer
    .select({ id: identityProviders.id })
    .from(identityProviders)
    .where(inArray(identityProviders.id, ids))
    .for("key share");
  const rows = Array.flatMap(counted, ([providerId, answers]) =>
    Array.some(there, ({ id }) => id === providerId) ? [{ providerId, day, ...answers }] : [],
  );
  if (!Array.isReadonlyArrayNonEmpty(rows)) return;
  yield* writer
    .insert(identityProviderDays)
    .values(rows)
    .onConflictDoUpdate({
      target: [identityProviderDays.providerId, identityProviderDays.day],
      set: {
        worked: sql`${identityProviderDays.worked} + excluded.worked`,
        workedAt: sql`coalesce(excluded.worked_at, ${identityProviderDays.workedAt})`,
        failed: sql`${identityProviderDays.failed} + excluded.failed`,
        failedAt: sql`coalesce(excluded.failed_at, ${identityProviderDays.failedAt})`,
        trouble: sql`coalesce(excluded.trouble, ${identityProviderDays.trouble})`,
      },
    });
});

const writeAskings = Effect.fnUntraced(function* (counted: ReadonlyArray<readonly [string, Hits]>) {
  if (!Array.isReadonlyArrayNonEmpty(counted)) return;
  const writer = yield* Writer;
  const { settings } = yield* office;
  yield* writer
    .insert(websiteDays)
    .values(
      Array.map(counted, ([website, { hits, lastAt }]) => ({
        website,
        day: ofInstant(DateTime.setZone(lastAt, settings.timeZone)),
        hits,
        lastAt,
      })),
    )
    .onConflictDoUpdate({
      target: [websiteDays.website, websiteDays.day],
      set: { hits: sql`${websiteDays.hits} + excluded.hits`, lastAt: sql`excluded.last_at` },
    });
});

/** Older days are not shown. */
const forgetOld = Effect.gen(function* () {
  const writer = yield* Writer;
  const { settings } = yield* office;
  const first = addDays(ofInstant(DateTime.setZone(yield* DateTime.now, settings.timeZone)), 1 - toldDays);
  yield* writer.delete(blockDays).where(lt(blockDays.day, first));
  yield* writer.delete(captchaDays).where(lt(captchaDays.day, first));
  yield* writer.delete(applicationDays).where(lt(applicationDays.day, first));
  yield* writer.delete(identityProviderDays).where(lt(identityProviderDays.day, first));
  yield* writer.delete(websiteDays).where(lt(websiteDays.day, first));
});

export class Tallies extends Context.Service<
  Tallies,
  {
    /** Counts that a block has turned somebody away. */
    readonly hit: (id: BlockId) => Effect.Effect<void>;
    /** Counts that somebody was asked to show that they are there, or has shown it. */
    readonly check: (place: CaptchaPlace, how: keyof Checks) => Effect.Effect<void>;
    /** Counts how it ended that a program sent somebody here. */
    readonly signIn: (applicationId: ApplicationId, end: SignInEnd) => Effect.Effect<void>;
    /** Counts that a service with which people sign in has said who somebody is, with `null`, or what it said instead. */
    readonly answer: (providerId: IdentityProviderId, trouble: string | null) => Effect.Effect<void>;
    /** Counts that a page of an own website has asked the store for something. */
    readonly ask: (website: string) => Effect.Effect<void>;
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
      const sent = MutableHashMap.empty<SignIns, Hits>();
      const answered = MutableHashMap.empty<IdentityProviderId, Answers>();
      const asking = MutableHashMap.empty<string, Hits>();

      const write = Effect.gen(function* () {
        const hits = yield* taken(blocked);
        const checks = yield* taken(checked);
        const signIns = yield* taken(sent);
        const answers = yield* taken(answered);
        const askings = yield* taken(asking);
        if (hits.length + checks.length + signIns.length + answers.length + askings.length === 0) return;
        const { transaction } = yield* Database;
        yield* transaction(
          Effect.all(
            [
              writeHits(hits),
              writeChecks(checks),
              writeSignIns(signIns),
              writeAnswers(answers),
              writeAskings(askings),
              forgetOld,
            ],
            {
              discard: true,
            },
          ),
        );
      }).pipe(
        (effect) => onItsOwn(effect, "How often somebody was turned away was not written down"),
        Effect.provideContext(services),
      );
      yield* Effect.addFinalizer(() => write);

      return Tallies.of({
        hit: (id) => oneMore(blocked, id),
        ask: (website) => oneMore(asking, website),
        signIn: (applicationId, end) => oneMore(sent, new SignIns({ applicationId, end })),
        check: (place, how) =>
          another(checked, place, { asked: 0, passed: 0 }, (before) => ({ ...before, [how]: before[how] + 1 })),
        answer: (providerId, trouble) =>
          Effect.flatMap(DateTime.now, (at) =>
            another(answered, providerId, unanswered, (before) =>
              trouble === null
                ? { ...before, worked: before.worked + 1, workedAt: at }
                : { ...before, failed: before.failed + 1, failedAt: at, trouble },
            ),
          ),
        write,
      });
    }),
  );

  /** Writes down what was counted for as long as wsctl serves. */
  static readonly writing = Layer.effectDiscard(
    this.use(({ write }) => write.pipe(Effect.repeat(Schedule.spaced("5 seconds")), Effect.forkScoped)),
  );
}
