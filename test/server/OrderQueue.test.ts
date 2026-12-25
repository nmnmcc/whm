import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, HashMap, Predicate, Ref, Schema, Stream, String, Struct } from "effect";
import { TestClock } from "effect/testing";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { Cart } from "#domain/Cart";
import type { AdminId, CustomerId, OrderId, UserId } from "#domain/Ids";
import { type OrdersInFile, OrderSequence, StaffOrderEntry, StaffOrderFilter, StaffOrderView } from "#domain/Orders";
import { PromotionCode } from "#domain/Promotions";
import * as Rate from "#domain/Rate";
import { CountryCode, Email, HostName } from "#domain/Text";
import * as Acceptance from "#server/Acceptance";
import * as Accounts from "#server/Accounts";
import { inPerson } from "#server/Actor";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Exports from "#server/Exports";
import * as Failures from "#server/Failures";
import * as Judging from "#server/Judging";
import { inquiry, known, operation } from "#server/Operation";
import * as OrderList from "#server/OrderList";
import * as Orders from "#server/Orders";
import * as Selling from "#server/Selling";
import * as Timeline from "#server/Timeline";
import * as Withdrawals from "#server/Withdrawals";

import { addAdmin, as, asAdmin } from "../support/desk.ts";
import { addressIn, placed } from "../support/places.ts";
import * as World from "../support/world.ts";

const exact = { onExcessProperty: "error" } as const;

type Asked = typeof StaffOrderFilter.Encoded;

const list = (asked: Asked) =>
  Effect.gen(function* () {
    const part = yield* inquiry(OrderList.list(yield* Schema.decodeEffect(StaffOrderFilter)(asked)));
    return yield* Schema.encodeEffect(OrderSequence.Part(StaffOrderEntry), exact)(part);
  });
const found = (asked: Asked) => Effect.map(list(asked), ({ entries }) => Array.map(entries, Struct.get("id")));

const viewOf = (id: OrderId) =>
  Effect.tap(inquiry(Orders.staffView(id)), (view) => Schema.decodeEffect(Schema.toType(StaffOrderView), exact)(view));

const stepsOf = (id: OrderId) =>
  Effect.map(viewOf(id), (view) => Struct.pick(view, ["state", "acceptedAt", "dueOn", "renewsOn"]));

const checksOf = (id: OrderId) => Effect.map(viewOf(id), Struct.get("checks"));

/** Someone who signs in to an account, at an address. */
const asUser = (id: UserId | null, ip: string) =>
  as(id === null ? { _tag: "System" } : { _tag: "User", id, contactId: null, ip });

const change = (id: CustomerId, values: Partial<typeof tables.customers.$inferInsert>) =>
  operation(Writer.use((writer) => writer.update(tables.customers).set(values).where(eq(tables.customers.id, id))));

const longAgo = DateTime.makeUnsafe("2020-01-01T00:00:00Z");

/** A customer of old, with an address of their own, for whom nothing is unusual. */
const regular = (name: string, values: Parameters<typeof World.addCustomer>[1] = {}) =>
  World.addCustomer(name, { email: Email.make(`${name}@${name}.example`), createdAt: longAgo, ...values });

const hosted = (product: Parameters<typeof World.cartProduct>[0], domain: string): Partial<Cart> => ({
  products: [{ ...World.cartProduct(product), domain: HostName.make(domain) }],
});

/** Sells a plan to a customer. */
const sell = (id: CustomerId, by: AdminId, product: Parameters<typeof World.cartProduct>[0]) =>
  World.onAccount(
    id,
    Selling.sell({
      cart: {
        products: [{ ...World.cartProduct(product), addons: [], fees: null }],
        domains: [],
        reduction: null,
      },
      registrant: World.registrant,
      gateway: null,
      notes: "",
      isAccepted: false,
      isConfirmed: false,
      invoicing: "sent",
    }),
  ).pipe(asAdmin(by));

const addVat = operation(
  Writer.use((writer) =>
    writer.insert(tables.taxRules).values({ level: 1, name: { en: "VAT" }, rate: Rate.Rate.make(19_000) }),
  ),
);

