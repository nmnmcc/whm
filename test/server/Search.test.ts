import { assert, layer } from "@effect/vitest";
import { eq, sql } from "drizzle-orm";
import { Array, Effect, Record, Redacted, Schema, Stream } from "effect";
import { SqlClient } from "effect/sql";

import type { Permission } from "#domain/Permission";
import { Phone } from "#domain/Phone";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { matching } from "#server/database/Search";
import { inquiry, operation } from "#server/Operation";
import * as Search from "#server/Search";
import * as PaymentTokens from "#server/security/PaymentTokens";
import * as Staff from "#server/Staff";
import * as Support from "#server/Support";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

/** How many of each kind are found, the kind that fits best first. */
const counted = (q: string) =>
  Effect.map(inquiry(Search.find({ q })), (groups) =>
    Array.map(groups, ({ entries, kind }) => [kind, entries.length] as const),
  );

/** The names of customers who are found, in their order. */
const named = (q: string) =>
  Effect.map(inquiry(Search.find({ q })), (groups) =>
    Array.flatMap(groups, ({ entries }) =>
      Array.flatMap(entries, (hit) => (hit._tag === "Customer" ? [hit.customer.name] : [])),
    ),
  );

const Line = Schema.Struct({ "QUERY PLAN": Schema.String });

const someone = (name: string, values: Partial<typeof tables.customers.$inferInsert> = {}) =>
  Effect.flatMap(World.addCustomer(name), ({ id }) =>
    operation(
      Writer.use((writer) =>
        writer
          .update(tables.customers)
          .set({ company: "", ...values })
          .where(eq(tables.customers.id, id)),
      ),
    ).pipe(Effect.as(id)),
  );

layer(World.layer, { buildPerTest: true })("The search", (test) => {
  test.effect("finds parts of words, however they are written, and what fits best first", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      yield* someone("Zoë Müller", { company: "Müller & Töchter", phone: Phone.make("+4930123456") });
      yield* someone("Иван Петров", { company: "ООО Хостинг" });
      yield* someone("田中 太郎", { company: "株式会社ＡＢＣ" });
      yield* someone("Samuel Muller");
      yield* someone("Mullerine Smith");
      const expected = {
        muller: ["Mullerine Smith", "Samuel Muller", "Zoë Müller"],
        "MÜLLER zoe": ["Zoë Müller"],
        töchter: ["Zoë Müller"],
        ИВАН: ["Иван Петров"],
        хостинг: ["Иван Петров"],
        田中: ["田中 太郎"],
        abc: ["田中 太郎"],
        "0123": ["Zoë Müller"],
        "100%": [],
        "\\": [],
        "＼＼＼": [],
        mu: [],
        "": [],
        "   ": [],
      };
      const found = yield* Effect.forEach(Record.keys(expected), named).pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual(found, Record.values(expected));
    }),
  );

  test.effect("finds records of every kind, but only those that the role may see", () =>
    Effect.gen(function* () {
      const customerId = yield* someone("Grace Hopper");
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice, order } = yield* World.order(customerId, {
        products: [World.cartProduct(plan)],
        domains: [World.cartDomain("cobol.com")],
      });
      yield* World.pay(invoice, "ch_cobol_1");
      yield* Desk.addContact(customerId, { name: "Cobol Friend" });
      const stored = yield* PaymentTokens.stored(Redacted.make("pm_1"));
      yield* operation(
        Writer.use((writer) =>
          writer
            .insert(tables.payMethods)
            .values({ customerId, gateway: "stripe", ...stored, label: "Visa •••• 4242", isDefault: true }),
        ),
      );
      const [sales, help] = [yield* Desk.addDepartment("Sales"), yield* Desk.addDepartment("Help")];
      const ask = (departmentId: typeof sales, subject: string) =>
        World.onAccount(
          customerId,
          Support.open({ departmentId, subject, priority: "low", message: "Hello.", serviceId: null, answers: {} }, []),
        );
      yield* ask(sales, "Cobol prices");
      yield* ask(help, "Cobol does not compile");

      const as = (name: string, permissions: ReadonlyArray<Permission>, departments = Array.empty<typeof sales>()) =>
        Effect.gen(function* () {
          const roleId = yield* operation(Staff.addRole({ name: `${name}s`, permissions, leavesOut: [] }));
          return Desk.asAdmin(yield* Desk.addAdmin(name, departments, { roleId }));
        });
      const ada = Desk.asAdmin(yield* Desk.addAdmin("Ada"));
      assert.deepStrictEqual(yield* ada(counted("cobol")), [
        ["Contact", 1],
        ["Domain", 1],
        ["Ticket", 2],
        ["Payment", 1],
      ]);
      assert.deepStrictEqual(yield* ada(counted(order.number)), [["Order", 1]]);
      assert.deepStrictEqual(yield* ada(counted("4242")), [["Card", 1]]);
      assert.deepStrictEqual(yield* ada(counted("example.com")), [
        ["Service", 1],
        ["Customer", 1],
        ["Contact", 1],
      ]);

      const desk = yield* as("Helper", ["support"], [help]);
      assert.deepStrictEqual(yield* desk(counted("cobol")), [["Ticket", 1]]);
      const clerk = yield* as("Clerk", ["billing"]);
      assert.deepStrictEqual(yield* clerk(counted("cobol")), [["Payment", 1]]);
      const writer = yield* as("Writer", ["content"]);
      assert.deepStrictEqual(yield* writer(counted("cobol")), []);

      const [tickets] = yield* ada(inquiry(Search.find({ q: "cobol", each: 1 }))).pipe(
        Effect.map(Array.filter(({ kind }) => kind === "Ticket")),
      );
      assert.lengthOf(tickets?.entries ?? [], 1);
      assert.isFalse(tickets?.isLast);
    }),
  );

  test.effect("has an index for each kind, so that it stays quick", () =>
    Effect.gen(function* () {
      const client = yield* SqlClient.SqlClient;
      const { stream } = yield* Database;
      const plans = Effect.gen(function* () {
        // An empty table is read as a whole otherwise.
        yield* client`set local enable_seqscan = off`;
        // Servers are too few for an index to be of use.
        return yield* Effect.forEach(Record.values(Record.remove(Search.places, "Server")), ({ table, text }) =>
          Stream.runCollect(
            stream(sql`explain select ${table.id} from ${table} where ${matching("Müller GmbH", text)}`).pipe(
              Stream.mapEffect((row) => Schema.decodeUnknownEffect(Line)(row)),
              Stream.map((line) => line["QUERY PLAN"]),
            ),
          ),
        );
      }).pipe(client.withTransaction);
      const names = Array.map(yield* plans, (plan) => /Index Scan on (\w+)/.exec(Array.join(plan, "\n"))?.[1]);
      assert.deepStrictEqual(names, [
        "customers_searchable",
        "contacts_searchable",
        "services_searchable",
        "domains_searchable",
        "invoices_searchable",
        "orders_searchable",
        "quotes_searchable",
        "tickets_searchable",
        "projects_searchable",
        "transactions_searchable",
        "pay_methods_searchable",
        "mistakes_searchable",
      ]);
    }),
  );
});
