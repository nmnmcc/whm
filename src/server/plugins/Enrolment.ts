/**
 * Has the database know the drivers that the plugins bring, and no others.
 * What wsctl acts upon refers to them, so no record names a driver that is not
 * there. One that is still needed cannot go: whoever removes a plugin moves
 * what it serves elsewhere and switches its modules off before that. And as a
 * plugin can also be gone by mistake, what is kept of its modules, such as the
 * payment methods of customers, is forgotten only when somebody says so.
 */
import { Array, Data, Effect, Schema, Struct } from "effect";
import { SqlClient } from "effect/sql";

import { type ModuleKind, ModuleName } from "#domain/Modules";
import { OpenDomainStatus } from "#domain/Vocabulary";

import { type Candidate, type Checked, fitting, loadable } from "./Loader.ts";

/** The kinds of drivers that records refer to, with their tables. What a tax authority said is kept as evidence only. */
const tables = {
  panel: "panels",
  registrar: "registrars",
  gateway: "gateways",
  accessPoint: "access_points",
} as const satisfies Partial<Record<ModuleKind, string>>;
type Kind = keyof typeof tables;

/** What each kind is called where an operator reads of it. */
const called = {
  panel: "panel",
  registrar: "registrar",
  gateway: "payment provider",
  accessPoint: "access point",
} satisfies Record<Kind, string>;

const Rows = Schema.Array(Schema.Struct({ name: ModuleName, plugin: ModuleName }));

interface Driver {
  readonly kind: Kind;
  readonly name: ModuleName;
  readonly plugin: ModuleName;
}

/** The plugin that brings a driver, and the driver. */
const written = ({ name, plugin }: Driver) => `${plugin}/${name}`;

/** The drivers that plugins bring and the database does not know so, and those that it knows and nobody brings. */
const differing = Effect.fnUntraced(function* (plugins: ReadonlyArray<Checked>) {
  const sql = yield* SqlClient.SqlClient;
  const each = yield* Effect.forEach(Struct.keys(tables), (kind) =>
    Effect.gen(function* () {
      const there = Array.flatMap(plugins, ({ modules, plugin }) =>
        Array.map(modules[kind], ({ name }): Driver => ({ kind, name, plugin: ModuleName.make(plugin.name) })),
      );
      const rows = yield* sql`SELECT name, plugin FROM ${sql(tables[kind])} ORDER BY name`.pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(Rows)),
      );
      const known = Array.map(rows, (row): Driver => ({ kind, ...row }));
      return {
        added: Array.filter(there, (one) => !Array.some(known, (other) => written(one) === written(other))),
        gone: Array.filter(known, ({ name }) => !Array.some(there, (other) => other.name === name)),
      };
    }),
  );
  return { added: Array.flatMap(each, Struct.get("added")), gone: Array.flatMap(each, Struct.get("gone")) };
});

/** The drivers cannot be enrolled before somebody has done or decided what the message says. */
export class NotEnrolled extends Data.TaggedError("NotEnrolled")<{ readonly message: string }> {}

const Counts = Schema.Array(Schema.Struct({ what: Schema.String, times: Schema.Int }));

/** What there is, and how often. */
const counted = (counts: typeof Counts.Type) =>
  Array.map(
    Array.filter(counts, ({ times }) => times > 0),
    ({ times, what }) => `${what}: ${times}`,
  );

/** What a driver that is gone would still have to do. */
const needsOf = Effect.fnUntraced(function* ({ kind, name, plugin }: Driver) {
  const sql = yield* SqlClient.SqlClient;
  const open = sql.in("status", OpenDomainStatus.literals);
  const records = {
    panel: sql`
      SELECT 'servers that need it' AS what, count(*)::int AS times FROM servers WHERE module = ${name}
      UNION ALL SELECT 'products that need it', count(*)::int FROM products WHERE module = ${name}`,
    registrar: sql`
      SELECT 'extensions that need it' AS what, count(*)::int AS times FROM tlds WHERE registrar = ${name}
      UNION ALL SELECT 'domains that need it', count(*)::int FROM domains
      WHERE ${name} IN (registrar, ordered_from) AND ${open}`,
    gateway: sql`SELECT '' AS what, 0 AS times`,
    accessPoint: sql`
      SELECT 'documents on their way that need it' AS what, count(*)::int AS times FROM deliveries
      WHERE access_point = ${name} AND state = 'transit'`,
  } satisfies Record<Kind, unknown>;
  const found = yield* Effect.flatMap(records[kind], Schema.decodeUnknownEffect(Counts));
  const [on] = yield* sql`
    SELECT FROM settings WHERE key = ${`${kind}:${name}`} AND (value ->> 'enabled')::boolean
      AND NOT EXISTS (SELECT FROM settings WHERE key = ${`plugin:${plugin}`} AND NOT (value ->> 'enabled')::boolean)`;
  return [...(on === undefined ? [] : ["it is switched on"]), ...counted(found)];
});

/** Where records name a driver that they can do without. */
interface Mention {
  readonly table: string;
  readonly column: string;
  readonly what: string;
  /** Whether the record is of no use without the driver, so that it goes as a whole. */
  readonly isWhole: boolean;
}

/** Nothing can do without its panel, so there are none of these. */
const mentions = {
  registrar: [
    { table: "domains", column: "registrar", what: "domains that it has or had", isWhole: false },
    { table: "domains", column: "ordered_from", what: "domains that were ordered there", isWhole: false },
  ],
  gateway: [
    { table: "pay_methods", column: "gateway", what: "payment methods that customers keep", isWhole: true },
    { table: "ways", column: "gateway", what: "settings of how customers see it", isWhole: true },
    { table: "customers", column: "gateway", what: "customers who chose it", isWhole: false },
    { table: "services", column: "gateway", what: "services that are paid with it", isWhole: false },
    { table: "domains", column: "gateway", what: "domains that are paid with it", isWhole: false },
    { table: "invoices", column: "gateway", what: "invoices that are paid with it", isWhole: false },
  ],
  accessPoint: [
    { table: "deliveries", column: "access_point", what: "documents that were handed to it", isWhole: false },
  ],
} satisfies Partial<Record<Kind, ReadonlyArray<Mention>>>;

