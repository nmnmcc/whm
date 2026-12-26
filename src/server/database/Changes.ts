/**
 * What an answer was made from, and whether that has changed since. With both
 * an answer can be given again for as long as it would come out the same, and
 * nobody has to say what it depends on.
 *
 * Every statement that changes a table leaves a note of its transaction in
 * `changes`. The notes are told apart by what a snapshot of the database sees
 * and not by their order or time, for a transaction that began earlier may
 * end later.
 */
import {
  Array,
  Clock,
  Context,
  Deferred,
  Duration,
  Effect,
  Exit,
  Layer,
  Metric,
  MutableHashMap,
  MutableHashSet,
  MutableRef,
  Option,
  pipe,
  Queue,
  Schema,
  String,
} from "effect";
import { SqlClient, type Statement, Statement as Statements } from "effect/sql";

/** What was seen of the world while an answer was made. */
interface Seen {
  readonly changes: Changes["Service"];
  /** All changes are known that were complete by then, in the time of `Changes`. */
  readonly since: number;
  readonly relations: MutableHashSet.MutableHashSet<string>;
  /** Whether it did something, or looked at what is not in the database. Then it is not known how long the answer holds. */
  readonly isMore: MutableRef.MutableRef<boolean>;
}

const Witness = Context.Reference<Seen | null>("wsctl/server/database/Changes/Witness", { defaultValue: () => null });

/** Says that the answer that is being made depends on more than the database, or does more than to answer. */
export const beyond: Effect.Effect<void> = Effect.map(Witness, (seen) => {
  if (seen !== null) spoil(seen);
});

/** Runs what sees something else than others do, as whoever changes the database sees their changes before anyone else. */
export const apart = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
  Effect.andThen(beyond, Effect.provideService(effect, Witness, null));

const note = (seen: Seen["relations"], relations: ReadonlyArray<string>) => {
  Array.forEach(relations, (name) => MutableHashSet.add(seen, name));
};

const spoil = (seen: Seen) => {
  MutableRef.set(seen.isMore, true);
};

/** What an answer was made from. */
export interface Evidence {
  readonly relations: ReadonlyArray<string>;
  /** When it was made, in the time of `Changes`. */
  readonly since: number;
}

const evidenceOf = ({ isMore, relations, since }: Seen): Option.Option<Evidence> =>
  MutableRef.get(isMore) ? Option.none() : Option.some({ relations: Array.fromIterable(relations), since });

const Relations = Schema.Array(Schema.Struct({ name: Schema.String, isNoted: Schema.Boolean }));

const News = Schema.NonEmptyArray(Schema.Struct({ snapshot: Schema.String, relations: Schema.Array(Schema.String) }));

/** The words of a statement. The names of all that it reads are among them. */
const wordsOf = (text: string): ReadonlyArray<string> => Array.dedupe(String.split(/\W+/u)(text));

const onlyReads = (text: string): boolean =>
  /^\s*(?:select|with)\b/iu.test(text) &&
  !/\b(?:insert|update|delete|merge|nextval|setval|pg_\w+|information_schema)\b/iu.test(text);

/** So many different statements are remembered. There are more only where lists of many lengths are asked for. */
const mostStatements = 5000;

const checks = Metric.counter("wsctl.change.checks", {
  description: "How often the database was asked what has changed",
  incremental: true,
});

export class Changes extends Context.Service<
  Changes,
  {
    /**
     * Learns of every change that was complete when this was called, and
     * answers the time from which on an answer is made with all of them.
     */
    readonly now: Effect.Effect<number>;
    /** Whether an answer would come out the same, as far as `now` has learned. */
    readonly holds: (evidence: Evidence) => boolean;
    /** Makes an answer, and finds out what it was made from. */
    readonly witnessed: <A, E, R>(
      since: number,
      answer: Effect.Effect<A, E, R>,
    ) => Effect.Effect<readonly [A, Option.Option<Evidence>], E, R>;
  }
