/** Which rules the database enforces where something is written, as its tables and its triggers have them. */
import { Column, getColumns, is, SQL } from "drizzle-orm";
import { getTableConfig, IndexedColumn, PgTable } from "drizzle-orm/pg-core";
import { Array, Effect, FileSystem, Option, Order, Path, pipe, Record, Schema, String } from "effect";

import { Rule } from "#domain/Errors";
import * as schema from "#server/database/schema/index";

const migrations = new URL("../../drizzle/", import.meta.url);

/** Something that is written, all by the names of the database. */
export interface Write {
  readonly verb: "insert" | "update" | "delete";
  readonly table: string;
  /** What is given a value. Nothing if the source does not say. */
  readonly columns: ReadonlyArray<string> | null;
}

const isRule = Schema.is(Rule);

const configs = Array.map(
  Array.filter(Record.values(schema), (value) => is(value, PgTable)),
  getTableConfig,
);

/** The names in the database of a table of the source, and of some of its columns. */
export const written = (
  verb: Write["verb"],
  name: string,
  fields: ReadonlyArray<string> | null,
): Option.Option<Write> =>
  pipe(
    Record.get<string, unknown>(schema, name),
    Option.filter((value) => is(value, PgTable)),
    Option.map((table) => ({
      verb,
      table: getTableConfig(table).name,
      columns:
        fields === null
          ? null
          : Array.getSomes(
              Array.map(fields, (field) => Option.map(Record.get(getColumns(table), field), (column) => column.name)),
            ),
    })),
  );

/** Whether a write can touch what a rule is about. */
const concerns = ({ columns }: Write, about: ReadonlyArray<string>): boolean =>
  columns === null || Array.isReadonlyArrayEmpty(about) || Array.intersection(columns, about).length > 0;

const named = (expression: SQL): ReadonlyArray<string> =>
  Array.flatMap(expression.queryChunks, (chunk) => (is(chunk, Column) ? [chunk.name] : []));

/** The rules of a table itself: what its values have to be, what is unique in it, and that others need it. */
const ofTable = (write: Write): ReadonlyArray<string | undefined> => {
  const config = Array.findFirst(configs, ({ name }) => name === write.table);
  if (Option.isNone(config)) return [];
  const { checks, columns, indexes, name, primaryKeys, uniqueConstraints } = config.value;
  if (write.verb === "delete") {
    const isNeeded = Array.some(configs, ({ foreignKeys }) =>
      Array.some(
        foreignKeys,
        (key) =>
          getTableConfig(key.reference().foreignTable).name === name && (key.onDelete ?? "no action") === "no action",
      ),
    );
    return isNeeded ? ["in_use"] : [];
  }
  const rules = [
    ...Array.map(checks, ({ name: rule, value }) => ({ rule, about: named(value) })),
    ...Array.map([...primaryKeys, ...uniqueConstraints], (constraint) => ({
      rule: constraint.name,
      about: Array.map(constraint.columns, (column) => column.name),
    })),
    ...Array.flatMap(indexes, ({ config: index }) =>
      index.unique
        ? [
            {
              rule: index.name,
              about: Array.flatMap(index.columns, (one) =>
                is(one, SQL) ? named(one) : is(one, IndexedColumn) && one.name !== undefined ? [one.name] : [],
              ),
            },
          ]
        : [],
    ),
    ...Array.flatMap(columns, (column) => (column.primary ? [{ rule: `${name}_pkey`, about: [column.name] }] : [])),
  ];
  return Array.map(
    Array.filter(rules, ({ about }) => concerns(write, about)),
    ({ rule }) => rule,
  );
};

interface Trigger extends Write {
  readonly runs: string;
  /** What is handed to its function, which can be the name of a rule. */
  readonly given: string;
}

const statement =
  /CREATE (?:OR REPLACE )?FUNCTION (?<made>\w+)\([^)]*\) RETURNS \w+[^$]*\$\$(?<body>[^]*?)\$\$|CREATE (?:CONSTRAINT )?TRIGGER (?<trigger>\w+)\s+(?:BEFORE|AFTER)\s+(?<events>[^;]*?)\s+ON\s+(?<on>\w+)[^;]*?EXECUTE FUNCTION (?<runs>\w+)\((?<given>[^;]*)\)|DROP TRIGGER (?<dropped>\w+) ON (?<from>\w+)|ALTER TABLE (?<altered>\w+) ADD CONSTRAINT (?<constraint>\w+)/gu;

const verbs = { INSERT: "insert", UPDATE: "update", DELETE: "delete" } as const;

