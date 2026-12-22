import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Schema, Struct } from "effect";

import type { CustomerSession } from "#domain/Access";
import { Amount } from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import { ContactId, type CustomerId, type DomainId, type InvoiceId, UserId } from "#domain/Ids";
import * as Rate from "#domain/Rate";
import { CurrencyCode, Email } from "#domain/Text";
import { ContactPermission } from "#domain/Vocabulary";
import { Waiting as WaitingView } from "#domain/Waiting";
import * as Billing from "#server/Billing";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Holds from "#server/Holds";
import * as Invoices from "#server/Invoices";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Quotes from "#server/Quotes";
import * as Waiting from "#server/Waiting";

import { addAdmin, addDepartment, addStatus, answer, open, reply } from "../support/desk.ts";
import * as World from "../support/world.ts";

/** Someone in an account who may do only this. */
const contactOf = (id: CustomerId, permissions: ReadonlyArray<ContactPermission>): CustomerSession => ({
  id,
  name: "Ada Lovelace",
  email: Email.make("ada@example.com"),
  as: {
    _tag: "Contact",
    id: ContactId.make("0199a0b2-0000-7000-8000-000000000001"),
    userId: UserId.make("0199a0b2-0000-7000-8000-000000000002"),
    name: "Grace",
  },
  permissions,
  currency: CurrencyCode.make("USD"),
  language: "en",
  region: null,
  timeZone: null,
  gateway: null,
});

const waitingFor = (id: CustomerId, permissions: ReadonlyArray<ContactPermission> = ContactPermission.literals) =>
  inquiry(ofAccount(id)(Waiting.view(contactOf(id, permissions)))).pipe(Effect.tap(Schema.encodeEffect(WaitingView)));

const nothing = {
  payment: null,
  domains: { first: [], count: 0 },
  tickets: { first: [], count: 0 },
  quotes: { first: [], count: 0 },
  payMethod: null,
};

const invoiceFor = (id: CustomerId, amount: number, due: string) =>
  World.onAccount(
    id,
    Effect.gen(function* () {
      const invoice = yield* Billing.write({
        due: CalendarDate.make(due),
        notes: "",
        lines: [{ description: "Work by hand", amount: Amount.make(amount), taxable: false }],
      });
      yield* Invoices.publish(invoice, false);
      return invoice;
    }),
  );

const hold = (id: InvoiceId) =>
  operation(Billing.withOwnerOf(id)(Holds.put(id, { _tag: "Payment", until: CalendarDate.make("2025-03-20") })));

const quoteFor = (id: CustomerId, subject: string, validUntil: string) =>
  operation(
    Effect.gen(function* () {
      const quote = yield* Quotes.create({
        recipient: { _tag: "Customer", id },
        subject,
        validUntil: CalendarDate.make(validUntil),
        introduction: "",
        deposit: null,
        notes: "",
        staffNotes: "",
        lines: [
          {
            description: "Design",
            details: "",
            quantity: 1,
            unitPrice: Amount.make(1000),
            discount: Rate.zero,
            taxable: false,
          },
        ],
      });
      yield* Quotes.send(quote);
      return quote;
    }),
  );

const expiring = (expires: string) =>
  operation(Writer.use((writer) => writer.update(tables.payMethods).set({ expires })));

const change = (id: DomainId, values: Partial<typeof tables.domains.$inferInsert>) =>
  operation(Writer.use((writer) => writer.update(tables.domains).set(values).where(eq(tables.domains.id, id))));

