/**
 * Has the database know the drivers that the plugins bring, and no others.
 * What wsctl acts upon refers to them, so no record names a driver that is not
 * there. One that is still needed cannot go: whoever removes a plugin moves
 * what it serves elsewhere and switches its modules off before that.
 */
import { Array, Data, Effect, Option, Schema, Struct } from "effect";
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

/** Drivers that are gone and still needed. Whoever removed their plugins has to put them back first. */
export class StillNeeded extends Data.TaggedError("StillNeeded")<{ readonly message: string }> {}

const Needs = Schema.Array(Schema.Struct({ what: Schema.String, times: Schema.Int }));

/** What a driver that is gone would still have to do. */
const needsOf = Effect.fnUntraced(function* ({ kind, name, plugin }: Driver) {
  const sql = yield* SqlClient.SqlClient;
  const open = sql.in("status", OpenDomainStatus.literals);
  const records = {
    panel: sql`
      SELECT 'servers' AS what, count(*)::int AS times FROM servers WHERE module = ${name}
      UNION ALL SELECT 'products', count(*)::int FROM products WHERE module = ${name}`,
    registrar: sql`
      SELECT 'extensions' AS what, count(*)::int AS times FROM tlds WHERE registrar = ${name}
      UNION ALL SELECT 'domains', count(*)::int FROM domains WHERE ${name} IN (registrar, ordered_from) AND ${open}`,
    gateway: sql`SELECT '' AS what, 0 AS times`,
    accessPoint: sql`
      SELECT 'documents on their way' AS what, count(*)::int AS times FROM deliveries
      WHERE access_point = ${name} AND state = 'transit'`,
  } satisfies Record<Kind, unknown>;
  const found = yield* Effect.flatMap(records[kind], Schema.decodeUnknownEffect(Needs));
  const [on] = yield* sql`
    SELECT FROM settings WHERE key = ${`${kind}:${name}`} AND (value ->> 'enabled')::boolean
      AND NOT EXISTS (SELECT FROM settings WHERE key = ${`plugin:${plugin}`} AND NOT (value ->> 'enabled')::boolean)`;
  return [
    ...(on === undefined ? [] : ["it is switched on"]),
    ...Array.map(
      Array.filter(found, ({ times }) => times > 0),
      ({ times, what }) => `${what} that need it: ${times}`,
    ),
  ];
});

const complaintAbout = (driver: Driver) =>
  Effect.map(needsOf(driver), (needs) =>
    Array.isReadonlyArrayEmpty(needs)
      ? Option.none()
      : Option.some(`  the ${called[driver.kind]} ${driver.name} of ${driver.plugin} (${Array.join(needs, ", ")})`),
  );

/** Refuses to let drivers go that something needs. */
const unneeded = Effect.fnUntraced(function* (gone: ReadonlyArray<Driver>) {
  const complaints = Array.getSomes(yield* Effect.forEach(gone, complaintAbout));
  return Array.isReadonlyArrayEmpty(complaints)
    ? undefined
    : yield* new StillNeeded({
        message: Array.join(
          [
            "Plugins are gone whose modules are still needed:",
            ...complaints,
            "Install them again. Then move what needs these modules elsewhere and switch them off, before you remove them.",
          ],
          "\n",
        ),
      });
});

/** Has the database know just the drivers that there are, as a part of a transaction. */
export const run = Effect.fn("Enrolment.run")(function* (candidates: ReadonlyArray<Candidate>) {
  const sql = yield* SqlClient.SqlClient;
  const { added, gone } = yield* differing(yield* loadable(candidates));
  yield* unneeded(gone);
  for (const { kind, name } of gone) {
    if (kind === "registrar") {
      // Domains that have ended stay in the records, and nobody is asked about them any more.
      yield* sql`UPDATE domains SET registrar = NULLIF(registrar, ${name}), ordered_from = NULLIF(ordered_from, ${name})
        WHERE ${name} IN (registrar, ordered_from)`;
    }
    yield* sql`DELETE FROM ${sql(tables[kind])} WHERE name = ${name}`;
  }
  for (const { kind, name, plugin } of added) {
    yield* sql`INSERT INTO ${sql(tables[kind])} (name, plugin) VALUES (${name}, ${plugin})
      ON CONFLICT (name) DO UPDATE SET plugin = excluded.plugin`;
  }
}, Effect.orDie);

/** The drivers that the tables lack or have too many. They wait for that as tables wait for their migrations. */
export const pending = Effect.fn("Enrolment.pending")(
  function* (candidates: ReadonlyArray<Candidate>) {
    const { added, gone } = yield* differing(fitting(candidates));
    return Array.map([...added, ...gone], written);
  },
  Effect.catchTag("SchemaError", Effect.die),
);
