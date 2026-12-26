import { assert, describe, layer } from "@effect/vitest";
import { eq, sql as raw } from "drizzle-orm";
import { Array, Cause, DateTime, Effect, Struct } from "effect";
import { SqlClient } from "effect/sql";

import * as Amount from "#domain/Amount";
import { StoredRule } from "#domain/Errors";
import { CurrencyCode, Email } from "#domain/Text";
import { Database, extensions, Writer } from "#server/database/Database";
import * as Pglite from "#server/database/Pglite";
import { creditEntries, currencies, customers, users } from "#server/database/schema/index";

import * as TestDatabase from "../support/database.ts";

/** Takes something from a moment that is a parameter, whose type PostgreSQL has to be told. */
const tellsMoments = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const moment = DateTime.toDateUtc(DateTime.makeUnsafe("2100-01-01"));
  const rows = yield* sql`select ${moment} - interval '1 day' > now() as "isToCome"`;
  assert.deepStrictEqual(rows, [{ isToCome: true }]);
});

describe("PostgreSQL within the process", () => {
  layer(Pglite.layer())((it) => {
    it.effect("takes a moment for one, as the server does", () => tellsMoments);
  });
});

describe("Database", () => {
  layer(TestDatabase.layer)((it) => {
    it.effect("takes a moment for one", () => tellsMoments);

    it.effect("enforces every stored rule it is said to", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const rows = yield* sql<{ rule: string }>`
          select conname as rule from pg_constraint
          union select indexrelid::regclass::text from pg_index where indisunique
          union select (regexp_matches(prosrc, 'violates[(]''([a-z0-9_]+)''', 'g'))[1] from pg_proc where prolang = (select oid from pg_language where lanname = 'plpgsql')
          union select split_part(encode(tgargs, 'escape'), chr(92) || '000', 1) from pg_trigger where tgnargs > 0`;
        const known = new Set(Array.map(rows, Struct.get("rule")));
        assert.deepStrictEqual(
          Array.filter(StoredRule.literals, (rule) => !known.has(rule)),
          [],
        );
      }),
    );

    it.effect("asks PostgreSQL for no other extensions than those that somebody is told to have", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const made = yield* sql<{ name: string }>`select extname as name from pg_extension order by extname`;
        assert.deepStrictEqual(Array.map(made, Struct.get("name")), [...extensions, "plpgsql"]);
      }),
    );

    it.effect("does not repeat what a query was about when it fails", () =>
      Effect.gen(function* () {
        const { read } = yield* Database;
        const failing = read
          .select({ none: raw`1 / 0` })
          .from(users)
          .where(eq(users.email, Email.make("ada@example.com")));
        const told = Cause.pretty(yield* Effect.flip(Effect.sandbox(failing)));
        assert.include(told, "Failed query");
        assert.notInclude(told, "ada@example.com");
      }),
    );

    it.effect("keeps the credit of a customer as the sum of the entries", () =>
      Effect.gen(function* () {
        const { read, transaction } = yield* Database;
        const id = yield* transaction(
          Effect.gen(function* () {
            const tx = yield* Writer;
            yield* tx.insert(currencies).values({ code: CurrencyCode.make("USD"), decimals: 2, isDefault: true });
            const ada = { email: Email.make("ada@example.com"), name: "Ada Lovelace", language: "en" } as const;
            const [owner] = yield* tx.insert(users).values(ada).returning();
            assert.isDefined(owner);
            const [customer] = yield* tx
              .insert(customers)
              .values({ ...ada, ownerId: owner.id, currency: CurrencyCode.make("USD") })
              .returning();
            assert.isDefined(customer);
            yield* tx.insert(creditEntries).values({
              customerId: customer.id,
              amount: Amount.Amount.make(500),
              reason: { _tag: "Adjusted", note: "Gift" },
            });
            return customer.id;
          }),
        );
        const customer = yield* read.query.customers.findFirst({ where: { id }, with: { money: true } });
        assert.strictEqual(customer?.credit, 500);
        assert.strictEqual(customer?.money.code, "USD");

        const refused = yield* transaction(
          Effect.gen(function* () {
            const tx = yield* Writer;
            yield* tx.insert(creditEntries).values({
              customerId: id,
              amount: Amount.Amount.make(-501),
              reason: { _tag: "Adjusted", note: "Too much" },
            });
          }),
        ).pipe(Effect.flip);
        assert.strictEqual(refused.rule, "customers_credit_covers");
      }),
    );
  });
});