layer(World.layer, { buildPerTest: true })("The orders that staff work off", (test) => {
  test.effect("are found by their number, their customer and the domains in them", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const ada = yield* regular("ada", { company: "Engines Ltd." });
      const bob = yield* regular("bob");
      const one = yield* World.order(ada.id, hosted(plan, "xn--bcher-kva.example"));
      const other = yield* World.order(bob.id, { domains: [World.cartDomain("bobs-shop.com")] });
      const [first, second] = [one.order.id, other.order.id];
      assert.deepStrictEqual(yield* found({}), [second, first]);
      assert.deepStrictEqual(yield* found({ search: one.order.number }), [first]);
      assert.deepStrictEqual(yield* found({ search: "ENGINES ada" }), [first]);
      assert.deepStrictEqual(yield* found({ search: "bob@bob" }), [second]);
      assert.deepStrictEqual(yield* found({ search: "bücher" }), [first]);
      assert.deepStrictEqual(yield* found({ search: "bobs-shop.com" }), [second]);
      assert.deepStrictEqual(yield* found({ search: "%" }), []);
      assert.deepStrictEqual(yield* found({ search: "ada", customerId: bob.id }), []);
    }),
  );

  test.effect("are paid, unpaid, or have nothing to pay", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id } = yield* regular("ada");
      const place = World.order(id, hosted(plan, "ada.example"));
      const paid = yield* place;
      yield* World.pay(paid.invoice, "first");
      const unpaid = yield* place;
      const withdrawn = yield* place;
      yield* operation(
        Orders.withOwnerOf(withdrawn.order.id)(Withdrawals.withdraw(withdrawn.order.id, { endsRunning: false })),
      );
      assert.deepStrictEqual(yield* found({ payment: "paid" }), [paid.order.id]);
      assert.deepStrictEqual(yield* found({ payment: "unpaid" }), [unpaid.order.id]);
      assert.deepStrictEqual(yield* found({ payment: "none" }), [withdrawn.order.id]);
    }),
  );

  test.effect("are each in one part of the list, by what is missing of those that were accepted", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "accept" });
      const { id } = yield* regular("ada");
      const accepted = (cart: Partial<Cart>, isPaid = true) =>
        Effect.gen(function* () {
          const { invoice, order } = yield* World.order(id, cart);
          if (isPaid) yield* World.pay(invoice, order.number);
          yield* World.onAccount(id, Effect.ignore(Acceptance.accept(order.id)));
          return order.id;
        });
      const pending = (yield* World.order(id, hosted(plan, "a.example"))).order.id;
      const unpaid = yield* accepted(hosted(plan, "b.example"), false);
      const done = yield* accepted(hosted(plan, "c.example"));
      const unmade = yield* accepted(hosted(plan, "d.example"), false);
      const unregistered = yield* accepted({ domains: [World.cartDomain("ada.com")] });
      const withdrawn = (yield* World.order(id, hosted(plan, "e.example"))).order.id;
      yield* World.onAccount(id, Withdrawals.withdraw(withdrawn, { reason: "fraud", endsRunning: false }));

      const { read } = yield* Database;
      const service = yield* known(read.query.services.findFirst({ where: { orderId: unmade } }));
      const domain = yield* known(read.query.domains.findFirst({ where: { orderId: unregistered } }));
      const trouble = { _tag: "Elsewhere", detail: "No answer." } as const;
      yield* operation(
        Effect.all([
          Failures.record({ _tag: "Provision", serviceId: service.id, work: "create" }, "d.example", trouble),
          Failures.record({ _tag: "Registrar", domainId: domain.id, work: "register" }, "ada.com", trouble),
        ]),
      );

      const parts = { pending: [pending], failed: [unregistered, unmade], unpaid: [unpaid], active: [done] } as const;
      for (const state of Struct.keys(parts)) {
        assert.deepStrictEqual(yield* found({ status: state }), [...parts[state]], state);
      }
      const { entries } = yield* list({});
      assert.deepStrictEqual(Array.map(entries, Struct.get("state")), [
        "fraud",
        "failed",
        "failed",
        "active",
        "unpaid",
        "pending",
      ]);
      const counts = { all: 6, pending: 1, failed: 2, unpaid: 1, active: 1, cancelled: 0, fraud: 1 };
      assert.deepStrictEqual(yield* inquiry(OrderList.counts({})), counts);
      const paid = yield* inquiry(OrderList.counts({ payment: "paid" }));
      assert.deepStrictEqual(paid, { ...counts, all: 2, pending: 0, failed: 1, unpaid: 0, fraud: 0 });
      // It is done, whatever came of an attempt before.
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.services).set({ status: "active" }).where(eq(tables.services.id, service.id)),
        ),
      );
      assert.deepStrictEqual(yield* found({ status: "failed" }), [unregistered]);
    }),
  );

  test.effect("say what is in them, are found by their days, and go into a file like that", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, values: { name: { en: "Box" } } });
      const { id } = yield* regular("ada");
      const early = (yield* World.order(id, hosted(plan, "a.example"))).order;
      yield* World.liveThrough("2025-02-01");
      const late = (yield* World.order(id, { domains: [World.cartDomain("ada.com")] })).order;
      const { entries } = yield* list({});
      const [second, first] = entries;
      World.isWith(first ?? {}, {
        contents: { first: [{ _tag: "Service", product: { en: "Box" }, quantity: 1 }], count: 1 },
      });
      World.isWith(second ?? {}, { contents: { first: [{ _tag: "Domain", kind: "register", years: 1 }], count: 1 } });
      assert.deepStrictEqual(Array.map(first?.about.first ?? [], Struct.get("_tag")), ["Service"]);
      assert.deepStrictEqual(yield* found({ placedUntil: "2025-01-31" }), [early.id]);
      assert.deepStrictEqual(yield* found({ placedFrom: "2025-01-16" }), [late.id]);

      const numbersIn = (which: OrdersInFile) =>
        Effect.gen(function* () {
          const { content } = yield* inquiry(Exports.ofOrders(which, { language: "en", timeZone: null }));
          const text = yield* content.pipe(Stream.decodeText, Stream.mkString);
          return Array.map([early, late], ({ number }) => String.includes(number)(text));
        });
      assert.deepStrictEqual(yield* numbersIn({}), [true, true]);
      assert.deepStrictEqual(yield* numbersIn({ orders: [late.id] }), [false, true]);
      assert.deepStrictEqual(yield* numbersIn({ placedUntil: CalendarDate.make("2025-01-31") }), [true, false]);
    }),
  );

  test.effect("are in the order that staff ask for, and go on where a part ended", () =>
    Effect.gen(function* () {
      const cheap = yield* World.addProduct({ prices: { monthly: 300 } });
      const dear = yield* World.addProduct({ prices: { monthly: 9000 } });
      const zoe = yield* regular("zoe");
      const emil = yield* World.addCustomer("Émil");
      const first = (yield* World.order(zoe.id, hosted(dear, "a.example"))).order.id;
      const second = (yield* World.order(emil.id, hosted(cheap, "b.example"))).order.id;
      const third = (yield* World.order(zoe.id, hosted(cheap, "c.example"))).order.id;
      assert.deepStrictEqual(yield* found({ order: "placed" }), [first, second, third]);
      assert.deepStrictEqual(yield* found({ order: "customer" }), [second, first, third]);
      assert.deepStrictEqual(yield* found({ order: "-total" }), [first, third, second]);
      assert.deepStrictEqual(yield* found({ before: `customer~emil~${second}` }), [first, third]);
      assert.deepStrictEqual(yield* found({ before: `-total~90~${first}`, status: "pending" }), [third, second]);
    }),
  );

  test.effect("say who placed them, and from where only if that was the customer", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id, ownerId } = yield* regular("ada");
      const other = yield* regular("bob");
      const grete = yield* addAdmin("Grete");
      const own = yield* World.order(id, hosted(plan, "a.example")).pipe(asUser(ownerId, "::ffff:198.51.100.7"));
      const helped = yield* World.order(id, hosted(plan, "b.example")).pipe(asUser(other.ownerId, "2001:db8:1:2::3"));
      const sold = yield* sell(id, grete, plan);
      World.isWith(yield* viewOf(own.order.id), { placedBy: { as: "owner", name: "ada" }, ip: "198.51.100.7" });
      World.isWith(yield* viewOf(helped.order.id), { placedBy: { as: "contact", name: "bob" }, ip: "2001:db8:1:2::3" });
      World.isWith(yield* viewOf(sold.id), { placedBy: { as: "staff", name: "Grete" }, ip: null });
      const { entries } = yield* list({});
      assert.deepStrictEqual(
        Array.map(entries, ({ placedBy }) => placedBy?.name),
        ["Grete", "bob", "ada"],
      );
      assert.deepStrictEqual(yield* found({ network: "198.51.100.0/24" }), [own.order.id]);
      assert.deepStrictEqual(yield* found({ network: "2001:db8:1:2::/64" }), [helped.order.id]);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("What an order is made of", (test) => {
  /** A plan with a fee for setting it up and an add-on, and a promotion that takes something off the plan. */
  const mixed = Effect.gen(function* () {
    yield* addVat;
    const plan = yield* World.addProduct({ prices: { monthly: 1001 }, values: { taxable: true } });
    const backup = yield* World.addAddon(plan, 333, 0, "monthly", { taxable: true });
    const promotion = PromotionCode.make("SPRING");
    yield* operation(
      Effect.gen(function* () {
        const writer = yield* Writer;
        const setupFee = Amount.Amount.make(500);
        yield* writer.update(tables.prices).set({ setupFee }).where(eq(tables.prices.productId, plan));
        yield* writer
          .insert(tables.promotions)
          .values({ code: promotion, discount: { _tag: "Percent", rate: Rate.Rate.make(10_000) }, cycles: [] });
      }),
    );
    return { plan, backup, promotion };
  });

  test.effect("costs in all what its invoice says, to the last cent", () =>
    Effect.gen(function* () {
      const { backup, plan, promotion } = yield* mixed;
      for (const taxInclusive of [false, true]) {
        yield* World.setRules({ taxes: true, taxInclusive });
        const { id } = yield* regular(taxInclusive ? "grace" : "ada", { address: World.registrant.address });
        const { invoice, order } = yield* World.order(id, {
          products: [
            { ...World.cartProduct(plan), addons: [{ productId: backup, quantity: 1 }] },
            World.cartProduct(plan),
          ],
          domains: [World.cartDomain(taxInclusive ? "grace.com" : "ada.com")],
          promotion,
        });
        const { domains, promotion: used, services } = yield* viewOf(order.id);
        World.isWith(used ?? undefined, { code: "SPRING" });
        const billed = Array.filter(Array.map([...services, ...domains], Struct.get("billed")), Predicate.isNotNull);
        assert.lengthOf(billed, 4);
        const sumOf = (what: "tax" | "total") => Amount.sumAll(Array.map(billed, (one) => one[what].amount));
        assert.strictEqual(sumOf("total"), invoice.total);
        assert.strictEqual(sumOf("tax"), Amount.sum(invoice.tax1, invoice.tax2));
        assert.isAbove(sumOf("tax"), 0);
        World.isWith(billed[0], { price: World.dollars(1501), discount: World.dollars(150) });
        World.isWith(billed[0]?.period ?? undefined, { start: "2025-01-15", end: "2025-02-15" });
      }
    }),
  );
});

