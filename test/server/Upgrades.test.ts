import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Ref, Schema, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { Choices } from "#domain/Choice";
import type { CustomerId, ProductId, ServiceId } from "#domain/Ids";
import type { OptionInput } from "#domain/Options";
import { PromotionCode } from "#domain/Promotions";
import * as Rate from "#domain/Rate";
import { Slug } from "#domain/Text";
import { type ServiceChange, StaffPlans } from "#domain/Upgrades";
import type { ChangeStart } from "#domain/Vocabulary";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Endings from "#server/Endings";
import { first, inquiry, known, operation } from "#server/Operation";
import * as Options from "#server/Options";
import * as Orders from "#server/Orders";
import * as ProductGroups from "#server/ProductGroups";
import * as Renewals from "#server/Renewals";
import * as Services from "#server/Services";
import * as Upgrades from "#server/Upgrades";

import * as World from "../support/world.ts";

/** A small and a big plan that can be exchanged. */
const plans = Effect.gen(function* () {
  const small = yield* World.addProduct({ prices: { monthly: 1000 } });
  const big = yield* World.addProduct({ prices: { monthly: 4000 }, package: "business" });
  yield* World.makeExchangeable(small, big);
  return { small, big };
});

const changeOf = Effect.fnUntraced(function* (id: ServiceId, values: Partial<ServiceChange>) {
  const { productId, cycle, quantity, choices } = yield* World.serviceNow(id);
  assert(productId !== null);
  return { productId, cycle, quantity, choices, ...values };
});

/** Orders an add-on for a running service, as the basket of its customer does. */
const orderAddon = (customerId: CustomerId, parentId: ServiceId, productId: ProductId, quantity = 1) =>
  World.order(customerId, {
    products: [{ ...World.cartProduct(productId), parentId, quantity, domain: null }],
  }).pipe(Effect.map(({ invoice }) => invoice));

const upgrade = (customerId: CustomerId, id: ServiceId, values: Partial<ServiceChange>) =>
  Effect.flatMap(changeOf(id, values), (change) => World.onAccount(customerId, Upgrades.order(id, change)));

const quote = (customerId: CustomerId, id: ServiceId, values: Partial<ServiceChange>) =>
  Effect.flatMap(changeOf(id, values), (change) => World.onAccount(customerId, Upgrades.quote(id, change)));

/** A disk that can only grow, which costs 10 cents for each gigabyte. */
const disk = (values: { readonly minimum: number; readonly maximum: number; readonly step: number }) =>
  ({
    id: null,
    name: { en: "Storage" },
    moduleKey: "",
    hidden: false,
    kind: "quantity",
    unit: { en: "GB" },
    onlyMore: true,
    prices: [{ currency: World.usd, cycle: "monthly", price: Amount.Amount.make(10), setupFee: Amount.zero }],
    ...values,
  }) satisfies OptionInput;

/** The same by staff, who decide when it holds. */
const decide = (customerId: CustomerId, id: ServiceId, starts: ChangeStart, values: Partial<ServiceChange>) =>
  Effect.flatMap(changeOf(id, values), (change) =>
    World.onAccount(customerId, Upgrades.decide(id, { ...change, starts })),
  );

const refusal = <A, E extends object, R>(effect: Effect.Effect<A, E, R>, rule: string) =>
  Effect.map(Effect.flip(effect), (error) => World.isWith(error, { _tag: "Refused", rule }));

const atHalf = operation(
  Writer.use((writer) =>
    writer.insert(tables.promotions).values({
      code: PromotionCode.make("HALF"),
      discount: { _tag: "Percent", rate: Rate.Rate.make(50_000) },
      cycles: [],
    }),
  ),
);

