/**
 * Access to the database.
 *
 * `read` reads. Only `Writer` writes, and only `transaction` provides it, so
 * that every change is part of a transaction. What breaks a rule that the
 * database enforces comes out of the transaction as `Refused`; every other
 * failure of the database is a defect.
 */
import type { SQL } from "drizzle-orm";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import type { QueryEffectHKTBase } from "drizzle-orm/effect-core/query-effect";
import { PgDialect, type PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { PgEffectDatabase } from "drizzle-orm/pg-core/effect/db";
import { Cause, Context, Effect, Layer, Option, Predicate, Schedule, Schema, Stream, String } from "effect";
import { SqlClient, SqlError } from "effect/sql";

import { Refused, StoredRule } from "#domain/Errors";

import { changing } from "./Changes.ts";
import type { relations } from "./relations.ts";

/** The parts of PostgreSQL that the migrations ask for. Some systems have them in a package of its own. */
export const extensions = ["btree_gist", "pg_trgm"] as const;

/** How a query fails. */
export type Failure = EffectDrizzleQueryError | SqlError.SqlError;

interface QueryKind extends QueryEffectHKTBase {
  readonly error: EffectDrizzleQueryError;
  readonly context: never;
}

/** What comes of a statement that returns no rows. Each way to connect says it differently, and nobody asks. */
interface ResultKind extends PgQueryResultHKT {
  readonly type: object;
}

type Drizzle = PgEffectDatabase<QueryKind, ResultKind, typeof relations>;

/** Writes and runs the queries, on whatever connects to PostgreSQL. */
export class Queries extends Context.Service<Queries, Drizzle>()("wsctl/server/database/Queries") {}

const isFailure = (error: unknown): error is Failure =>
  SqlError.isSqlError(error) || Predicate.isTagged(error, "EffectDrizzleQueryError");

/** Drizzle keeps what the client reported as the cause of its own error. */
const reasonOf = (failure: Failure): Option.Option<SqlError.SqlErrorReason> =>
  SqlError.isSqlError(failure)
    ? Option.some(failure.reason)
    : Option.liftPredicate(failure.cause, Cause.isCause).pipe(
        Option.flatMap(Cause.findErrorOption),
        Option.filter(SqlError.isSqlError),
        Option.map((error) => error.reason),
      );

const Violation = Schema.Struct({ code: Schema.String, constraint: Schema.optional(Schema.String) });

/** Whether a record was to be deleted that others need, and not one to be written that needs what is not there. */
const isDeletion = (error: unknown): boolean =>
  isFailure(error) && !SqlError.isSqlError(error) && String.startsWith("delete")(error.query);

/** The rule that the database found broken, if people can run into it. */
const refusalOf = (error: unknown): Option.Option<Refused> =>
  Option.liftPredicate(error, isFailure).pipe(
    Option.flatMap(reasonOf),
    Option.flatMap((reason) => Schema.decodeUnknownOption(Violation)(reason.cause)),
    Option.flatMap(({ code, constraint }) =>
      Schema.is(StoredRule)(constraint)
        ? Option.some(new Refused({ rule: constraint }))
        : code === "23503"
          ? Option.some(new Refused({ rule: isDeletion(error) ? "in_use" : "reference_missing" }))
          : Option.none(),
    ),
  );

/** Whether something failed only because others wanted the same at the same time. */
export const lostRace = (error: unknown): boolean =>
  isFailure(error) &&
  Option.exists(reasonOf(error), ({ _tag }) => _tag === "DeadlockError" || _tag === "SerializationError");

const Complaint = Schema.Struct({ message: Schema.NonEmptyString });

/** What PostgreSQL said of a query that failed, if it did. */
export const complaintOf = (error: unknown): Option.Option<string> =>
  Option.liftPredicate(error, isFailure).pipe(
    Option.flatMap(reasonOf),
    Option.flatMap(({ cause }) => Schema.decodeUnknownOption(Complaint)(cause)),
    Option.map(({ message }) => message),
  );

const isOwn = <E>(error: E): error is Exclude<E, Failure> => !isFailure(error);

/** An error of the operation itself passes; one of the database is a broken rule or a defect. */
export const explain = <E>(error: E): Effect.Effect<never, Exclude<E, Failure> | Refused> =>
  isOwn(error)
    ? Effect.fail(error)
    : Option.match(refusalOf(error), { onNone: () => Effect.die(error), onSome: Effect.fail });

/** Changes the database as part of a transaction. */
export class Writer extends Context.Service<
  Writer,
  Pick<Drizzle, "select" | "query" | "insert" | "update" | "delete" | "$count" | "with" | "$with">
>()("wsctl/server/database/Writer") {}

export class Database extends Context.Service<
  Database,
  {
    readonly read: Pick<
      Drizzle,
      "select" | "selectDistinct" | "selectDistinctOn" | "query" | "$count" | "with" | "$with"
    >;
    /** The rows of a query one after the other, for tables that are too long to be in memory as a whole. */
    readonly stream: (query: SQL) => Stream.Stream<unknown>;
    /**
     * Runs an operation in one transaction. It must do nothing but read and
     * write the database, for it runs again if it loses a race.
     */
    readonly transaction: <A, E, R>(
      operation: Effect.Effect<A, E, R>,
    ) => Effect.Effect<A, Exclude<E, Failure> | Refused, Exclude<R, Writer>>;
    /** Has the rules looked at now that otherwise wait for the end of the transaction, as for one that is to be undone. */
    readonly hold: Effect.Effect<void, Failure, Writer>;
  }
>()("wsctl/server/database/Database") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const client = yield* Queries;
      return Database.of({
        read: client,
        stream: (query) => {
          const { params, sql: text } = new PgDialect().sqlToQuery(query);
          return Stream.orDie(sql.unsafe(text, params).stream);
        },
        transaction: (operation) =>
          operation.pipe(
            Effect.provideService(Writer, client),
            sql.withTransaction,
            Effect.retry({
              while: lostRace,
              times: 3,
              schedule: Schedule.jittered(Schedule.exponential("20 millis")),
            }),
            Effect.catch(explain),
            changing,
          ),
        hold: Effect.asVoid(Effect.andThen(Writer, sql`set constraints all immediate`)),
      });
    }),
  );
}
