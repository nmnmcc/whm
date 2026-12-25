import { assert, layer } from "@effect/vitest";
import { Array, Effect, Schema, Stream, String, Struct } from "effect";

import type { CustomerId, OrderId, ServiceId } from "#domain/Ids";
import { OrderEntry, type OrderFilter, type OrderSelection, OrderSummary, OrderView } from "#domain/Orders";
import * as Rate from "#domain/Rate";
import { ContactPermission } from "#domain/Vocabulary";
import * as BankTransfers from "#server/BankTransfers";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as History from "#server/History";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Orders from "#server/Orders";
import * as Payments from "#server/Payments";
import * as Upgrades from "#server/Upgrades";
import * as Withdrawals from "#server/Withdrawals";

import * as World from "../support/world.ts";

/** Refuses what has more in it than its schema tells. */
const exact = { onExcessProperty: "error" } as const;

const listOf = (id: CustomerId, filter: OrderFilter = {}) =>
  inquiry(ofAccount(id)(Orders.list(filter))).pipe(
    Effect.tap(({ entries }) => Schema.decodeEffect(Schema.toType(Schema.Array(OrderEntry)), exact)(entries)),
    Effect.map(Struct.get("entries")),
  );

const viewOf = (id: CustomerId, order: OrderId) =>
  inquiry(ofAccount(id)(Orders.view(order))).pipe(Effect.tap(Schema.decodeEffect(Schema.toType(OrderView), exact)));

const everything = (id: CustomerId) => World.contactOf(id, ContactPermission.literals);

const fileOf = (id: CustomerId, selection: OrderSelection = {}) =>
  Effect.gen(function* () {
    const { content } = yield* inquiry(ofAccount(id)(Orders.file(everything(id), selection)));
    return Array.map(
      String.split("\r\n")(String.trim(yield* Stream.mkString(Stream.decodeText(content)))),
      String.split(","),
    );
  });

const summaryOf = (id: CustomerId) =>
  inquiry(ofAccount(id)(Orders.summary)).pipe(Effect.tap(Schema.decodeEffect(Schema.toType(OrderSummary), exact)));

const cancel = (id: CustomerId, order: OrderId) => World.onAccount(id, Withdrawals.cancel(order));
const note = (id: CustomerId, order: OrderId, notes: string) => World.onAccount(id, Orders.note(order, { notes }));

const refusal = <A, E extends object, R>(effect: Effect.Effect<A, E, R>, rule: string) =>
  Effect.map(Effect.flip(effect), (error) => World.isWith(error, { _tag: "Refused", rule }));

const tagsOf = (all: ReadonlyArray<{ readonly _tag: string }>) => Array.map(all, ({ _tag }) => _tag);

/** A customer with a domain and a running website of a small plan, beside which there is a big one. */
const start = Effect.gen(function* () {
  const { customer, domain } = yield* World.holding();
  const small = yield* World.addProduct({ prices: { monthly: 1000 }, values: { name: { en: "Starter" } } });
  const big = yield* World.addProduct({ prices: { monthly: 4000 }, values: { name: { en: "Business", de: "Firma" } } });
  yield* World.makeExchangeable(small, big);
  const website = yield* World.running(customer.id, small);
  return { id: customer.id, domain, small, big, website };
});

/** Orders another plan for a service, and answers the order of that. */
const change = Effect.fnUntraced(function* (
  id: CustomerId,
  service: ServiceId,
  productId: Parameters<typeof Upgrades.order>[1]["productId"],
) {
  yield* World.onAccount(id, Upgrades.order(service, { productId, cycle: "monthly", quantity: 1, choices: [] }));
  return yield* known(Effect.map(listOf(id), ([latest]) => latest));
});

const invoiceOf = ({ invoice }: Pick<OrderEntry, "invoice">) =>
  Effect.flatMap(known(Effect.succeed(invoice ?? undefined)), ({ id }) => World.invoiceNow(id));

