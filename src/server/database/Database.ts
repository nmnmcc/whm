/**
 * Access to the database.
 *
 * `read` reads. Only `Writer` writes, and only `transaction` provides it, so
 * that every change is part of a transaction. What breaks a rule that the
 * database enforces comes out of the transaction as `Refused`; every other
 * failure of the database is a defect.
 */
import { PgClient } from "@effect/sql-pg";
import type { SQL } from "drizzle-orm";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import * as Drizzle from "drizzle-orm/effect-postgres";
import { migrate } from "drizzle-orm/effect-postgres/migrator";
import { PgDialect } from "drizzle-orm/pg-core";
import {
  Cause,
  Config,
  Context,
  Effect,
  Layer,
  Option,
  Path,
  Predicate,
  Schedule,
  Schema,
  Stream,
  String,
} from "effect";
import { SqlClient, SqlError } from "effect/sql";

import { Refused, StoredRule } from "#domain/Errors";

import { changing } from "./Changes.ts";
import { relations } from "./relations.ts";

const drizzle = Drizzle.makeWithDefaults({ relations });
type Drizzle = Effect.Success<typeof drizzle>;

/** How a query fails. */
export type Failure = EffectDrizzleQueryError | SqlError.SqlError;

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

const lostRace = (error: unknown): boolean =>
  isFailure(error) &&
  Option.exists(reasonOf(error), ({ _tag }) => _tag === "DeadlockError" || _tag === "SerializationError");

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
>()("whm/server/database/Writer") {}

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
  }
>()("whm/server/database/Database") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const client = yield* drizzle;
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
      });
    }),
  );
}

/** The connection pool described by `WHM_DATABASE_URL`. */
export const layerClient = PgClient.layerConfig({
  url: Config.Redacted("WHM_DATABASE_URL"),
  maxConnections: Config.Int("WHM_DATABASE_CONNECTIONS").pipe(Config.withDefault(20)),
  applicationName: Config.succeed("whm"),
});

/** Brings the tables up to date. */
export const migrations = Effect.gen(function* () {
  const path = yield* Path.Path;
  const migrationsFolder = yield* path.fromFileUrl(new URL("../../../drizzle", import.meta.url));
  yield* migrate(yield* drizzle, { migrationsFolder });
}).pipe(Effect.orDie, Effect.withSpan("Database.migrations"));