/** A driver of which something can be forgotten. */
interface Forgettable extends Driver {
  readonly kind: keyof typeof mentions;
}
const isForgettable = (driver: Driver): driver is Forgettable => driver.kind !== "panel";

/** What would be lost with a driver. */
const keptOf = Effect.fnUntraced(function* ({ kind, name }: Forgettable) {
  const sql = yield* SqlClient.SqlClient;
  const found = yield* Effect.forEach(mentions[kind], ({ column, table, what }) =>
    Effect.flatMap(
      sql`SELECT ${what}::text AS what, count(*)::int AS times FROM ${sql(table)} WHERE ${sql(column)} = ${name}`,
      Schema.decodeUnknownEffect(Counts),
    ),
  );
  return counted(Array.flatten(found));
});

/** Has no record name a driver any more. */
const forget = Effect.fnUntraced(function* ({ kind, name }: Forgettable) {
  const sql = yield* SqlClient.SqlClient;
  yield* Effect.forEach(
    mentions[kind],
    ({ column, isWhole, table }) => {
      const those = sql`${sql(column)} = ${name}`;
      return isWhole
        ? sql`DELETE FROM ${sql(table)} WHERE ${those}`
        : sql`UPDATE ${sql(table)} SET ${sql(column)} = NULL WHERE ${those}`;
    },
    { discard: true },
  );
});

/** Lines about those drivers of which there is something to say. */
const linesOn = <D extends Driver, E, R>(
  drivers: ReadonlyArray<D>,
  said: (driver: D) => Effect.Effect<ReadonlyArray<string>, E, R>,
) =>
  Effect.map(
    Effect.forEach(drivers, (driver) => Effect.map(said(driver), (all) => ({ driver, all }))),
    (each) =>
      Array.map(
        Array.filter(each, ({ all }) => Array.isReadonlyArrayNonEmpty(all)),
        ({ all, driver }) => ({
          name: driver.name,
          line: `  the ${called[driver.kind]} ${driver.name} of ${driver.plugin} (${Array.join(all, ", ")})`,
        }),
      ),
  );

/**
 * Refuses to let drivers go that something needs, and those of which something is kept, unless they are named. Answers
 * the ones to forget.
 */
const dispensable = Effect.fnUntraced(function* (gone: ReadonlyArray<Driver>, named: ReadonlyArray<string>) {
  const forgettable = Array.filter(gone, isForgettable);
  const forgotten = Array.filter(forgettable, ({ name }) => Array.contains(named, name));
  const strange = Array.difference(named, Array.map(forgotten, Struct.get("name")));
  const needed = yield* linesOn(gone, needsOf);
  const kept = yield* linesOn(Array.difference(forgettable, forgotten), keptOf);
  const complaints = [
    ...(Array.isReadonlyArrayEmpty(strange)
      ? []
      : [
          `Nothing can be forgotten of ${Array.join(strange, ", ")}: only what is kept of modules whose plugins are gone.`,
        ]),
    ...(Array.isReadonlyArrayEmpty(needed)
      ? []
      : [
          "Plugins are gone whose modules are still needed:",
          ...Array.map(needed, Struct.get("line")),
          "Install them again. Then move what needs these modules elsewhere and switch them off, before you remove them.",
        ]),
    ...(Array.isReadonlyArrayEmpty(kept)
      ? []
      : [
          "Plugins are gone, and what is kept of their modules would be lost for good:",
          ...Array.map(kept, Struct.get("line")),
          `Install them again, or have this forgotten: wsctl migrate ${Array.join(
            Array.map(kept, ({ name }) => `--forget ${name}`),
            " ",
          )}`,
        ]),
  ];
  if (Array.isReadonlyArrayNonEmpty(complaints)) {
    return yield* new NotEnrolled({ message: Array.join(complaints, "\n") });
  }
  return forgotten;
});

/**
 * Has the database know just the drivers that there are, as a part of a
 * transaction. It forgets what is kept of those that are gone and named, and
 * answers which these were.
 */
export const run = Effect.fn("Enrolment.run")(function* (
  candidates: ReadonlyArray<Candidate>,
  named: ReadonlyArray<string> = [],
) {
  const sql = yield* SqlClient.SqlClient;
  const { added, gone } = yield* differing(yield* loadable(candidates));
  const forgotten = yield* dispensable(gone, named);
  yield* Effect.forEach(forgotten, forget, { discard: true });
  for (const { kind, name } of gone) {
    yield* sql`DELETE FROM ${sql(tables[kind])} WHERE name = ${name}`;
  }
  for (const { kind, name, plugin } of added) {
    yield* sql`INSERT INTO ${sql(tables[kind])} (name, plugin) VALUES (${name}, ${plugin})
      ON CONFLICT (name) DO UPDATE SET plugin = excluded.plugin`;
  }
  return forgotten;
}, Effect.orDie);

/** The drivers that the tables lack or have too many. They wait for that as tables wait for their migrations. */
export const pending = Effect.fn("Enrolment.pending")(
  function* (candidates: ReadonlyArray<Candidate>) {
    const { added, gone } = yield* differing(fitting(candidates));
    return Array.map([...added, ...gone], written);
  },
  Effect.catchTag("SchemaError", Effect.die),
);