layer(World.layer, { buildPerTest: true })("What waits for a customer", (test) => {
  test.effect("is nothing as long as they have nothing to do", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      assert.deepStrictEqual(yield* waitingFor(id), nothing);
    }),
  );

  test.effect("is what there is to pay, to the cent, with the part that is late and since when", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      yield* invoiceFor(other, 77_777, "2025-01-20");
      const second = yield* invoiceFor(id, 21_420, "2025-02-10");
      const first = yield* invoiceFor(id, 9639, "2025-01-31");
      // A draft is with staff alone.
      yield* World.onAccount(
        id,
        Billing.write({
          due: CalendarDate.make("2025-01-31"),
          notes: "",
          lines: [{ description: "Not sent yet", amount: Amount.make(5000), taxable: false }],
        }),
      );

      // On the day itself nothing is late.
      yield* World.setDay("2025-01-31");
      const { payment: before } = yield* waitingFor(id);
      assert.deepStrictEqual(before?.balance, World.dollars(31_059));
      assert.isNull(before?.overdue);
      assert.strictEqual(before?.invoices.count, 2);
      assert.deepStrictEqual(
        Array.map(before?.invoices.first ?? [], ({ balance, id: invoice }) => [invoice, balance.amount]),
        [
          [first, 9639],
          [second, 21_420],
        ],
      );

      yield* World.setDay("2025-02-01");
      const { payment: after } = yield* waitingFor(id);
      assert.deepStrictEqual(after?.overdue, { balance: World.dollars(9639), since: CalendarDate.make("2025-02-01") });
      assert.deepStrictEqual(after?.balance, World.dollars(31_059));

      // Nobody is asked to pay again while a payment is on its way.
      yield* hold(first);
      World.isWith((yield* waitingFor(id)).payment ?? undefined, { balance: World.dollars(21_420), overdue: null });
      yield* World.pay(yield* World.invoiceNow(first), "one");
      yield* World.pay(yield* World.invoiceNow(second), "two");
      assert.deepStrictEqual(yield* waitingFor(id), nothing);
    }),
  );

  test.effect("names a few of many, and counts all", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* Effect.forEach(Array.range(1, 5), () => invoiceFor(id, 100, "2025-02-10"));
      const { payment } = yield* waitingFor(id);
      assert.deepStrictEqual(payment?.balance, World.dollars(500));
      assert.strictEqual(payment?.invoices.count, 5);
      assert.strictEqual(payment?.invoices.first.length, 3);
    }),
  );

  test.effect("are domains that end within 30 days and are not renewed, until their renewal is paid for", () =>
    Effect.gen(function* () {
      const { customer, domain } = yield* World.holding();
      const { id } = customer;
      const named = Effect.map(waitingFor(id), ({ domains }) => Array.map(domains.first, Struct.get("name")));
      const ends = { expiresOn: CalendarDate.make("2025-02-13"), nextDue: CalendarDate.make("2025-02-13") };
      yield* change(domain.id, { ...ends, autoRenew: false });
      assert.deepStrictEqual(yield* named, [domain.name]);
      yield* change(domain.id, { expiresOn: CalendarDate.make("2025-02-14") });
      assert.deepStrictEqual(yield* named, []);
      yield* change(domain.id, { ...ends, autoRenew: true });
      assert.deepStrictEqual(yield* named, []);
      // Once it has expired, it is lost whatever was chosen.
      yield* change(domain.id, { ...ends, expiresOn: CalendarDate.make("2025-01-10"), status: "grace" });
      assert.deepStrictEqual(yield* named, [domain.name]);
      yield* change(domain.id, { nextDue: CalendarDate.make("2026-01-10") });
      assert.deepStrictEqual(yield* named, []);
    }),
  );

  test.effect("are tickets in which the next word is theirs", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const desk = yield* addDepartment("Desk");
      const admin = yield* addAdmin("Grace");
      const ticket = yield* open(id, desk);
      const count = Effect.map(waitingFor(id), ({ tickets }) => tickets.count);
      assert.strictEqual(yield* count, 0);
      yield* answer(admin, ticket.id);
      World.isWith((yield* waitingFor(id)).tickets.first[0], { number: ticket.number, subject: "No mail" });
      yield* reply(id, ticket.number);
      assert.strictEqual(yield* count, 0);
      yield* answer(admin, ticket.id, { status: yield* addStatus("Please check", "resting") });
      assert.strictEqual(yield* count, 1);
      yield* answer(admin, ticket.id, { status: "closed" });
      assert.strictEqual(yield* count, 0);
    }),
  );

  test.effect("are quotes that they can still accept", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const later = yield* quoteFor(id, "A new shop", "2025-02-14");
      const sooner = yield* quoteFor(id, "A move", "2025-01-20");
      const quotes = Effect.map(waitingFor(id), ({ quotes: found }) => Array.map(found.first, Struct.get("id")));
      assert.deepStrictEqual(yield* quotes, [sooner, later]);
      yield* World.setDay("2025-01-21");
      assert.deepStrictEqual(yield* quotes, [later]);
      yield* World.onAccount(id, Quotes.decline(later));
      assert.deepStrictEqual(yield* quotes, []);
    }),
  );

  test.effect("is the payment method that would be charged, after its last month", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.addPayMethod(id);
      const ended = Effect.map(waitingFor(id), ({ payMethod }) => payMethod?.label ?? null);
      assert.isNull(yield* ended);
      yield* expiring("2025-01");
      assert.isNull(yield* ended);
      yield* expiring("2024-12");
      assert.strictEqual(yield* ended, "4242");
    }),
  );

  test.effect("is told as far as someone may do something about it", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* invoiceFor(id, 100, "2025-02-10");
      yield* quoteFor(id, "A move", "2025-01-20");
      const ticket = yield* open(id, yield* addDepartment("Desk"));
      yield* answer(yield* addAdmin("Grace"), ticket.id);
      const seen = (permissions: ReadonlyArray<ContactPermission>) =>
        Effect.map(waitingFor(id, permissions), ({ payment, quotes, tickets }) => [
          payment?.invoices.count ?? 0,
          tickets.count,
          quotes.count,
        ]);
      assert.deepStrictEqual(yield* seen(["billing"]), [1, 0, 0]);
      assert.deepStrictEqual(yield* seen(["support"]), [0, 1, 0]);
      assert.deepStrictEqual(yield* seen(["quotes"]), [0, 0, 1]);
      assert.deepStrictEqual(yield* waitingFor(id, []), nothing);
    }),
  );
});