>()("wsctl/server/database/Changes") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      /**
       * What a statement reads, if it only reads and if changes of all of that
       * are noted. What a function does is not known. A table in another
       * schema, such as one of a plugin, is named with its schema, as its
       * changes are noted.
       */
      const readBy = (text: string) =>
        sql`
          SELECT CASE WHEN pg_table_is_visible(c.oid) THEN relname ELSE nspname || '.' || relname END AS name, EXISTS (
            SELECT FROM pg_trigger t WHERE t.tgrelid = c.oid AND t.tgfoid = 'note_change'::regproc
          ) AS "isNoted"
          FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE relkind IN ('r', 'p', 'v', 'm', 'f')
            AND (pg_table_is_visible(c.oid) OR ${sql.in("nspname", wordsOf(text))})
            AND ${sql.in("relname", wordsOf(text))}
          UNION ALL SELECT proname, false FROM pg_proc
          WHERE provolatile <> 'i' AND pronamespace = current_schema()::regnamespace AND ${sql.in("proname", wordsOf(text))}
        `.pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(Relations)),
          Effect.orDie,
          Effect.provideService(Statements.CurrentTransformer, undefined),
          Effect.map((named) =>
            onlyReads(text) && Array.every(named, ({ isNoted }) => isNoted)
              ? Option.some(Array.map(named, ({ name }) => name))
              : Option.none(),
          ),
        );
      const statements = MutableHashMap.empty<string, Option.Option<ReadonlyArray<string>>>();
      const remembered = (text: string) =>
        Option.match(MutableHashMap.get(statements, text), {
          onSome: Effect.succeed,
          onNone: () =>
            Effect.tap(readBy(text), (read) =>
              Effect.sync(() => {
                if (MutableHashMap.size(statements) >= mostStatements) MutableHashMap.clear(statements);
                MutableHashMap.set(statements, text, read);
              }),
            ),
        });

      const transformer =
        (seen: Seen): Statement.Transformer =>
        (statement) =>
          Effect.suspend(() => {
            const [text] = statement.compile();
            return Effect.map(remembered(text), (read) => {
              Option.match(read, {
                onNone: () => spoil(seen),
                onSome: (names) => note(seen.relations, names),
              });
              return statement;
            });
          });

      // The bounds are queries of their own, so that PostgreSQL plans this once and not each time for other bounds.
      const newsSince = (snapshot: string) =>
        sql`
          SELECT pg_current_snapshot()::text AS snapshot, ARRAY(
            SELECT DISTINCT relation FROM changes
            WHERE transaction >= (SELECT pg_snapshot_xmin(${snapshot}::pg_snapshot))
              AND transaction < (SELECT pg_snapshot_xmax(pg_current_snapshot()))
              AND NOT pg_visible_in_snapshot(transaction, ${snapshot}::pg_snapshot)
          ) AS relations
        `.pipe(Effect.flatMap(Schema.decodeUnknownEffect(News)), Effect.map(Array.headNonEmpty));

      const [{ snapshot: first }] = yield* sql`
        SELECT pg_current_snapshot()::text AS snapshot, '{}'::text[] AS relations
      `.pipe(Effect.flatMap(Schema.decodeUnknownEffect(News)));
      const snapshot = MutableRef.make(first);
      const time = MutableRef.make(0);
      /** When each relation was last found changed. */
      const changed = MutableHashMap.empty<string, number>();

      const learn = Effect.gen(function* () {
        const news = yield* newsSince(MutableRef.get(snapshot));
        yield* Metric.update(checks, 1);
        const now = MutableRef.incrementAndGet(time);
        MutableRef.set(snapshot, news.snapshot);
        Array.forEach(news.relations, (name) => {
          MutableHashMap.set(changed, name, now);
        });
        return now;
      }).pipe(Effect.orDie);

      // All who ask while the database is being asked wait for the next time, which then answers all of them.
      const asking = yield* Queue.unbounded<Deferred.Deferred<number>>();
      yield* Queue.takeAll(asking).pipe(
        Effect.flatMap((all) =>
          Effect.flatMap(Effect.exit(learn), (exit) =>
            Effect.forEach(all, (one) => Deferred.done(one, exit), { discard: true }),
          ),
        ),
        Effect.forever,
        Effect.forkScoped,
      );

      const changes = Changes.of({
        now: Effect.gen(function* () {
          const one = yield* Deferred.make<number>();
          yield* Queue.offer(asking, one);
          return yield* Deferred.await(one);
        }),
        holds: ({ relations: from, since }) =>
          Array.every(from, (name) =>
            Option.match(MutableHashMap.get(changed, name), { onNone: () => true, onSome: (at) => at <= since }),
          ),
        witnessed: (since, answer) =>
          Effect.suspend(() => {
            const seen: Seen = {
              changes,
              since,
              relations: MutableHashSet.empty(),
              isMore: MutableRef.make(false),
            };
            return pipe(
              answer,
              Effect.provideService(Witness, seen),
              Effect.provideService(Statements.CurrentTransformer, transformer(seen)),
              Effect.map((made) => [made, evidenceOf(seen)] as const),
            );
          }),
      });
      return changes;
    }).pipe(Effect.orDie),
  );
}