layer(World.layer, { buildPerTest: true })("Upgrades", (test) => {
  test.effect("cost what is left of the period, and are made when they are paid", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      const { small, big } = yield* plans;
      const service = yield* World.running(id, small);

      yield* World.setDay("2025-01-30");
      const order = yield* upgrade(id, service.id, { productId: big });
      assert(order !== undefined);
      // 16 of 31 days are left.
      World.isWith(order, { total: Math.round((4000 * 16) / 31) - Math.round((1000 * 16) / 31) });
      World.isWith(yield* World.serviceNow(service.id), { productId: small });

      const again = yield* upgrade(id, service.id, { productId: big });
      assert(again !== undefined);
      World.isWith(yield* World.invoiceNow(order.id), { status: "cancelled" });
      yield* World.pay(again, "upgrade");
      yield* World.work;
      World.isWith(yield* World.serviceNow(service.id), {
        productId: big,
        recurringAmount: 4000,
        nextDue: "2025-02-15",
      });
      assert.deepStrictEqual(yield* Ref.get(calls), ["create example.com", "change example.com"]);
      assert.strictEqual(yield* World.mailsOf("ServiceChanged"), 1);
      yield* refusal(upgrade(id, service.id, { productId: big }), "upgrade_changes_nothing");
    }),
  );

  // Otherwise it could be paid later at the price of a few days and last for a whole period.
  test.effect("are offered for what their invoice then comes to, with its taxes", () =>
    Effect.gen(function* () {
      yield* World.setRules({ taxes: true });
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.taxRules).values({ name: { en: "VAT" }, level: 1, rate: Rate.Rate.make(20_000) }),
        ),
      );
      const { id } = yield* World.addCustomer();
      const { small, big } = yield* plans;
      const service = yield* World.running(id, small);
      const { due } = yield* quote(id, service.id, { productId: big });
      const order = yield* upgrade(id, service.id, { productId: big });
      assert(order !== undefined);
      assert.deepStrictEqual(due, World.dollars(order.total));
      assert.strictEqual(order.total, 3600);
      const [listed] = (yield* World.onAccount(id, Orders.list({}))).entries;
      assert.deepStrictEqual(listed?.total, due);
    }),
  );

  test.effect("are offered plan by plan, the one that the service has first, each with its own options", () =>
    Effect.gen(function* () {
      yield* World.setRules({ taxes: true });
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.taxRules).values({ name: { en: "VAT" }, level: 1, rate: Rate.Rate.make(20_000) }),
        ),
      );
      const { id } = yield* World.addCustomer();
      const { small, big } = yield* plans;
      // Nobody can buy this one in a cycle that has no price.
      const yearly = yield* World.addProduct({ prices: { annually: 9000 } });
      yield* World.makeExchangeable(small, yearly);
      const service = yield* World.running(id, small);
      const offered = yield* World.onAccount(id, Upgrades.plans(service.id));
      assert.deepStrictEqual(
        Array.map(offered, ({ cycle, product, recurring }) => [product.id, cycle, recurring]),
        [
          [small, "monthly", World.dollars(1000)],
          [big, "monthly", World.dollars(4000)],
          [yearly, "annually", World.dollars(9000)],
        ],
      );
      World.isWith(yield* quote(id, service.id, { productId: big }), {
        subtotal: World.dollars(3000),
        due: World.dollars(3600),
        taxInclusive: false,
      });
    }),
  );

  test.effect("that nobody has paid for lapse when the renewal is billed", () =>
    Effect.gen(function* () {
      yield* World.setRules({ invoiceDaysBefore: { months: 5, years: 5, domains: 5 } });
      const { id } = yield* World.addCustomer();
      const { small, big } = yield* plans;
      const service = yield* World.running(id, small);
      yield* World.setDay("2025-02-09");
      const order = yield* upgrade(id, service.id, { productId: big });
      assert(order !== undefined);
      yield* World.setDay("2025-02-10");
      yield* World.onAccount(id, Renewals.invoice);
      World.isWith(yield* World.invoiceNow(order.id), { status: "cancelled" });

      yield* World.pay(order, "late", order.total);
      World.isWith(yield* World.serviceNow(service.id), { productId: small });
      assert.strictEqual(yield* World.creditOf(id), order.total, "a payment that was on its way becomes credit");
      yield* refusal(upgrade(id, service.id, { productId: big }), "invoice_renewal_exists");

      const [renewal] = yield* World.unpaid(id);
      assert(renewal !== undefined);
      yield* World.pay(renewal, "renewal");
      // 5 of 31 days, and the whole period that follows.
      const { due } = yield* quote(id, service.id, { productId: big });
      assert.deepStrictEqual(due, World.dollars(Math.round((3000 * 5) / 31) + 3000));
    }),
  );

  test.effect("to a smaller plan return the difference once, and not more than was paid", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { small, big } = yield* plans;
      yield* atHalf;
      const full = yield* World.running(id, big);
      const half = yield* World.running(id, big, { promotion: PromotionCode.make("HALF") });
      World.isWith(yield* quote(id, full.id, { productId: small }), { due: World.dollars(0) });

      yield* World.setRules({ creditDowngrades: true });
      yield* Effect.all(Array.replicate(Effect.exit(upgrade(id, full.id, { productId: small })), 8), {
        concurrency: "unbounded",
      });
      assert.strictEqual(yield* World.creditOf(id), 3000);
      yield* upgrade(id, half.id, { productId: small });
      assert.strictEqual(yield* World.creditOf(id), 4000);
    }),
  );

  test.effect("to another cycle begin a new period", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000, annually: 10_000 } });
      const service = yield* World.running(id, plan);
      yield* World.setDay("2025-01-30");
      const { plans: offers } = yield* World.onAccount(id, Upgrades.staffPlans(service.id));
      assert.deepStrictEqual(
        Array.map(offers, ({ cycle, due }) => [cycle, due]),
        [
          ["monthly", null],
          ["annually", World.dollars(10_000 - 516)],
        ],
      );
      const { shares } = yield* quote(id, service.id, { cycle: "annually" });
      assert.deepStrictEqual(shares, {
        charge: [{ price: World.dollars(10_000), days: 365, of: 365, amount: World.dollars(10_000) }],
        credit: [{ price: World.dollars(1000), days: 16, of: 31, amount: World.dollars(516) }],
      });
      const order = yield* upgrade(id, service.id, { cycle: "annually" });
      assert(order !== undefined);
      yield* World.pay(order, "year");
      World.isWith(yield* World.serviceNow(service.id), {
        cycle: "annually",
        nextDue: "2026-01-30",
        nextInvoice: "2026-01-30",
        anchorDay: 30,
        recurringAmount: 10_000,
      });
      yield* refusal(upgrade(id, service.id, { cycle: "monthly" }), "upgrade_paid_ahead");
      yield* World.setDay("2026-01-20");
      yield* World.onAccount(id, Renewals.invoice);
      const [renewal] = yield* World.unpaid(id);
      World.isWith(renewal?.items[0], { amount: 10_000, periodStart: "2026-01-30" });
    }),
  );

  test.effect("to some products are made by staff alone", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { small, big } = yield* plans;
      const special = yield* World.addProduct({ prices: { monthly: 2000 } });
      yield* World.makeExchangeable(small, special, "staff");
      const service = yield* World.running(id, small);
      const named = Array.map(({ product }: { readonly product: { readonly id: ProductId } }) => product.id);
      const offered = yield* World.onAccount(id, Upgrades.plans(service.id));
      assert.sameMembers([...named(offered)], [small, big]);
      yield* refusal(quote(id, service.id, { productId: special }), "upgrade_not_offered");
      yield* refusal(upgrade(id, service.id, { productId: special }), "upgrade_not_offered");

      const { plans: own } = yield* World.onAccount(id, Upgrades.staffPlans(service.id));
      assert.sameMembers([...named(own)], [small, big, special]);
      const change = { ...(yield* changeOf(service.id, { productId: special })), starts: "now" } as const;
      World.isWith(yield* World.onAccount(id, Upgrades.staffQuote(service.id, change)), {
        recurring: World.dollars(2000),
      });
      yield* World.onAccount(id, Upgrades.decide(service.id, change));
      World.isWith(yield* World.serviceNow(service.id), { productId: special, recurringAmount: 2000 });
    }),
  );

  test.effect("come with the renewal, which bills the new plan, and are made on its day", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { small, big } = yield* plans;
      const service = yield* World.running(id, small);
      assert.isUndefined(yield* decide(id, service.id, "renewal", { productId: big }));
      const view = Effect.map(inquiry(Services.staffView(service.id)), ({ renewsAs }) => renewsAs ?? undefined);
      const planned = {
        product: { id: big, name: { en: "Plan 2" } },
        cycle: "monthly",
        recurring: World.dollars(4000),
        from: "2025-02-15",
        isBilled: false,
      };
      World.isWith(yield* view, planned);
      World.isWith(yield* World.serviceNow(service.id), { productId: small, recurringAmount: 1000 });

      yield* World.liveThrough("2025-02-10");
      const [renewal] = yield* World.unpaid(id);
      assert(renewal !== undefined);
      World.isWith(renewal, { total: 4000, dueOn: "2025-02-15" });
      World.isWith(yield* view, { ...planned, isBilled: true });
      World.isWith(yield* World.serviceNow(service.id), { productId: small });
      yield* refusal(World.onAccount(id, Upgrades.giveUp(service.id)), "change_billed");
      yield* World.pay(renewal, "renewal");
      World.isWith(yield* World.serviceNow(service.id), { productId: small, nextDue: "2025-03-15" });

      yield* World.liveThrough("2025-02-15");
      World.isWith(yield* World.serviceNow(service.id), {
        productId: big,
        recurringAmount: 4000,
        nextDue: "2025-03-15",
        nextInvoice: "2025-03-15",
      });
      assert.isUndefined(yield* view);
      assert.strictEqual(yield* World.mailsOf("ServiceChanged"), 1);
      yield* World.liveThrough("2025-03-10");
      World.isWith((yield* World.unpaid(id))[0], { total: 4000, dueOn: "2025-03-15" });
    }),
  );

  test.effect("come with a renewal that is billed as early and as long as the new plan is", () =>
    Effect.gen(function* () {
      yield* World.setRules({ invoiceDaysBefore: { months: 5, years: 30, domains: 5 } });
      const { id } = yield* World.addCustomer();
      const monthly = yield* World.running(
        id,
        yield* World.addProduct({ prices: { monthly: 1000, annually: 10_000 } }),
      );
      yield* decide(id, monthly.id, "renewal", { cycle: "annually" });
      yield* World.liveThrough("2025-01-16");
      World.isWith((yield* World.unpaid(id))[0], { total: 10_000, dueOn: "2025-02-15" });

      // The old plan would be paid in full with that renewal. The new one goes on.
      const lena = yield* World.addCustomer("Lena");
      const { small, big } = yield* plans;
      yield* operation(
        Writer.use((writer) => writer.update(tables.products).set({ periods: 2 }).where(eq(tables.products.id, small))),
      );
      const service = yield* World.running(lena.id, small);
      World.isWith(service, { nextDue: "2025-02-16", completesOn: "2025-03-16" });
      yield* decide(lena.id, service.id, "renewal", { productId: big });
      yield* World.liveThrough("2025-02-11");
      const [renewal] = yield* World.unpaid(lena.id);
      assert(renewal !== undefined);
      World.isWith(renewal, { total: 4000 });
      yield* World.pay(renewal, "renewal");
      World.isWith(yield* World.serviceNow(service.id), { productId: small, status: "active", nextDue: "2025-03-16" });
      yield* World.liveThrough("2025-02-16");
      World.isWith(yield* World.serviceNow(service.id), { productId: big, status: "active", completesOn: null });
      yield* World.liveThrough("2025-03-11");
      World.isWith((yield* World.unpaid(lena.id))[0], { total: 4000, dueOn: "2025-03-16" });
    }),
  );

  test.effect("with the renewal follow its day, are taken back, and make way for another one", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { small, big } = yield* plans;
      const service = yield* World.running(id, small);
      const starts = Effect.map(
        World.onAccount(id, Upgrades.asRenewed([yield* World.serviceNow(service.id)])),
        Array.map(({ changesOn, productId }) => [changesOn, productId]),
      );
      yield* decide(id, service.id, "renewal", { productId: big });
      assert.deepStrictEqual(yield* starts, [[CalendarDate.make("2025-02-15"), big]]);
      const day = CalendarDate.make("2025-03-01");
      yield* World.onAccount(id, Renewals.moveDueDays(service.id, { day, others: [], isBilled: false }));
      assert.deepStrictEqual(yield* starts, [[day, big]]);

      yield* World.onAccount(id, Upgrades.giveUp(service.id));
      assert.deepStrictEqual(yield* starts, [[null, small]]);
      World.isWith(yield* Effect.flip(World.onAccount(id, Upgrades.giveUp(service.id))), { _tag: "NotFound" });

      yield* decide(id, service.id, "renewal", { productId: big });
      const order = yield* upgrade(id, service.id, { productId: big });
      assert(order !== undefined);
      assert.deepStrictEqual(yield* starts, [[null, small]], "only one of them waits");
      yield* World.onAccount(id, Upgrades.giveUp(service.id));
      World.isWith(yield* World.invoiceNow(order.id), { status: "cancelled" });
    }),
  );

  test.effect("hold at once without charge if staff want it, also in another cycle", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { small, big } = yield* plans;
      const service = yield* World.running(id, small);
      yield* World.setDay("2025-01-30");
      assert.isUndefined(yield* decide(id, service.id, "now", { productId: big }));
      World.isWith(yield* World.serviceNow(service.id), {
        productId: big,
        recurringAmount: 4000,
        nextDue: "2025-02-15",
        nextInvoice: "2025-02-15",
      });
      assert.lengthOf(yield* World.unpaid(id), 0);
    }),
  );

  test.effect("are compared for staff by what the store says of the plans", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { small, big } = yield* plans;
      const service = yield* World.running(id, small);
      const group = {
        name: { en: "Websites" },
        slug: Slug.make("websites"),
        headline: {},
        hidden: false,
        traits: [],
      };
      const groupId = yield* operation(ProductGroups.add(group));
      yield* operation(Writer.use((writer) => writer.update(tables.products).set({ groupId })));
      yield* operation(
        ProductGroups.edit(groupId, {
          ...group,
          traits: [
            World.trait("Storage", { [small]: { en: "10 GB" }, [big]: { en: "100 GB" } }),
            // What a plan has without more to say of it has no text.
            World.trait("Certificate", { [big]: {} }),
          ],
        }),
      );
      const { traits } = yield* inquiry(ProductGroups.view(groupId));
      const [storage, certificate] = Array.map(traits, Struct.get("id"));
      assert(storage !== undefined && certificate !== undefined);
      const found = yield* World.onAccount(id, Upgrades.staffPlans(service.id));
      assert.isTrue(Schema.is(StaffPlans)(found), "what the API may answer");
      assert.deepStrictEqual(
        Array.map(found.traits, ({ name }) => name.en),
        ["Storage", "Certificate"],
      );
      assert.deepStrictEqual(
        Array.map(found.plans, ({ traits: had }) => had),
        [{ [storage]: { en: "10 GB" } }, { [storage]: { en: "100 GB" }, [certificate]: {} }],
      );
    }),
  );

  test.effect("planned for the renewal end with the service", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { small, big } = yield* plans;
      const service = yield* World.running(id, small);
      yield* decide(id, service.id, "renewal", { productId: big });
      yield* World.onAccount(id, Services.update(service.id, { status: "terminated" }));
      yield* World.liveThrough("2025-02-20");
      World.isWith(yield* World.serviceNow(service.id), { productId: small });
      assert.lengthOf(yield* World.unpaid(id), 0);
    }),
  );

  test.effect("to a cycle or plan without a price are refused", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { small, big } = yield* plans;
      const service = yield* World.running(id, small);
      for (const productId of [small, big]) {
        yield* refusal(upgrade(id, service.id, { productId, cycle: "free" }), "cycle_not_offered");
      }
    }),
  );

  test.effect("take a quantity in its steps, and only upwards where it cannot shrink", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000, quarterly: 3000 } });
      const group = (option: OptionInput) => ({
        name: { en: "Extras" },
        description: {},
        products: [plan],
        options: [option],
      });
      const groupId = yield* operation(Options.add(group(disk({ minimum: 20, maximum: 100, step: 20 }))));
      const {
        options: [option],
      } = yield* inquiry(Options.view(groupId));
      assert(option !== undefined && option.id !== null);
      const { read } = yield* Database;
      const { id: value } = yield* known(read.query.optionValues.findFirst({ where: { optionId: option.id } }));
      const choose = (quantity: number): Choices => [{ value, quantity }];

      const { id } = yield* World.addCustomer();
      const order = (quantity: number) =>
        World.order(id, { products: [{ ...World.cartProduct(plan), choices: choose(quantity) }] });
      for (const quantity of [10, 30, 120]) yield* refusal(order(quantity), "option_quantity_out_of_range");
      const service = yield* World.running(id, plan, {
        products: [{ ...World.cartProduct(plan), choices: choose(40) }],
      });
      World.isWith(service, { recurringAmount: 1400 });
      const items = yield* read.query.invoiceItems.findMany({ where: { serviceId: service.id } });
      assert.include(Array.join(Array.map(items, Struct.get("description")), "\n"), "Storage: 40 GB");

      // The plan that it has comes first, in its cycle.
      const offered = Effect.map(World.onAccount(id, Upgrades.plans(service.id)), (all) =>
        Array.map(
          Array.flatMap(Array.take(all, 1), ({ options }) => options),
          Struct.pick(["minimum", "maximum", "step", "unit"]),
        ),
      );
      assert.deepStrictEqual(yield* offered, [{ minimum: 40, maximum: 100, step: 20, unit: { en: "GB" } }]);
      for (const quantity of [20, 50, 120]) {
        yield* refusal(quote(id, service.id, { choices: choose(quantity) }), "option_quantity_out_of_range");
      }
      World.isWith(yield* quote(id, service.id, { choices: choose(80) }), { recurring: World.dollars(1800) });

      // What a service has stays possible when the limits are others.
      yield* operation(
        Options.edit(groupId, group({ ...option, ...disk({ minimum: 5, maximum: 30, step: 25 }), id: option.id })),
      );
      assert.deepStrictEqual(yield* offered, [{ minimum: 40, maximum: 40, step: 25, unit: { en: "GB" } }]);
      World.isWith(yield* quote(id, service.id, { cycle: "quarterly", choices: choose(40) }), {
        recurring: World.dollars(3000),
      });

      // So nobody can delete it, neither by itself nor with its group.
      yield* refusal(operation(Options.edit(groupId, { ...group(option), options: [] })), "in_use");
      yield* refusal(operation(Options.remove(groupId)), "in_use");
    }),
  );

  test.effect("change options, and add-ons are renewed and cancelled with their service", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id: groupId } = yield* World.addGroup("Friends", { discount: Rate.Rate.make(10_000) });
      const addresses = yield* operation(
        Effect.gen(function* () {
          const writer = yield* Writer;
          const extras = yield* known(
            first(
              writer
                .insert(tables.optionGroups)
                .values({ name: { en: "Extras" } })
                .returning(),
            ),
          );
          yield* writer.insert(tables.optionGroupProducts).values({ groupId: extras.id, productId: plan });
          const option = yield* known(
            first(
              writer
                .insert(tables.options)
                .values({ groupId: extras.id, name: { en: "Addresses" }, kind: "quantity", minimum: 1, maximum: 5 })
                .returning(),
            ),
          );
          const value = yield* known(
            first(
              writer
                .insert(tables.optionValues)
                .values({ optionId: option.id, name: { en: "Address" } })
                .returning(),
            ),
          );
          yield* writer.insert(tables.prices).values({
            valueId: value.id,
            currency: World.usd,
            cycle: "monthly",
            price: Amount.Amount.make(200),
            setupFee: Amount.zero,
          });
          return value.id;
        }),
      );
      const backups = yield* World.addAddon(plan, 310, 50);
      const { id } = yield* World.addCustomer("Ada Lovelace", { groupId });
      const choose = (quantity: number): Choices => [{ value: addresses, quantity }];
      const service = yield* World.running(id, plan, {
        products: [{ ...World.cartProduct(plan), choices: choose(1) }],
      });
      World.isWith(service, { firstAmount: 1080, recurringAmount: 1200 });
      const offered = Effect.map(
        World.onAccount(id, Upgrades.plans(service.id)),
        Array.flatMap(({ options }) => Array.flatMap(options, ({ values }) => values)),
      );
      assert.deepStrictEqual(yield* offered, [{ id: addresses, name: { en: "Address" }, price: World.dollars(180) }]);
      yield* operation(Writer.use((writer) => writer.update(tables.options).set({ hidden: true })));
      assert.lengthOf(yield* offered, 1, "what a service has stays on offer");
      yield* refusal(quote(id, service.id, { choices: choose(9) }), "option_quantity_out_of_range");
      const order = yield* upgrade(id, service.id, { choices: choose(3) });
      assert(order !== undefined);
      World.isWith(order, { total: 360 });
      yield* World.pay(order, "options");
      World.isWith(yield* World.serviceNow(service.id), { recurringAmount: 1600, choices: choose(3) });

      yield* World.setRules({ invoiceDaysBefore: { months: 5, years: 5, domains: 5 } });
      yield* World.setDay("2025-02-05");
      const added = yield* orderAddon(id, service.id, backups);
      World.isWith(added, { total: 90 + 45 });
      yield* refusal(orderAddon(id, service.id, backups), "addon_not_offered");
      yield* World.pay(added, "backups");
      yield* World.work;
      yield* World.setDay("2025-02-10");
      const billed = Effect.gen(function* () {
        yield* World.onAccount(id, Renewals.invoice);
        return Array.map(yield* World.unpaid(id), ({ total }): number => total);
      });
      assert.deepStrictEqual(yield* billed, [1440 + 279]);
      yield* World.onAccount(id, Endings.request(service.id, { kind: "end_of_period", reason: "", stopDomain: false }));
      assert.deepStrictEqual(yield* billed, []);
      yield* World.onAccount(id, Endings.dismiss(service.id));
      assert.deepStrictEqual(yield* billed, [1440 + 279]);
    }),
  );
});
