import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Schema, Stream, String, Struct } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, DomainId, ServiceId } from "#domain/Ids";
import { Rate } from "#domain/Rate";
import { Outlook as OutlookView, type OutlookFilter } from "#domain/Renewals";
import { ContactPermission } from "#domain/Vocabulary";
import { Actor } from "#server/Actor";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Endings from "#server/Endings";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Orders from "#server/Orders";
import * as Outlook from "#server/Outlook";

import * as World from "../support/world.ts";

/** Refuses what has more in it than its schema tells. */
const exact = { onExcessProperty: "error" } as const;

const outlookOf = (
  id: CustomerId,
  permissions: ReadonlyArray<ContactPermission> = ContactPermission.literals,
  filter: OutlookFilter = {},
) =>
  inquiry(ofAccount(id)(Outlook.view(World.contactOf(id, permissions), filter))).pipe(
    Effect.tap(Schema.decodeEffect(Schema.toType(OutlookView), exact)),
  );

const seen = (id: CustomerId, permissions: ReadonlyArray<ContactPermission>) =>
  Effect.map(outlookOf(id, permissions), ({ entries }) => Array.map(entries, ({ what }) => what._tag));

/** The day of a month on which the services here are due. */
const dayIn = (year: number) => (month: number) =>
  CalendarDate.make(`${year}-${String.padStart(2, "0")(`${month}`)}-15`);

/** The entry of a customer who has no other. */
const only = (id: CustomerId) =>
  Effect.gen(function* () {
    const { entries } = yield* outlookOf(id);
    assert.strictEqual(entries.length, 1);
    return yield* Effect.fromNullishOr(entries[0]);
  });

const change = (id: DomainId, values: Partial<typeof tables.domains.$inferInsert>) =>
  operation(Writer.use((writer) => writer.update(tables.domains).set(values).where(eq(tables.domains.id, id))));

const end = (id: ServiceId, kind: "end_of_period" | "immediate" = "end_of_period") =>
  Endings.request(id, { kind, reason: "", stopDomain: false });

/** A customer with a service for 10 dollars a month that is paid for until 15 February. */
const start = Effect.gen(function* () {
  const { id } = yield* World.addCustomer();
  const product = yield* World.addProduct({ prices: { monthly: 1000 } });
  const service = yield* World.running(id, product);
  return { id, product, service };
});

