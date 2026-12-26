import { assert, layer } from "@effect/vitest";
import { eq, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Record, Redacted, Schema, Stream, String } from "effect";
import { SqlClient } from "effect/sql";

import { Amount } from "#domain/Amount";
import { size } from "#domain/Page";
import type { Permission } from "#domain/Permission";
import { Phone } from "#domain/Phone";
import type { SearchFilter } from "#domain/Search";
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

/** All that is found, in one list. */
const searched = (filter: SearchFilter) => inquiry(Search.list(filter));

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
      const { read } = yield* Database;
      const { id: transactionId } = yield* Effect.fromNullishOr(
        yield* read.query.transactions.findFirst({ columns: { id: true }, where: { reference: "ch_cobol_1" } }),
      );
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.disputes).values({
            customerId,
            transactionId,
            gateway: "stripe",
            reference: "dp_cobol_1",
            amount: Amount.make(1000),
            reason: "",
            state: "answer",
          }),
        ),
      );
      yield* Desk.addContact(customerId, { name: "Cobol Friend" });
      const stored = yield* PaymentTokens.stored(Redacted.make("pm_1"));
      yield* operation(
        Writer.use((writer) =>
          writer
            .insert(tables.payMethods)
            .values({ customerId, gateway: "stripe", ...stored, label: "Visa •••• 4242", position: 0 }),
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
        ["Dispute", 1],
      ]);
      assert.deepStrictEqual(yield* ada(counted(order.number)), [["Order", 1]]);
      // The number of an order is made by chance and may have these digits as well.
      const withDigits = yield* ada(counted("4242"));
      assert.deepStrictEqual(
        Array.filter(withDigits, ([kind]) => kind !== "Order"),
        [["Card", 1]],
      );
      assert.deepStrictEqual(yield* ada(counted("example.com")), [
        ["Service", 1],
        ["Customer", 1],
        ["Contact", 1],
        ["Domain", 1],
        ["Invoice", 1],
        ["Order", 1],
        ["Ticket", 2],
        ["Dispute", 1],
      ]);

      const desk = yield* as("Helper", ["support"], [help]);
      assert.deepStrictEqual(yield* desk(counted("cobol")), [["Ticket", 1]]);
      const clerk = yield* as("Clerk", ["billing"]);
      assert.deepStrictEqual(yield* clerk(counted("cobol")), [
        ["Payment", 1],
        ["Dispute", 1],
      ]);
      const writer = yield* as("Writer", ["content"]);
      assert.deepStrictEqual(yield* writer(counted("cobol")), []);

      const [tickets] = yield* ada(inquiry(Search.find({ q: "cobol", each: 1 }))).pipe(
        Effect.map(Array.filter(({ kind }) => kind === "Ticket")),
      );
      assert.lengthOf(tickets?.entries ?? [], 1);
      assert.isFalse(tickets?.isLast);
    }),
  );

  test.effect("finds what customers have by the customer, after all that says it itself", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const lena = yield* someone("Lena Schmidt");
      const jonas = yield* someone("Jonas Weber");
      const { order } = yield* World.order(lena, { products: [World.cartProduct(plan)] });
      yield* World.order(jonas, { domains: [World.cartDomain("schmidt-weber.com")] });
      const ada = Desk.asAdmin(yield* Desk.addAdmin("Ada"));

      const all = yield* ada(searched({ q: "schmidt" }));
      assert.deepStrictEqual(
        Array.map(all.entries, ({ hit }) => hit._tag),
        ["Domain", "Customer", "Service", "Invoice", "Order"],
      );
      assert.deepStrictEqual(all.counts, [
        { kind: "Customer", count: 1 },
        { kind: "Service", count: 1 },
        { kind: "Domain", count: 1 },
        { kind: "Invoice", count: 1 },
        { kind: "Order", count: 1 },
      ]);
      assert.isNull(all.next);
      // The quick search has the same.
      assert.deepStrictEqual(
        Array.map(yield* ada(counted("schmidt")), ([kind]) => kind),
        ["Domain", "Customer", "Service", "Invoice", "Order"],
      );

      // One kind alone leaves the numbers of the others as they are.
      const orders = yield* ada(searched({ q: "schmidt", kind: "Order" }));
      assert.deepStrictEqual(orders.counts, all.counts);
      assert.deepStrictEqual(
        Array.map(orders.entries, ({ hit }) => (hit._tag === "Order" ? [hit.order.number, hit.total.amount] : [])),
        [[order.number, 1000]],
      );
    }),
  );

  test.effect("goes on in parts where the one before has ended, and tells when something was last done", () =>
    Effect.gen(function* () {
      const ada = Desk.asAdmin(yield* Desk.addAdmin("Ada"));
      const names = Array.makeBy(size + 5, (place) => `Schmidt ${String.padStart(3, "0")(`${place}`)}`);
      const ids = yield* Effect.forEach(names, (name) => someone(name));
      const first = yield* ada(searched({ q: "schmidt" }));
      assert.lengthOf(first.entries, size);
      assert.deepStrictEqual(first.counts, [{ kind: "Customer", count: names.length }]);
      const before = yield* Effect.fromNullishOr(first.next);
      const second = yield* ada(searched({ q: "schmidt", before }));
      assert.isNull(second.next);
      const found = Array.flatMap([...first.entries, ...second.entries], ({ hit }) =>
        hit._tag === "Customer" ? [hit.customer.id] : [],
      );
      assert.deepStrictEqual(found, Array.reverse(ids));

      const [newest] = first.entries;
      const id = yield* Effect.fromOption(Array.last(ids));
      yield* World.setDay("2031-05-06");
      yield* World.order(id, { domains: [World.cartDomain("later.com")] });
      const { entries } = yield* ada(searched({ q: "schmidt" }));
      assert.isTrue(
        DateTime.isLessThanOrEqualTo(
          yield* Effect.fromNullishOr(newest?.changedAt),
          yield* Effect.fromNullishOr(entries[0]?.changedAt),
        ),
      );
    }),
  );

  test.effect("does not say by the numbers of a customer whose something is, to whoever may not see customers", () =>
    Effect.gen(function* () {
      const customerId = yield* someone("Lena Schmidt", { phone: Phone.make("+4930123456") });
      yield* World.order(customerId, { domains: [World.cartDomain("cobol.com")] });
      // The first one may do everything.
      yield* Desk.addAdmin("Ada");
      const roleId = yield* operation(
        Staff.addRole({ name: "Sellers", permissions: ["orders", "services"], leavesOut: [] }),
      );
      const seller = Desk.asAdmin(yield* Desk.addAdmin("Bob", [], { roleId }));
      assert.deepStrictEqual(yield* seller(counted("schmidt")), []);
      assert.deepStrictEqual(yield* seller(counted("30123456")), []);
      assert.deepStrictEqual(yield* seller(counted("cobol")), [["Domain", 1]]);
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
        "billables_searchable",
        "disputes_searchable",
        "pay_methods_searchable",
        "mistakes_searchable",
      ]);
    }),
  );
});