const triggersIn = (events: string): ReadonlyArray<Pick<Write, "columns" | "verb">> =>
  Array.flatMap(String.split(/\s+OR\s+/)(events), (event) => {
    const [, word, , list] = Option.getOrElse(String.match(/^(\w+)(\s+OF\s+([^]*))?$/)(event), () => []);
    const columns = list === undefined ? null : String.split(/\s*,\s*/)(list);
    return Array.flatMap(Record.toEntries(verbs), ([one, verb]) => (one === word ? [{ columns, verb }] : []));
  });

const writing =
  /INSERT INTO (?<inserted>\w+)|DELETE FROM (?<deleted>\w+)|UPDATE (?<updated>\w+) SET (?<sets>[^;]*?)(?: WHERE |;)/gu;

/** What a function of the database writes itself. */
const writesIn = (body: string): ReadonlyArray<Write> =>
  Array.flatMap(Array.fromIterable(String.matchAll(writing)(body)), ({ groups = {} }): ReadonlyArray<Write> => {
    const { deleted, inserted, sets = "", updated } = groups;
    if (inserted !== undefined) return [{ verb: "insert", table: inserted, columns: null }];
    if (deleted !== undefined) return [{ verb: "delete", table: deleted, columns: null }];
    if (updated === undefined) return [];
    const columns = Array.map(Array.fromIterable(String.matchAll(/(\w+) = /gu)(sets)), ([, column = ""]) => column);
    return [{ verb: "update", table: updated, columns }];
  });

/** The functions, the triggers and the constraints that only the migrations have. */
const machinery = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const at = yield* path.fromFileUrl(migrations);
  const texts = yield* Effect.forEach(Array.sort(yield* fs.readDirectory(at), Order.String), (name) =>
    fs.readFileString(path.join(at, name, "migration.sql")),
  );
  const functions = new Map<string, string>();
  const triggers = new Map<string, ReadonlyArray<Trigger>>();
  const constraints = Array.empty<{ readonly table: string; readonly rule: string }>();
  for (const { groups = {} } of String.matchAll(statement)(Array.join(texts, "\n"))) {
    const {
      altered,
      body = "",
      constraint = "",
      dropped,
      events = "",
      from,
      given = "",
      made,
      on = "",
      runs = "",
      trigger,
    } = groups;
    if (made !== undefined) functions.set(made, body);
    if (dropped !== undefined) triggers.delete(`${dropped} ${from}`);
    if (altered !== undefined) constraints.push({ table: altered, rule: constraint });
    if (trigger !== undefined) {
      triggers.set(
        `${trigger} ${on}`,
        Array.map(triggersIn(events), (event) => ({ ...event, table: on, runs, given })),
      );
    }
  }
  return { constraints, functions, triggers: Array.flatten(Array.fromIterable(triggers.values())) };
});

/** What is deleted with a record of a table. */
const deletedWith = (table: string): ReadonlyArray<Write> =>
  Array.flatMap(configs, ({ foreignKeys, name }) =>
    Array.some(
      foreignKeys,
      (key) => key.onDelete === "cascade" && getTableConfig(key.reference().foreignTable).name === table,
    )
      ? [{ verb: "delete", table: name, columns: null }]
      : [],
  );

/** Tells the rules that some writes can break, or what the database itself writes because of them. */
export const storedRules = Effect.map(machinery, ({ constraints, functions, triggers }) => {
  const firedBy = (write: Write) =>
    Array.filter(
      triggers,
      ({ columns, table, verb }) => table === write.table && verb === write.verb && concerns(write, columns ?? []),
    );
  const bodyOf = ({ runs }: Trigger): string => functions.get(runs) ?? "";
  return (writes: ReadonlyArray<Write>): ReadonlyArray<Rule> => {
    const all = new Map<string, Write>();
    const follow = (write: Write): void => {
      const key = `${write.verb} ${write.table} ${write.columns === null ? "*" : Array.join(write.columns, ",")}`;
      if (all.has(key)) return;
      all.set(key, write);
      const own = Array.flatMap(firedBy(write), (trigger) => writesIn(bodyOf(trigger)));
      for (const next of [...own, ...(write.verb === "delete" ? deletedWith(write.table) : [])]) follow(next);
    };
    for (const write of writes) follow(write);
    const names = Array.flatMap(Array.fromIterable(all.values()), (write) => [
      ...ofTable(write),
      ...Array.flatMap(constraints, ({ rule, table }) =>
        table === write.table && write.verb !== "delete" ? [rule] : [],
      ),
      ...Array.flatMap(firedBy(write), (trigger) =>
        Array.map(
          [...String.matchAll(/'(\w+)'/gu)(trigger.given), ...String.matchAll(/violates\('(\w+)'/gu)(bodyOf(trigger))],
          ([, name]) => name,
        ),
      ),
    ]);
    return Array.dedupe(Array.filter(names, isRule));
  };
});