layer(World.layer, { buildPerTest: true })("What is paid for again and again", (test) => {
  test.effect("says when a service is due, what it costs, and what comes until the end of the eleventh month", () =>
    Effect.gen(function* () {
      const { id, service } = yield* start;
      const entry = yield* only(id);
      World.isWith(entry, {
        day: "2025-02-15",
        price: World.dollars(1000),
        isAutomatic: true,
        method: null,
        invoice: null,
        isAhead: false,
      });
      World.isWith(entry.what, { _tag: "Service", id: service.id, cycle: "monthly", quantity: 1, addons: [] });
      assert.deepStrictEqual(
        Array.map(entry.payments, ({ day, price }) => `${day} ${price.amount}`),
        Array.map(Array.range(2, 12), (month) => `${dayIn(2025)(month)} 1000`),
      );
    }),
  );

  test.effect("counts an add-on with its service as long as both go on together", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const productId = yield* World.addAddon(product, 300, 0);
      const service = yield* World.running(id, product, {
        products: [{ ...World.cartProduct(product), addons: [{ productId, quantity: 1 }] }],
      });
      const together = yield* only(id);
      World.isWith(together, { day: "2025-02-15", price: World.dollars(1300) });
      const { read } = yield* Database;
      const addon = yield* known(read.query.services.findFirst({ where: { parentId: service.id } }));
      World.isWith(together.what, {
        id: service.id,
        addons: [{ id: addon.id, domain: service.domain, product: { en: "Backups" } }],
      });

      yield* World.onAccount(id, end(addon.id));
      const { entries } = yield* outlookOf(id);
      assert.deepStrictEqual(
        Array.map(entries, ({ isAutomatic, price, what }) => `${what.id} ${price.amount} ${isAutomatic}`),
        [`${service.id} 1000 true`, `${addon.id} 300 false`],
      );
    }),
  );

  test.effect("names the invoice as soon as there is one, and what is charged for it", () =>
    Effect.gen(function* () {
      const { id } = yield* start;
      yield* World.addPayMethod(id);
      World.isWith((yield* only(id)).method ?? undefined, { label: "4242" });
      yield* World.liveThrough("2025-02-01");
      const [invoice] = yield* World.unpaid(id);
      const entry = yield* only(id);
      World.isWith(entry, { day: "2025-02-15", price: World.dollars(1000), isAhead: false });
      World.isWith(entry.invoice ?? undefined, { id: invoice?.id, status: "unpaid" });
      assert.deepStrictEqual(
        Array.map(entry.payments, ({ day }) => day),
        [...Array.map(Array.range(2, 12), dayIn(2025)), dayIn(2026)(1)],
        "what is on the invoice is not counted twice",
      );
    }),
  );

  test.effect("names the invoice and what is charged for it only to whoever sees the invoices", () =>
    Effect.gen(function* () {
      const { id } = yield* start;
      yield* World.addPayMethod(id);
      yield* World.liveThrough("2025-02-01");
      const { entries } = yield* outlookOf(id, ["services"]);
      // What it costs and when is theirs to know, as they see the service.
      World.isWith(entries[0], { day: "2025-02-15", price: World.dollars(1000), method: null, invoice: null });
      assert.lengthOf(entries[0]?.payments ?? [], 12);
      const { content } = yield* inquiry(ofAccount(id)(Outlook.file(World.contactOf(id, ["services"]))));
      assert.notInclude(yield* Stream.mkString(Stream.decodeText(content)), "4242");
    }),
  );

  test.effect("comes to what is charged, whether taxes are added to the prices or contained in them", () =>
    Effect.gen(function* () {
      yield* World.setRules({ taxes: true });
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.taxRules).values({ name: { en: "VAT" }, level: 1, rate: Rate.make(19_000) }),
        ),
      );
      const { id } = yield* start;
      const amounts = Effect.map(only(id), ({ payments, price }) => `${price.amount} ${payments[0]?.price.amount}`);
      assert.strictEqual(yield* amounts, "1190 1190");
      yield* World.liveThrough("2025-02-01");
      const [invoice] = yield* World.unpaid(id);
      assert.strictEqual(invoice?.total, 1190);
      assert.strictEqual(yield* amounts, "1190 1190", "the invoice says the same");

      yield* World.setRules({ taxes: true, taxInclusive: true });
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      yield* World.running(other, yield* World.addProduct({ prices: { monthly: 1190 } }));
      World.isWith(yield* only(other), { price: World.dollars(1190) });
    }),
  );

  test.effect("expects nothing more of a service that ends, until that is withdrawn", () =>
    Effect.gen(function* () {
      const { id, service } = yield* start;
      const owner = yield* World.ownerOf(id);
      const asOwner = Effect.provideService(Actor, { ...owner, contactId: null, ip: "" });
      yield* World.onAccount(id, end(service.id));
      World.isWith(yield* only(id), { isAutomatic: false, isChangeable: true, method: null, payments: [] });

      const withdraw = World.onAccount(id, Endings.dismiss(service.id));
      yield* World.setRules({ cancellation: false });
      World.isWith(yield* only(id), { isChangeable: false });
      World.isWith(yield* Effect.flip(asOwner(withdraw)), {
        _tag: "Refused",
        rule: "cancellation_not_offered",
      });
      yield* World.setRules({ cancellation: true });
      yield* asOwner(withdraw);
      World.isWith(yield* only(id), { isAutomatic: true });
      World.isWith(yield* Effect.flip(withdraw), { _tag: "NotFound" });

      // What ends today is not paid for again.
      yield* World.onAccount(id, end(service.id, "immediate"));
      assert.strictEqual((yield* outlookOf(id)).count, 0);
    }),
  );

  test.effect("says whether a domain renews itself, and lets nobody switch that once it is in redemption", () =>
    Effect.gen(function* () {
      const { customer, domain } = yield* World.holding();
      World.isWith(yield* only(customer.id), { isAutomatic: true, isChangeable: true, isAhead: true });
      yield* change(domain.id, { autoRenew: false });
      World.isWith(yield* only(customer.id), { isAutomatic: false, isChangeable: true, payments: [] });
      yield* change(domain.id, { autoRenew: true, status: "redemption" });
      World.isWith(yield* only(customer.id), { isAutomatic: false, isChangeable: false });
    }),
  );

  test.effect("shows whoever asks only what they may see of their own account", () =>
    Effect.gen(function* () {
      const { customer } = yield* World.holding();
      const { id: other } = yield* start;
      assert.deepStrictEqual(yield* seen(other, ["services", "domains"]), ["Service"]);
      assert.deepStrictEqual(yield* seen(other, ["domains"]), []);
      assert.deepStrictEqual(yield* seen(customer.id, ["services"]), []);
      assert.deepStrictEqual(yield* seen(customer.id, ["domains"]), ["Domain"]);
    }),
  );

  test.effect("tells the first of many, and counts all", () =>
    Effect.gen(function* () {
      const { id, product } = yield* start;
      yield* World.running(id, product);
      const { count, entries } = yield* outlookOf(id, ContactPermission.literals, { first: 1 });
      assert.deepStrictEqual([entries.length, count], [1, 2]);
    }),
  );

  test.effect("is a file for a spreadsheet as well, with a row for each", () =>
    Effect.gen(function* () {
      const { id } = yield* start;
      const { content, name } = yield* inquiry(
        ofAccount(id)(Outlook.file(World.contactOf(id, ContactPermission.literals))),
      );
      assert.strictEqual(name, "renewals-2025-01-15.csv");
      const written = yield* Stream.mkString(Stream.decodeText(content));
      const [titles, row, ...rest] = Array.filter(String.split(/\r?\n/)(written), String.isNonEmpty);
      assert.include(titles, "Next due date");
      assert.include(row, "Plan 1");
      assert.include(row, "2025-02-15");
      assert.deepStrictEqual(rest, []);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A renewal that is ordered where it stands", (test) => {
  test.effect("is an order of nothing else, for the price that was seen", () =>
    Effect.gen(function* () {
      yield* World.setRules({ renewAhead: true });
      const { id, service } = yield* start;
      const renew = (total: number) =>
        World.onAccount(
          id,
          Orders.renew({ renewals: [], renewedServices: [service.id], total: World.dollars(total).amount }),
        );
      World.isWith(yield* Effect.flip(renew(999)), { _tag: "Refused", rule: "price_changed" });
      const { invoice } = yield* renew(1000);
      assert.strictEqual(invoice.total, 1000);
      yield* World.pay(invoice, "ahead");
      World.isWith(yield* only(id), { day: CalendarDate.make("2025-03-15"), invoice: null });
    }),
  );

  test.effect("is nothing for the services of others", () =>
    Effect.gen(function* () {
      yield* World.setRules({ renewAhead: true });
      const { service } = yield* start;
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      const refusal = yield* Effect.flip(
        World.onAccount(other, Orders.renew({ renewals: [], renewedServices: [service.id] })),
      );
      World.isWith(refusal, { _tag: "Refused", rule: "renewal_not_offered" });
      assert.deepStrictEqual(Array.map(yield* World.unpaid(other), Struct.get("id")), []);
    }),
  );
});