layer(World.layer, { buildPerTest: true })("The orders of a customer", (test) => {
  test.effect("tell what is in each: what is new, what changes, and what goes on", () =>
    Effect.gen(function* () {
      yield* World.setRules({ renewAhead: true });
      const { big, domain, id, small, website } = yield* start;
      const changed = yield* change(id, website.id, big);
      const view = yield* viewOf(id, changed.id);
      assert.deepStrictEqual([view.change?.isMade, view.change?.service.id], [false, website.id]);
      assert.deepStrictEqual(view.change?.billed?.total, view.total);
      yield* World.order(id, {
        products: [World.cartProduct(small)],
        domains: [World.cartDomain("second.com")],
        renewals: [{ domainId: domain.id, years: 1 }],
        renewedServices: [website.id],
      });
      const [mixed] = yield* listOf(id);
      assert(mixed !== undefined);
      assert.deepStrictEqual(changed.contents.first, [
        {
          _tag: "Change",
          from: { product: { en: "Starter" }, quantity: 1, cycle: "monthly" },
          to: { product: { en: "Business", de: "Firma" }, quantity: 1, cycle: "monthly" },
        },
      ]);
      assert.strictEqual(mixed.contents.count, 4);
      assert.deepStrictEqual(tagsOf(mixed.contents.first), ["Service", "Domain", "DomainRenewal"]);
      assert.strictEqual(mixed.about.count, 4);

      const { domains, renewals, renewedServices, services } = yield* viewOf(id, mixed.id);
      assert.deepStrictEqual(
        Array.map([services, domains, renewals, renewedServices], (some) => some.length),
        [1, 1, 1, 1],
      );
      assert.deepStrictEqual(services[0]?.billed?.price, World.dollars(1000));
    }),
  );

  test.effect("are found by number, by what is in them, by what it is for, and by day", () =>
    Effect.gen(function* () {
      const { big, domain, id, website } = yield* start;
      yield* World.setDay("2025-01-20");
      const changed = yield* change(id, website.id, big);
      const [ofWebsite, ofDomain] = Array.drop(yield* listOf(id), 1);
      assert(ofWebsite !== undefined && ofDomain !== undefined);
      const found = (filter: OrderFilter) => Effect.map(listOf(id, filter), Array.map(Struct.get("id")));

      assert.deepStrictEqual(yield* found({ search: ofDomain.number }), [ofDomain.id]);
      assert.deepStrictEqual(yield* found({ search: "firma" }), [changed.id]);
      assert.deepStrictEqual(yield* found({ search: "starter" }), [changed.id, ofWebsite.id]);
      assert.deepStrictEqual(yield* found({ search: "nothing" }), []);
      assert.deepStrictEqual(yield* found({ about: website.id }), [changed.id, ofWebsite.id]);
      assert.deepStrictEqual(yield* found({ about: domain.id }), [ofDomain.id]);
      assert.deepStrictEqual(yield* found({ from: changed.placedOn }), [changed.id]);
      assert.deepStrictEqual(yield* found({ until: ofDomain.placedOn }), [ofWebsite.id, ofDomain.id]);
      assert.deepStrictEqual(yield* found({ part: "open" }), [changed.id]);
      assert.deepStrictEqual(yield* found({ before: changed.id }), [ofWebsite.id, ofDomain.id]);

      const { all, parts, products } = yield* summaryOf(id);
      assert.deepStrictEqual({ all, parts }, { all: 3, parts: { open: 1, done: 2, withdrawn: 0 } });
      assert.deepStrictEqual(tagsOf(products), ["Service", "Domain"]);
      const [head, row, ...others] = yield* fileOf(id, { part: "open" });
      assert.deepStrictEqual(head, ["Order", "Contents", "Product", "Ordered on", "Status", "Invoice", "Amount"]);
      assert(row !== undefined);
      assert.includeMembers([...row], ["Change from Starter to Business", "2025-01-20"]);
      assert.deepStrictEqual(others, []);
    }),
  );

  test.effect("are cancelled with their invoice as long as nothing of them is paid", () =>
    Effect.gen(function* () {
      yield* World.setRules({ cancelOrdersAfter: 14 });
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, values: { stock: 5 } });
      const { invoice, order } = yield* World.order(id, { products: [World.cartProduct(plan)] });
      const { givenUpOn, isCancellable } = yield* viewOf(id, order.id);
      assert.deepStrictEqual([isCancellable, givenUpOn], [true, "2025-01-29"]);
      yield* cancel(id, order.id);

      const { invoice: told, services, status, ...after } = yield* viewOf(id, order.id);
      assert.deepStrictEqual([status, told?.status, services[0]?.status], ["cancelled", "cancelled", "cancelled"]);
      assert.deepStrictEqual([after.isCancellable, after.givenUpOn], [false, null]);
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "cancelled" });
      yield* refusal(cancel(id, order.id), "order_not_cancellable");
    }),
  );

  test.effect("are cancelled although a transfer is announced for them, which then nobody waits for any more", () =>
    Effect.gen(function* () {
      yield* World.setRules({ cancelOrdersAfter: 14 });
      yield* Payments.saveGateway({ name: "banktransfer", enabled: true, settings: World.bankAccount });
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice, order } = yield* World.order(id, { products: [World.cartProduct(plan)] });
      yield* World.onAccount(id, BankTransfers.announce(invoice.id, "banktransfer"));
      // As long as the money is waited for, nothing is given up by itself.
      World.isWith(yield* viewOf(id, order.id), { isCancellable: true, givenUpOn: null });
      yield* cancel(id, order.id);
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "cancelled", hold: null });
      World.isWith(yield* viewOf(id, order.id), { status: "cancelled", isCancellable: false });
    }),
  );

  test.effect("tell what is paid next, and when, with the taxes of it", () =>
    Effect.gen(function* () {
      yield* World.setRules({ taxes: true });
      const vat = { level: 1, name: { en: "VAT" }, rate: Rate.Rate.make(20_000) } as const;
      yield* operation(Writer.use((writer) => writer.insert(tables.taxRules).values(vat)));
      const { customer, domain } = yield* World.holding();
      const { id } = customer;
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, values: { taxable: true } });
      const website = yield* World.running(id, plan);
      const { order } = yield* World.order(id, { products: [World.cartProduct(plan)] });
      // Nobody knows yet from when on it runs.
      World.isWith(yield* viewOf(id, order.id), { next: null });
      const nextOf = Effect.fnUntraced(function* (of: OrderId | null) {
        return (yield* viewOf(id, yield* Effect.fromNullishOr(of))).next;
      });
      const { nextDue } = yield* World.serviceNow(website.id);
      World.isWith((yield* nextOf(website.orderId)) ?? undefined, { on: nextDue, total: World.dollars(1200) });
      World.isWith((yield* nextOf(domain.orderId)) ?? undefined, { on: domain.nextDue });
    }),
  );

  test.effect("are not cancelled by their customer once money has come or something runs", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "order" });
      const running = yield* World.order(id, { products: [World.cartProduct(plan)] });
      yield* World.work;
      yield* refusal(cancel(id, running.order.id), "order_not_cancellable");
      const slow = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "accept" });
      const paid = yield* World.order(id, { products: [World.cartProduct(slow)] });
      yield* World.pay(paid.invoice, "paid");
      yield* refusal(cancel(id, paid.order.id), "order_not_cancellable");
      assert.isFalse((yield* viewOf(id, paid.order.id)).isCancellable);
    }),
  );

  test.effect("have the change of a plan among them, which is made when it is paid and not if it is cancelled", () =>
    Effect.gen(function* () {
      const { big, id, small, website } = yield* start;
      const given = yield* change(id, website.id, big);
      World.isWith(given, { status: "pending" });
      yield* cancel(id, given.id);
      World.isWith(yield* invoiceOf(given), { status: "cancelled" });
      World.isWith(yield* viewOf(id, given.id), { status: "cancelled", isCancellable: false });
      World.isWith(yield* World.serviceNow(website.id), { productId: small });

      const taken = yield* change(id, website.id, big);
      yield* World.pay(yield* invoiceOf(taken), "bigger");
      yield* World.work;
      const { change: made, status } = yield* viewOf(id, taken.id);
      assert.deepStrictEqual([status, made?.isMade], ["active", true]);
      World.isWith(yield* World.serviceNow(website.id), { productId: big });

      // What costs nothing is made at once.
      const back = yield* change(id, website.id, small);
      World.isWith(back, { status: "active", invoice: null });
      World.isWith((yield* viewOf(id, back.id)).change ?? undefined, { isMade: true });
    }),
  );

  test.effect("give a change up on the day that was told if nobody pays for it", () =>
    Effect.gen(function* () {
      yield* World.setRules({ cancelOrdersAfter: 3 });
      const { big, id, small, website } = yield* start;
      const { id: order } = yield* change(id, website.id, big);
      World.isWith(yield* viewOf(id, order), { givenUpOn: "2025-01-18" });
      yield* World.liveThrough("2025-01-17");
      World.isWith(yield* viewOf(id, order), { status: "pending" });
      yield* World.liveThrough("2025-01-18");
      World.isWith(yield* viewOf(id, order), { status: "cancelled", givenUpOn: null });
      World.isWith(yield* World.serviceNow(website.id), { productId: small });
    }),
  );

  test.effect("take what the customer has to say until somebody deals with them", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice, order } = yield* World.order(id, { products: [World.cartProduct(plan)] });
      yield* note(id, order.id, "Please set it up on Monday.");
      World.isWith(yield* viewOf(id, order.id), { notes: "Please set it up on Monday." });
      World.isWith(yield* inquiry(Orders.staffView(order.id)), { notes: "Please set it up on Monday." });
      yield* World.pay(invoice, "paid");
      yield* World.work;
      yield* refusal(note(id, order.id, "Tuesday"), "order_not_pending");
    }),
  );

  test.effect("do not say what their customer was suspected of, nor who of the staff dealt with them", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { order } = yield* World.order(id, { products: [World.cartProduct(plan)] });
      yield* World.onAccount(id, Withdrawals.withdraw(order.id, { reason: "fraud", endsRunning: false }));
      assert.deepStrictEqual(Array.map(yield* listOf(id), Struct.get("status")), ["cancelled"]);
      World.isWith(yield* viewOf(id, order.id), { status: "cancelled" });
      assert.strictEqual((yield* listOf(id, { part: "withdrawn" })).length, 1);
      const { entries } = yield* inquiry(ofAccount(id)(History.of(everything(id), { about: order.id })));
      assert.deepStrictEqual(
        Array.map(entries, ({ activity }) => activity._tag),
        ["CreditNoteIssued", "InvoiceCreated", "OrderPlaced"],
      );
    }),
  );

  test.effect("are nobody else's", () =>
    Effect.gen(function* () {
      const { id, website } = yield* start;
      const other = yield* World.addCustomer("Bob");
      const [order] = yield* listOf(id);
      assert(order !== undefined);
      assert.deepStrictEqual(yield* listOf(other.id), []);
      assert.strictEqual((yield* summaryOf(other.id)).all, 0);
      const refused = yield* Effect.forEach(
        [
          Effect.asVoid(viewOf(other.id, order.id)),
          Effect.asVoid(cancel(other.id, order.id)),
          Effect.asVoid(note(other.id, order.id, "Mine")),
        ],
        Effect.flip,
      );
      assert.deepStrictEqual(tagsOf(refused), ["NotFound", "NotFound", "NotFound"]);
      const read = yield* inquiry(ofAccount(other.id)(History.of(everything(other.id), { about: website.id })));
      assert.deepStrictEqual(read.entries, []);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("The history of what a customer has", (test) => {
  test.effect("tells what happened to one thing, as far as its reader may see it", () =>
    Effect.gen(function* () {
      const { big, id, website } = yield* start;
      const order = yield* change(id, website.id, big);
      yield* World.pay(yield* invoiceOf(order), "bigger");
      yield* World.work;
      const read = (permissions: ReadonlyArray<ContactPermission>, about: OrderId | ServiceId) =>
        Effect.map(inquiry(ofAccount(id)(History.of(World.contactOf(id, permissions), { about }))), ({ entries }) =>
          Array.map(entries, ({ activity }) => activity._tag),
        );
      const all = yield* read(ContactPermission.literals, website.id);
      assert.includeMembers(all, ["UpgradeApplied", "ServiceActed"]);
      assert.deepStrictEqual(yield* read(["support"], website.id), []);
      const ofOrder = yield* read(["orders"], order.id);
      assert.deepStrictEqual(ofOrder, ["OrderAccepted", "OrderPlaced"]);
      assert.include(yield* read(["orders", "billing"], order.id), "InvoicePaid");
      const written = yield* Database.use(({ read: { query } }) => query.activities.findMany());
      assert.isAbove(written.length, all.length);
    }),
  );
});