layer(World.layer, { buildPerTest: true })("What there is to know of an order", (test) => {
  const here = "198.51.100.7";

  test.effect("is little if a customer of old orders once more", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id, ownerId } = yield* regular("ada");
      const place = World.order(id, hosted(plan, "ada.example"));
      const { invoice } = yield* place;
      const again = yield* place.pipe(asUser(ownerId, here));
      assert.deepStrictEqual(yield* checksOf(again.order.id), {
        country: { customer: null, card: null },
        email: { address: Email.make("ada@ada.example"), isConfirmed: true, freeAt: null },
        account: { openedAt: longAgo, isNew: false },
        earlier: { count: 1, refunded: 0 },
        failedPayments: 0,
        sameAddress: { customers: [], orders: [] },
        frauds: [],
        owed: [
          {
            invoice: { id: invoice.id, number: invoice.number, status: "unpaid" },
            balance: World.dollars(1000),
            dueOn: World.begin,
          },
        ],
      });
    }),
  );

  test.effect("is that the account is new, and its address one that anybody opens", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id } = yield* World.addCustomer("Ada", { email: Email.make("ada1843@yahoo.co.uk") });
      const { order } = yield* World.order(id, hosted(plan, "ada.example"));
      const { account, earlier, email, sameAddress } = yield* checksOf(order.id);
      assert.isTrue(account.isNew);
      World.isWith(earlier, { count: 0 });
      World.isWith(email ?? undefined, { freeAt: "yahoo.co.uk" });
      assert.isNull(sameAddress, "nobody knows from where it came");
    }),
  );

  test.effect("is what else came from there within a day", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const ada = yield* regular("ada");
      const bob = yield* regular("bob");
      const old = yield* regular("old");
      const grete = yield* addAdmin("Grete");
      const place = ({ id, ownerId }: typeof ada, ip: string) =>
        World.order(id, hosted(plan, "ada.example")).pipe(asUser(ownerId, ip));
      const one = yield* place(ada, "2001:db8:1:2::3");
      const other = yield* place(bob, "2001:db8:1:2:ffff::1");
      yield* place(ada, "2001:db8:1:2::3");
      const past = yield* place(old, "2001:db8:1:2::3");
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.orders).set({ createdAt: longAgo }).where(eq(tables.orders.id, past.order.id)),
        ),
      );
      // Someone who has opened an account from there and ordered nothing, and one that staff have opened.
      const registration = {
        company: "",
        address: placed(World.registrant.address),
        phone: null,
        taxId: "",
        language: "en" as const,
        currency: World.usd,
        timeZone: null,
        marketing: "none" as const,
        fields: {},
      };
      const eve = yield* operation(
        Accounts.create({ ...registration, name: "Eve", email: Email.make("eve@eve.example") }),
      ).pipe(as({ _tag: "Guest", ip: "2001:db8:1:2::9" }));
      yield* operation(Accounts.create({ ...registration, name: "Carl", email: Email.make("carl@carl.example") })).pipe(
        as(inPerson(grete, "2001:db8:1:2::9")),
      );
      const { sameAddress } = yield* checksOf(one.order.id);
      assert(sameAddress !== null);
      assert.deepStrictEqual(Array.map(sameAddress.orders, Struct.get("id")), [other.order.id]);
      // The list finds them by an address, or by where several addresses are.
      assert.deepStrictEqual(yield* found({ search: "2001:db8:1:2:ffff::1" }), [other.order.id]);
      assert.lengthOf(yield* found({ search: "2001:db8:1:2::/64" }), 4);
      assert.deepStrictEqual(Array.map(sameAddress.customers, Struct.get("id")), [eve]);
      World.isWith(sameAddress.orders[0], { customer: { id: bob.id, name: "bob", group: null } });
    }),
  );

  test.effect("is that the customer had orders that were fraud", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id } = yield* regular("ada");
      const { order: bad } = yield* World.order(id, hosted(plan, "ada.example"));
      yield* operation(
        Orders.withOwnerOf(bad.id)(Withdrawals.withdraw(bad.id, { reason: "fraud", endsRunning: false })),
      );
      const { order } = yield* World.order(id, hosted(plan, "ada.example"));
      World.isWith(yield* checksOf(order.id), { frauds: [{ id: bad.id, number: bad.number }] });
      World.isWith(yield* checksOf(bad.id), { frauds: [] });
    }),
  );

  test.effect("is a payment that failed, and a card from another country", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id } = yield* regular("ada", { address: World.registrant.address });
      const { invoice, order } = yield* World.order(id, hosted(plan, "ada.example"));
      const about = { payableId: invoice.id };
      yield* World.tell({ _tag: "Pending", ...about, reference: "try" });
      yield* World.tell({ _tag: "Failed", ...about, reference: "try", reason: "Not honoured" });
      World.isWith(yield* checksOf(order.id), { failedPayments: 1, country: { customer: "GB", card: null } });
      yield* World.tell({
        _tag: "Paid",
        ...about,
        reference: "paid",
        amount: World.dollars(1000),
        fee: null,
        kept: null,
        cardCountry: CountryCode.make("BR"),
      });
      World.isWith(yield* checksOf(order.id), { country: { customer: "GB", card: "BR" } });
      yield* change(id, { address: placed(addressIn("BR")) });
      World.isWith(yield* checksOf(order.id), { country: { customer: "BR", card: "BR" } });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("What accepting an order does", (test) => {
  test.effect("is done once, however many accept it at the same moment", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "accept" });
      const { id } = yield* regular("ada");
      const { order } = yield* World.order(id, hosted(plan, "ada.example"));
      const staff = yield* Effect.forEach(["Grete", "Otto", "Ida"], (name) => addAdmin(name));
      const outcomes = yield* Effect.forEach(
        staff,
        (admin) =>
          operation(Orders.withOwnerOf(order.id)(Acceptance.accept(order.id))).pipe(
            asAdmin(admin),
            Effect.match({
              onSuccess: () => "done",
              onFailure: (error) => ("rule" in error ? error.rule : error._tag),
            }),
          ),
        { concurrency: "unbounded" },
      );
      assert.deepStrictEqual(Array.sort(outcomes, String.Order), ["done", "order_not_pending", "order_not_pending"]);
      assert.deepStrictEqual(yield* World.waiting, ["create"]);
    }),
  );

  test.effect("is said before, with the server that a service goes to", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "accept" });
      const { id } = yield* regular("ada");
      const { order } = yield* World.order(id, hosted(plan, "ada.example"));
      const { email, waiting } = yield* viewOf(order.id);
      assert.strictEqual<string | null>(email, "ada@ada.example");
      World.isWith(waiting.services[0], {
        waitsFor: "acceptance",
        server: null,
        next: { ...waiting.services[0]?.next, name: "One" },
      });
      yield* operation(Writer.use((writer) => writer.update(tables.servers).set({ maxAccounts: 0 })));
      const { waiting: full } = yield* viewOf(order.id);
      World.isWith(full.services[0], { next: null });
    }),
  );

  test.effect("stands with the order if it failed, until it is tried again", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "accept" });
      const { id } = yield* regular("ada");
      const { order } = yield* World.order(id, hosted(plan, "ada.example"));
      const { order: other } = yield* World.order(id, hosted(plan, "ada.example"));
      const [service] = (yield* viewOf(order.id)).services;
      assert(service !== undefined);
      const failure = yield* known(
        operation(
          Failures.record({ _tag: "Provision", serviceId: service.id, work: "create" }, "ada.example", {
            _tag: "Elsewhere",
            detail: "The disk is full.",
          }),
        ),
      );
      const failures = (yield* viewOf(order.id)).failures;
      assert.deepStrictEqual(Array.map(failures, Struct.get("id")), [failure]);
      assert.deepStrictEqual((yield* viewOf(other.id)).failures, []);
      yield* operation(Failures.retry(failure));
      assert.deepStrictEqual((yield* viewOf(order.id)).failures, []);
    }),
  );

  test.effect("is known to make sense, as its names are looked at", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id } = yield* regular("ada");
      const { order } = yield* World.order(id, {
        ...hosted(plan, "moved.example"),
        domains: [World.cartDomain("free.com"), World.cartDomain("gone.com")],
      });
      const { domains, websites } = yield* World.Outside;
      yield* Ref.set(websites, { "moved.example": { addresses: ["198.51.100.7"], shows: null } });
      yield* Ref.update(domains, HashMap.set(HostName.make("gone.com"), World.registered()));
      const names = yield* Judging.namesIn(order.id);
      assert.deepStrictEqual(names, [
        { name: HostName.make("free.com"), registry: "available", leading: "here" },
        { name: HostName.make("gone.com"), registry: "taken", leading: "here" },
        { name: HostName.make("moved.example"), registry: null, leading: "elsewhere" },
      ]);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("What has become of an order", (test) => {
  test.effect("is told with its days: when it is due, when it was accepted, and when it is renewed", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id } = yield* regular("ada");
      const { invoice, order } = yield* World.order(id, hosted(plan, "ada.example"));
      const waiting = { state: "pending", acceptedAt: null, dueOn: World.begin, renewsOn: null };
      World.isWith(yield* stepsOf(order.id), waiting);

      yield* TestClock.adjust("1 hour");
      const accept = World.onAccount(id, Acceptance.accept(order.id));
      yield* accept;
      const acceptedAt = yield* DateTime.now;
      World.isWith(yield* stepsOf(order.id), { state: "unpaid", acceptedAt, dueOn: World.begin, renewsOn: null });
      yield* World.pay(invoice, "first");
      yield* World.work;
      const renewsOn = CalendarDate.make("2025-02-15");
      World.isWith(yield* stepsOf(order.id), { state: "active", acceptedAt, dueOn: null, renewsOn });

      yield* World.onAccount(id, Withdrawals.withdraw(order.id, { endsRunning: false }));
      World.isWith(yield* stepsOf(order.id), { state: "cancelled", acceptedAt });
      yield* World.onAccount(id, Withdrawals.reopen(order.id));
      World.isWith(yield* stepsOf(order.id), { state: "pending", acceptedAt: null });
    }),
  );

  test.effect("is told of each thing: where it is, and what it costs from now on", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "accept" });
      const backup = yield* World.addAddon(plan, 300, 0);
      const once = yield* World.addProduct({ prices: { onetime: 5000 }, values: { module: null, moduleSettings: {} } });
      const { id } = yield* regular("ada");
      const cart = World.cartProduct(plan);
      const { invoice, order } = yield* World.order(id, {
        products: [
          { ...cart, domain: HostName.make("ada.example"), addons: [{ productId: backup, quantity: 1 }] },
          { ...World.cartProduct(once), cycle: "onetime" },
        ],
        domains: [World.cartDomain("ada.com")],
      });
      yield* World.pay(invoice, "first");
      yield* World.work;
      const { domains, services } = yield* viewOf(order.id);
      const told = Array.map(services, ({ recurring, server }) => ({ at: server?.name, each: recurring }));
      assert.deepStrictEqual(told, [
        { at: "One", each: World.dollars(1000) },
        { at: "One", each: World.dollars(300) },
        { at: undefined, each: null },
      ]);
      assert.isAbove(domains[0]?.recurring?.amount ?? 0, 0);
      assert.isNotNull(domains[0]?.registrar);
    }),
  );

  test.effect("is in its log, with its payment and with what could not be set up", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "accept" });
      const { id } = yield* regular("ada");
      const admin = yield* addAdmin("Grete");
      const { invoice, order } = yield* World.order(id, hosted(plan, "ada.example"));
      const [service] = (yield* viewOf(order.id)).services;
      assert(service !== undefined);
      yield* World.pay(invoice, "first");
      const fails = (work: "create" | "suspendOverdue") =>
        operation(
          Failures.record({ _tag: "Provision", serviceId: service.id, work }, "ada.example", {
            _tag: "Elsewhere",
            detail: "No answer.",
          }),
        );
      const failure = yield* known(fails("create"));
      // What happens to the service later has nothing to do with how it was ordered.
      yield* fails("suspendOverdue");
      World.isWith(yield* stepsOf(order.id), { state: "failed" });

      const { entries } = yield* inquiry(Timeline.of("Order", order.id, { only: "deeds" })).pipe(asAdmin(admin));
      const failed = Array.filter(entries, ({ _tag }) => _tag === "Failure");
      assert.deepStrictEqual(Array.map(failed, Struct.get("id")), [failure]);
      const deeds = Array.flatMap(entries, (entry) => (entry._tag === "Activity" ? [entry.activity._tag] : []));
      assert.includeMembers(deeds, ["OrderPlaced", "OrderAccepted", "PaymentReceived"]);
    }),
  );
});