/** Time passes also where nothing changes: days end, and sessions do. So nothing is remembered for longer. */
export const longest = Duration.toMillis("1 minute");

/** For each thing that is remembered. The oldest goes first. */
const mostRemembered = 10_000;

interface Remembered<A, E> {
  /** What was read, or will be as soon as whoever reads it has done so. */
  readonly result: Effect.Effect<readonly [A, Option.Option<Evidence>], E>;
  readonly until: number;
}

/**
 * Remembers what was read under a name, for as long as it would be found the
 * same. All who want it at the same time read it once. Whoever changes the
 * database reads it anew, as does what has no part in an answer.
 */
export const remembering = <A, E = never>() => {
  const everywhere = new WeakMap<Changes["Service"], MutableHashMap.MutableHashMap<string, Remembered<A, E>>>();
  return <R>(name: string, read: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    Effect.gen(function* () {
      const seen = yield* Witness;
      if (seen === null) return yield* read;
      const { changes, relations, since } = seen;
      const all = everywhere.get(changes) ?? MutableHashMap.empty();
      everywhere.set(changes, all);
      const clock = yield* Clock.Clock;
      const now = clock.currentTimeMillisUnsafe();

      const before = MutableHashMap.get(all, name);
      if (Option.isSome(before) && now < before.value.until) {
        const found = yield* Effect.exit(before.value.result);
        if (Exit.isSuccess(found) && Option.exists(found.value[1], changes.holds)) {
          const [value, evidence] = found.value;
          Option.map(evidence, (one) => note(relations, one.relations));
          return value;
        }
      }

      const services = yield* Effect.context<R>();
      const reading: Remembered<A, E> = {
        result: yield* Effect.cached(Effect.provideContext(changes.witnessed(since, read), services)),
        until: now + longest,
      };
      MutableHashMap.remove(all, name);
      for (const [oldest] of all) {
        if (MutableHashMap.size(all) < mostRemembered) break;
        MutableHashMap.remove(all, oldest);
      }
      MutableHashMap.set(all, name, reading);
      const [value, evidence] = yield* Effect.onExit(reading.result, (exit) =>
        Effect.sync(() => {
          if (Option.getOrUndefined(MutableHashMap.get(all, name)) !== reading) return;
          // What was used to read it is let go.
          if (Exit.isSuccess(exit) && Option.isSome(exit.value[1]))
            MutableHashMap.set(all, name, { result: exit, until: reading.until });
          else MutableHashMap.remove(all, name);
        }),
      );
      Option.match(evidence, {
        onNone: () => spoil(seen),
        onSome: (one) => note(relations, one.relations),
      });
      return value;
    });
};
