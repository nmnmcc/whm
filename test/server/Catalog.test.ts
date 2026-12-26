import { assert, layer } from "@effect/vitest";
import { Array, Effect, Option, Order, Record, Redacted, Schema, Struct } from "effect";

import { Amount, Price, zero } from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { OptionGroupId, ProductGroupId } from "#domain/Ids";
import { ProductId } from "#domain/Ids";
import type { OptionGroupInput, OptionInput } from "#domain/Options";
import { OwnAmount } from "#domain/OwnAmount";
import type { PaidCycle } from "#domain/Prices";
import { type ProductGroupInput, ProductGroupView } from "#domain/ProductGroups";
import { type ProductInput, type ProductStart, ProductView } from "#domain/Products";
import { PromotionCode, type PromotionInput, type PromotionState } from "#domain/Promotions";
import { Rate } from "#domain/Rate";
import { CountryCode, CurrencyCode, Extension, HostName, Line, Slug } from "#domain/Text";
import * as Catalog from "#server/Catalog";
import * as Currencies from "#server/Currencies";
import * as CustomFields from "#server/CustomFields";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as ExtensionPrices from "#server/ExtensionPrices";
import * as Extensions from "#server/Extensions";
import { inquiry, known, Office, operation } from "#server/Operation";
import * as Options from "#server/Options";
import * as OrderList from "#server/OrderList";
import * as PanelPackages from "#server/PanelPackages";
import * as ProductGroups from "#server/ProductGroups";
import * as Products from "#server/Products";
import * as Promotions from "#server/Promotions";
import * as Servers from "#server/Servers";
import * as TaxRules from "#server/TaxRules";
import * as Templates from "#server/Templates";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const cents = (amount: number) => Amount.make(amount);
const priceOf = <Cycle extends PaidCycle>(cycle: Cycle, price: number) => ({
  currency: World.usd,
  cycle,
  price: cents(price),
  setupFee: zero,
});

/** Which rule refused an operation, or which error it failed with. */
const refusalOf = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.map(Effect.flip(operation(effect)), (error) => ("rule" in error ? error.rule : error._tag));

/** What the log says was saved, deleted or put into order. */
const trail = Database.use(({ read }) => read.query.activities.findMany({ orderBy: { id: "asc" } })).pipe(
  Effect.map(Array.map(({ activity }) => activity)),
  Effect.map(
    Array.filter(({ _tag }) => _tag === "RecordSaved" || _tag === "RecordDeleted" || _tag === "RecordsArranged"),
  ),
);

const plan = (values: Partial<ProductInput> = {}) =>
  Effect.gen(function* () {
    const { read } = yield* Database;
    const group = yield* known(read.query.productGroups.findFirst());
    return {
      place: { groupId: group.id, slug: Slug.make("large") },
      name: { en: "Large", de: "Groß" },
      description: { en: "Much *space*" },
      kind: "hosting",
      delivery: {
        _tag: "Account",
        plan: {
          name: "cpanel",
          settings: {
            package: "large",
            dedicatedIp: false,
            reseller: false,
            resellerAccounts: null,
            resellerDiskGigabytes: null,
            resellerTrafficGigabytes: null,
            oversell: false,
            keepDns: false,
          },
        },
        serverGroup: "",
      },
      suspendsParent: false,
      quantities: "one",
      payment: {
        _tag: "Recurring",
        prices: [priceOf("monthly", 1000), priceOf("annually", 10_000)],
        billingDay: 1,
        chargeNextDays: 5,
        periods: null,
        renewAhead: null,
      },
      setup: "payment",
      requireDomain: true,
      stock: 3,
      taxable: true,
      status: "listed",
      welcomeTemplateId: null,
      termDays: null,
      temporaryUnder: null,
      farewellTemplateId: null,
      upgrades: [],
      addons: [],
      parents: [],
      optionGroups: [],
      ...values,
    } satisfies ProductInput;
  });

const color: OptionInput = {
  id: null,
  name: { en: "Color" },
  moduleKey: "color",
  hidden: false,
  kind: "select",
  values: [
    { id: null, name: { en: "Red" }, moduleValue: "red", hidden: false, prices: [priceOf("monthly", 100)] },
    { id: null, name: { en: "Blue" }, moduleValue: "blue", hidden: false, prices: [] },
  ],
};
const backups: OptionInput = {
  id: null,
  name: { en: "Backups" },
  moduleKey: "backups",
  hidden: false,
  kind: "toggle",
  moduleValue: "yes",
  prices: [priceOf("monthly", 200)],
};
const mailboxes: OptionInput = {
  id: null,
  name: { en: "Mailboxes" },
  moduleKey: "mailboxes",
  hidden: false,
  kind: "quantity",
  minimum: 1,
  maximum: 10,
  step: 1,
  unit: {},
  onlyMore: false,
  prices: [priceOf("monthly", 50)],
};
const extras = (options: ReadonlyArray<OptionInput>, products: ReadonlyArray<ProductId> = []): OptionGroupInput => ({
  name: { en: "Extras" },
  description: {},
  products,
  options,
});

const isSelect = (option: OptionInput): option is Extract<OptionInput, { readonly kind: "select" }> =>
  option.kind === "select";

/** A group with one option of each kind, as it is stored. */
const addExtras = (products: ReadonlyArray<ProductId> = []) =>
  Effect.flatMap(operation(Options.add(extras([color, backups, mailboxes], products))), (id) =>
    inquiry(Options.view(id)),
  );

const summer: PromotionInput = {
  code: PromotionCode.make("SUMMER"),
  discount: { _tag: "Percent", rate: Rate.make(10_000) },
  recurring: false,
  renewals: null,
  cycles: [],
  products: [],
  domains: null,
  startsOn: null,
  endsOn: null,
  maxUses: null,
  oncePerCustomer: false,
  newCustomersOnly: false,
  presentCustomersOnly: false,
  groups: [],
  notes: "",
};

/** The codes of the promotions that are planned, running or over. */
const codesOf = (state: PromotionState) =>
  Effect.map(inquiry(Promotions.list({ state })), ({ entries }) =>
    Array.sort(Array.map(entries, Struct.get("code")), Order.String),
  );

layer(World.layer, { buildPerTest: true })("The catalogue", (test) => {
  test.effect("keeps what is in use, and logs only what happened", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const used = yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* World.running(id, used);
      const { place } = yield* inquiry(Products.view(used));
      assert(place !== null);

      assert.strictEqual(yield* refusalOf(Products.remove(used)), "in_use");
      assert.strictEqual(yield* refusalOf(ProductGroups.remove(place.groupId)), "in_use");
      const copy = yield* plan({ place: { ...place, slug: Slug.make("plan-1") } });
      assert.strictEqual(yield* refusalOf(Products.add(copy)), "products_slug_taken");
      assert.strictEqual(yield* refusalOf(Products.remove(ProductId.make(id))), "NotFound");

      const unused = yield* operation(Products.add(yield* plan()));
      yield* operation(Products.remove(unused));
      const names = Array.map(yield* trail, (activity) => [activity._tag, "name" in activity ? activity.name : ""]);
      assert.deepStrictEqual(names.slice(-2), [
        ["RecordSaved", "Large"],
        ["RecordDeleted", "Large"],
      ]);
    }),
  );

  test.effect("asks what the order of a server usually asks, by fields that staff can change", () =>
    Effect.gen(function* () {
      const id = yield* operation(Products.add(yield* plan({ kind: "server" })));
      const asked = yield* inquiry(CustomFields.askedFields({ _tag: "Product", productId: id }, "first"));
      assert.deepStrictEqual(
        Array.map(asked, ({ key, name }) => [key, name.de]),
        [
          ["ns1_prefix", "Präfix des ersten Nameservers"],
          ["ns2_prefix", "Präfix des zweiten Nameservers"],
        ],
      );
    }),
  );

  test.effect("shows a product as it was saved, with what belongs to it", () =>
    Effect.gen(function* () {
      const other = yield* World.addProduct({ prices: { monthly: 1000 } });
      const addon = yield* World.addAddon(other, 300, 0);
      const { id: group } = yield* addExtras();
      const upgrades = [{ id: other, by: "staff" }] as const;
      const addons = [{ id: addon, atOrder: false }];
      const input = yield* plan({ upgrades, addons, optionGroups: [group] });
      const id = yield* operation(Products.add(input));
      const shown = yield* inquiry(Products.view(id));
      yield* Schema.decodeEffect(Schema.toType(ProductView), { onExcessProperty: "error" })(shown);
      World.isWith(shown, { name: input.name, delivery: input.delivery, stock: 3, upgrades, addons });
      World.isWith(shown.payment, { _tag: "Recurring", billingDay: 1, chargeNextDays: 5 });

      const { stock: _, ...rest } = yield* plan();
      yield* operation(Products.edit(id, { ...rest, payment: { _tag: "Free" }, delivery: { _tag: "Staff" } }));
      const edited = yield* inquiry(Products.view(id));
      World.isWith(edited, {
        payment: { _tag: "Free" },
        delivery: { _tag: "Staff" },
        upgrades: [],
        addons: [],
        optionGroups: [],
      });
      assert.strictEqual(edited.stock, 3, "a stock that was left out stays");
      assert.strictEqual(yield* Database.use(({ read }) => read.$count(tables.prices)), 5, "prices of the others");
    }),
  );

  test.effect("copies a product out of sight, and puts products into order", () =>
    Effect.gen(function* () {
      const first = yield* operation(Products.add(yield* plan()));
      const second = yield* operation(Products.duplicate(first));
      const third = yield* operation(Products.duplicate(second));
      const copy = yield* inquiry(Products.view(second));
      World.isWith(copy, { status: "draft", name: { en: "Large", de: "Groß" } });
      assert.strictEqual(copy.place?.slug, "large-2");
      assert.deepStrictEqual(copy.payment, (yield* inquiry(Products.view(first))).payment);
      assert.strictEqual((yield* inquiry(Products.view(third))).place?.slug, "large-2-2");

      yield* operation(Products.arrange([third, first, second]));
      assert.deepStrictEqual(Array.map(yield* inquiry(Products.list), Struct.get("id")), [third, first, second]);
    }),
  );

  test.effect("refuses what refers to something that is not there", () =>
    Effect.gen(function* () {
      const nothing = ProductId.make("0192f0c1-2b3c-7d4e-8f5a-6b7c8d9e0f1a");
      assert.strictEqual(
        yield* refusalOf(Products.add(yield* plan({ upgrades: [{ id: nothing, by: "customer" }] }))),
        "reference_missing",
      );
      const price = { ...priceOf("onetime", 100), currency: CurrencyCode.make("XTS") };
      const payment = { _tag: "Onetime", prices: [price] } as const;
      assert.strictEqual(yield* refusalOf(Products.add(yield* plan({ payment }))), "reference_missing");
    }),
  );

  test.effect("changes options in place and keeps those that a service has", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id, options } = yield* addExtras([product]);
      const select = yield* Effect.fromOption(Array.findFirst(options, isSelect));
      const [, , quantity] = options;
      assert.isDefined(quantity);
      const [red] = select.values;
      assert.isNotNull(red.id);
      const item = { ...World.cartProduct(product), choices: [{ value: red.id, quantity: 1 }] };
      yield* World.order(customerId, { products: [item] });

      const renamed: OptionInput = { ...select, values: [{ ...red, name: { en: "Crimson" }, hidden: true }] };
      yield* operation(Options.edit(id, extras([quantity, renamed], [product])));
      const edited = yield* inquiry(Options.view(id));
      assert.deepStrictEqual(Array.map(edited.options, Struct.get("id")), [quantity.id, select.id]);
      assert.deepStrictEqual(edited.options[1], renamed);

      assert.strictEqual(yield* refusalOf(Options.edit(id, extras([quantity]))), "in_use");
      assert.strictEqual(yield* refusalOf(Options.remove(id)), "in_use");
    }),
  );

  test.effect("tells what options add to a price at least and at most, and who has which of their values", () =>
    Effect.gen(function* () {
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id, options, services } = yield* addExtras([product]);
      assert.deepStrictEqual(services, {});
      const select = yield* Effect.fromOption(Array.findFirst(options, isSelect));
      const [red] = select.values;
      assert.isNotNull(red.id);
      const { id: customerId } = yield* World.addCustomer();
      const item = { ...World.cartProduct(product), choices: [{ value: red.id, quantity: 1 }] };
      yield* World.running(customerId, product, { products: [item] });

      const listed = Effect.map(
        inquiry(Options.list),
        Array.findFirst((group) => group.id === id),
      );
      const adds = { cycle: "monthly", least: World.dollars(50), most: World.dollars(100 + 200 + 10 * 50) };
      World.isWith(Option.getOrThrow(yield* listed), {
        options: [color.name, backups.name, mailboxes.name],
        products: [product],
        services: 1,
        adds,
      });
      const given = Record.toEntries((yield* inquiry(Options.view(id))).services);
      assert.deepStrictEqual(
        Array.filter(given, ([value]) => value === red.id),
        [[red.id, 1]],
      );

      const [, , quantity] = options;
      assert(quantity?.kind === "quantity");
      // 1, 4 and 7: the steps never come to 9.
      const inSteps = { ...quantity, maximum: 9, step: 3 };
      yield* operation(Options.edit(id, extras([select, { ...backups, hidden: true }, inSteps], [product])));
      World.isWith(Option.getOrThrow(yield* listed), {
        options: [color.name, mailboxes.name],
        adds: { ...adds, most: World.dollars(100 + 7 * 50) },
      });
      yield* operation(Options.edit(id, extras([select, { ...quantity, maximum: null }], [product])));
      World.isWith(Option.getOrThrow(yield* listed), { adds: { ...adds, most: null } });
    }),
  );

  test.effect("never moves an option into another group or makes it one of another kind", () =>
    Effect.gen(function* () {
      const { options } = yield* addExtras();
      const other: OptionGroupId = (yield* addExtras()).id;
      const [select] = options;
      assert.isDefined(select);
      assert.strictEqual(yield* refusalOf(Options.edit(other, extras([select]))), "NotFound");
      const theirs = yield* inquiry(Options.view(other));
      const id = theirs.options[0]?.id ?? null;
      assert.strictEqual(yield* refusalOf(Options.edit(other, extras([{ ...backups, id }]))), "NotFound");
    }),
  );

  test.effect("counts the uses of a promotion and keeps one that was used", () =>
    Effect.gen(function* () {
      const customer = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const id = yield* operation(Promotions.add({ ...summer, products: [product] }));
      assert.strictEqual(yield* refusalOf(Promotions.add(summer)), "promotions_code_taken");
      yield* World.order(customer.id, { products: [World.cartProduct(product)], promotion: summer.code });

      const { entries } = yield* inquiry(Promotions.list({ search: "summ" }));
      World.isWith(entries[0], { id, code: "SUMMER", uses: 1 });
      assert.deepStrictEqual((yield* inquiry(Promotions.list({ search: "winter" }))).entries, []);
      World.isWith(yield* inquiry(Promotions.view(id)), { products: [product], maxUses: null });
      assert.strictEqual(yield* refusalOf(Promotions.remove(id)), "in_use");
    }),
  );

  test.effect("makes many codes at once for one order each, and tells which promotions run", () =>
    Effect.gen(function* () {
      const customer = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { code: _, maxUses: __, ...alike } = summer;
      const batch = { prefix: PromotionCode.make("FAIR"), count: 3, promotion: alike };
      const [used, ...others] = yield* operation(Promotions.addAll(batch));
      assert.isDefined(used);
      assert.lengthOf(Array.dedupe([used, ...others]), 3);
      assert.match(used, /^FAIR-[A-Z2-9]{10}$/);
      yield* World.order(customer.id, { products: [World.cartProduct(product)], promotion: used });
      yield* operation(
        Promotions.add({
          ...summer,
          code: PromotionCode.make("LATER"),
          startsOn: CalendarDate.addDays(World.begin, 1),
        }),
      );
      yield* operation(
        Promotions.add({ ...summer, code: PromotionCode.make("PAST"), endsOn: CalendarDate.addDays(World.begin, -1) }),
      );
      assert.deepStrictEqual(yield* codesOf("planned"), ["LATER"]);
      assert.deepStrictEqual(yield* codesOf("ended"), [used, "PAST"]);
      assert.deepStrictEqual(yield* codesOf("running"), Array.sort(others, Order.String));

      const [entry] = (yield* inquiry(Promotions.list({ search: used }))).entries;
      assert.isDefined(entry);
      const withCode = yield* inquiry(OrderList.list({ promotionId: entry.id }));
      assert.lengthOf(withCode.entries, 1);
    }),
  );

  test.effect("has an extension once, however it is written", () =>
    Effect.gen(function* () {
      const extension = yield* Schema.decodeEffect(Extension)("пример");
      const year = { years: 1, register: cents(900), transfer: null, renew: cents(1100) };
      const category = yield* operation(Extensions.addCategory({ name: { en: "Cyrillic" }, extensions: [] }));
      const input = World.anExtension({
        label: "new",
        categories: [category],
        graceDays: 30,
        prices: [{ currency: World.usd, groupId: null, ...year }],
      });
      yield* operation(Extensions.add({ extension, ...input }));
      const same = yield* Schema.decodeEffect(Extension)(".ПРИМЕР");
      assert.strictEqual(yield* refusalOf(Extensions.add({ extension: same, ...input })), "tlds_pkey");
      assert.deepStrictEqual<unknown>(yield* inquiry(Extensions.view(extension)), {
        extension,
        ...input,
        isOnSale: true,
      });

      yield* operation(Extensions.arrange([extension, Extension.make(".com")]));
      const listed = yield* inquiry(ExtensionPrices.list({}));
      assert.deepStrictEqual(Array.map(listed, Struct.get("extension")), [extension, ".com"]);
      World.isWith(listed[0], {
        label: "new",
        categories: [category],
        prices: { register: 900, transfer: null, renew: 1100, redemption: null },
      });

      const { id } = yield* World.addCustomer();
      yield* World.order(id, { domains: [World.cartDomain("ada.com")] });
      assert.strictEqual(yield* refusalOf(Extensions.remove(Extension.make(".com"))), "in_use");
      yield* operation(Extensions.remove(extension));
    }),
  );

  test.effect("has categories in the order that staff give them, with the extensions of each", () =>
    Effect.gen(function* () {
      const com = Extension.make(".com");
      yield* operation(World.addExtension(".org", {}));
      const org = Extension.make(".org");
      const usual = yield* operation(Extensions.addCategory({ name: { en: "Usual" }, extensions: [org, com] }));
      const other = yield* operation(Extensions.addCategory({ name: { en: "Other" }, extensions: [com] }));
      assert.deepStrictEqual<unknown>(yield* inquiry(Extensions.categories), [
        { id: usual, name: { en: "Usual" }, extensions: [com, org] },
        { id: other, name: { en: "Other" }, extensions: [com] },
      ]);

      yield* operation(Extensions.arrangeCategories([other, usual]));
      yield* operation(Extensions.editCategory(usual, { name: { en: "Common" }, extensions: [org] }));
      assert.deepStrictEqual<unknown>(yield* inquiry(Extensions.categories), [
        { id: other, name: { en: "Other" }, extensions: [com] },
        { id: usual, name: { en: "Common" }, extensions: [org] },
      ]);
      World.isWith(yield* inquiry(Extensions.view(com)), { categories: [other] });

      const strange = { name: { en: "Strange" }, extensions: [Extension.make(".example")] };
      assert.strictEqual(yield* refusalOf(Extensions.editCategory(usual, strange)), "NotFound");
    }),
  );

  test.effect("has one tax of each level for a place", () =>
    Effect.gen(function* () {
      const germany = { name: { en: "VAT" }, country: CountryCode.make("DE"), area: null };
      const input = { ...germany, level: 1, source: { _tag: "Fixed", rate: Rate.make(19_000) } } as const;
      const id = yield* TaxRules.add(input);
      assert.strictEqual(yield* Desk.answerOf(TaxRules.add(input)), "tax_rules_region_taken");
      yield* TaxRules.add({ ...input, level: 2 });
      yield* TaxRules.edit(id, { ...input, source: { ...input.source, rate: Rate.make(16_000) } });
      assert.deepStrictEqual(Array.map(yield* inquiry(TaxRules.list), Struct.get("rate")), [16_000, 19_000]);
    }),
  );

  test.effect("tells what can be chosen in its forms", () =>
    Effect.gen(function* () {
      const server = {
        name: Line.make("Two"),
        hostname: HostName.make("two.example.net"),
        ip: "",
        port: null,
        verified: true,
        username: Line.make("root"),
        nameservers: [],
        maxAccounts: null,
        disabled: false,
        groupName: "Shared",
        location: "",
        monthlyCost: null,
        publicName: "",
        checks: [],
        statusUrl: null,
        secret: Redacted.make("secret"),
      } as const;
      yield* operation(Servers.add({ ...server, module: "cpanel" }));
      yield* operation(Servers.add({ ...server, name: Line.make("Three"), module: "cpanel" }));
      yield* operation(Servers.add({ ...server, name: Line.make("Four"), module: "plesk" }));
      const drafts = { en: { subject: "Your server", body: "It is ready." } };
      const welcome = yield* operation(Templates.add({ name: Line.make("Servers"), topic: "Service", drafts }));
      const news = yield* operation(Templates.add({ name: Line.make("News"), topic: "Customer", drafts }));
      const greeted = Products.add(yield* plan({ welcomeTemplateId: news }));
      World.isWith(yield* Effect.flip(operation(greeted)), { _tag: "NotFound" });
      const { panels, ...choices } = yield* inquiry(Catalog.choices);
      const servers = yield* inquiry(PanelPackages.all);
      assert.deepStrictEqual(
        Array.map(servers, ({ groupName, module, name }) => [name, module, groupName]),
        [
          ["Four", "plesk", "Shared"],
          ["One", "cpanel", ""],
          ["Three", "cpanel", "Shared"],
          ["Two", "cpanel", "Shared"],
        ],
      );
      World.isWith(Array.findFirst(panels, ({ name }) => name === "cpanel").pipe(Option.getOrThrow), {
        plugin: "cpanel",
        enabled: true,
        plan: "package",
      });
      assert.deepStrictEqual(choices, {
        served: ["cpanel", "plesk"],
        welcomeTemplates: [{ id: welcome, name: "Servers" }],
        registrars: ["namesilo", "resellerclub"],
        customerGroups: [],
        extensionCategories: [],
      });
    }),
  );

  test.effect("sells a product by little more than its name and price, in a group that may be new as well", () =>
    Effect.gen(function* () {
      const few: ProductStart = {
        name: { en: "Starter" },
        place: { _tag: "NewGroup", name: { en: "Web hosting" } },
        kind: "hosting",
        plan: null,
        price: Price.make(500),
        cycle: "annually",
        status: "draft",
      };
      const start = (values: Partial<ProductStart> = {}) =>
        Effect.flatMap(operation(Products.start({ ...few, ...values })), (id) => inquiry(Products.view(id)));
      const first = yield* start();
      World.isWith(first, { status: "draft", requireDomain: true, delivery: { _tag: "Staff" } });
      assert(first.payment._tag === "Recurring");
      assert.deepStrictEqual(
        Array.map(first.payment.prices, ({ currency, cycle, price }) => [currency, cycle, price]),
        [
          ["JPY", "annually", 750],
          [World.usd, "annually", 500],
        ],
      );
      const groups = yield* inquiry(ProductGroups.list);
      const group = Array.findFirst(groups, ({ id }) => id === first.place?.groupId);
      World.isWith(Option.getOrThrow(group), { slug: "web-hosting", hidden: false, products: 1 });

      // Nobody has to think of another address, whatever is there already and whatever the name is made of.
      const again = yield* start({ cycle: "onetime", kind: "other" });
      World.isWith(again, { requireDomain: false });
      assert.strictEqual(again.payment._tag, "Onetime");
      assert.strictEqual(again.place?.slug, "starter-2");
      assert(first.place !== null);
      const third = yield* start({
        name: { ja: "★" },
        place: { _tag: "Group", id: first.place.groupId },
        plan: { name: "hestiacp", settings: { package: Line.make("small"), ip: "" } },
      });
      assert.deepStrictEqual(third.place, { groupId: first.place.groupId, slug: Slug.make("new") });
      World.isWith(third.delivery, { _tag: "Account", serverGroup: "" });
    }),
  );

  test.effect("has add-ons that go with products, named from either side", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const one = yield* World.addProduct({ prices: { monthly: 1000 } });
      const other = yield* World.addProduct({ prices: { monthly: 1000 } });
      const feature = { _tag: "Feature", feature: { key: "feature.backup", value: "1" } } as const;
      const payment = {
        _tag: "Recurring",
        prices: [priceOf("monthly", 300)],
        billingDay: null,
        chargeNextDays: 0,
        periods: null,
        renewAhead: null,
      } as const;
      const parents = [{ id: one, atOrder: false }];
      const input = yield* plan({ place: null, name: { en: "Backups" }, delivery: feature, payment, parents });
      const addon = yield* operation(Products.add(input));
      World.isWith(yield* inquiry(Products.view(addon)), { place: null, delivery: feature, parents });
      assert.deepStrictEqual((yield* inquiry(Products.view(one))).addons, [{ id: addon, atOrder: false }]);

      const { stock: _, ...rest } = yield* inquiry(Products.view(other));
      yield* operation(Products.edit(other, { ...rest, addons: [{ id: addon, atOrder: true }] }));
      assert.sameDeepMembers(
        [...(yield* inquiry(Products.view(addon))).parents],
        [...parents, { id: other, atOrder: true }],
      );

      yield* World.running(id, other, {
        products: [{ ...World.cartProduct(other), addons: [{ productId: addon, quantity: 1 }] }],
      });
      assert.strictEqual(yield* refusalOf(Products.remove(addon)), "in_use");
    }),
  );

  test.effect("lets only an add-on change the account of a service", () =>
    Effect.gen(function* () {
      const feature = { _tag: "Feature", feature: { key: "feature.backup", value: "1" } } as const;
      assert.strictEqual(yield* refusalOf(Products.add(yield* plan({ delivery: feature }))), "products_feature");
    }),
  );
});

const groupNamed = (slug: string, traits: ProductGroupInput["traits"] = []): ProductGroupInput => ({
  name: { en: slug },
  slug: Slug.make(slug),
  headline: {},
  hidden: false,
  traits,
});
const viewOf = (id: ProductGroupId) => inquiry(ProductGroups.view(id));
const placeOf = (id: ProductId) => Effect.map(inquiry(Products.view(id)), Struct.get("place"));

layer(World.layer, { buildPerTest: true })("What the products of a group are compared by", (test) => {
  /** A group that compares storage and backups, with a product that has both. */
  const compared = Effect.gen(function* () {
    const input = groupNamed("websites");
    const id = yield* operation(ProductGroups.add(input));
    const place = { groupId: id, slug: Slug.make("large") };
    const product = yield* operation(Products.add(yield* plan({ place })));
    yield* operation(
      ProductGroups.edit(id, {
        ...input,
        traits: [World.trait("Storage", { [product]: { en: "50 GB" } }), World.trait("Backups", { [product]: {} })],
      }),
    );
    const { traits } = yield* viewOf(id);
    const [storage, copies] = traits;
    assert(storage !== undefined && copies !== undefined);
    return { id, input: { ...input, traits }, storage, copies, product, place };
  });

  test.effect("is one table with all of them, and what goes from it goes from all products", () =>
    Effect.gen(function* () {
      const { copies, id, input, product } = yield* compared;
      const view = yield* viewOf(id);
      yield* Schema.decodeEffect(Schema.toType(ProductGroupView), { onExcessProperty: "error" })(view);
      const entry = Array.findFirst(yield* inquiry(ProductGroups.list), (one) => one.id === id);
      World.isWith(Option.getOrThrow(entry), { products: 1 });

      const named = { ...copies, name: { en: "Daily backups" } };
      yield* operation(ProductGroups.edit(id, { ...input, traits: [named, World.trait("Websites")] }));
      const { traits } = yield* viewOf(id);
      assert.deepStrictEqual(traits[0], named);
      assert.deepStrictEqual(
        Array.map(traits, ({ name, values }) => [name.en, values]),
        [
          ["Daily backups", { [product]: {} }],
          ["Websites", {}],
        ],
      );
    }),
  );

  test.effect("stays when the product is changed, and stays with the group when it moves to another one", () =>
    Effect.gen(function* () {
      const { id, place, product } = yield* compared;
      yield* operation(Products.edit(product, yield* plan({ place: { ...place, slug: Slug.make("larger") } })));
      assert.deepStrictEqual((yield* viewOf(id)).traits[1]?.values, { [product]: {} });

      const moved = { groupId: yield* operation(ProductGroups.add(groupNamed("servers"))), slug: place.slug };
      yield* operation(Products.edit(product, yield* plan({ place: moved })));
      assert.deepStrictEqual(yield* placeOf(product), moved);
      assert.deepStrictEqual(
        Array.map((yield* viewOf(id)).traits, ({ values }) => values),
        [{}, {}],
      );
    }),
  );

  test.effect("belongs to this group, as do the products that have it", () =>
    Effect.gen(function* () {
      const { id, input, product, storage } = yield* compared;
      assert.strictEqual(yield* refusalOf(ProductGroups.add(groupNamed("servers", [storage]))), "NotFound");
      const foreign = groupNamed("servers", [World.trait("Cores", { [product]: {} })]);
      assert.strictEqual(yield* refusalOf(ProductGroups.add(foreign)), "reference_missing");
      assert.deepStrictEqual((yield* viewOf(id)).traits, input.traits);
    }),
  );

  test.effect("is copied with a product, and leaves when it is deleted", () =>
    Effect.gen(function* () {
      const { copies, id, product, storage } = yield* compared;
      const copy = yield* operation(Products.duplicate(product));
      yield* operation(Products.remove(product));
      const [size, others] = (yield* viewOf(id)).traits;
      assert.deepStrictEqual(size?.values, { [copy]: storage.values[product] });
      assert.deepStrictEqual(others?.values, { [copy]: copies.values[product] });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Currencies", (test) => {
  const eur = CurrencyCode.make("EUR");
  const jpy = CurrencyCode.make("JPY");

  test.effect("are kept while something is priced in them, and the default one always", () =>
    Effect.gen(function* () {
      yield* operation(Currencies.add({ code: eur, decimals: 2, rate: 0.9 }));
      assert.strictEqual(yield* refusalOf(Currencies.add({ code: eur, decimals: 2, rate: 1 })), "currencies_pkey");
      yield* operation(Currencies.edit(eur, { decimals: 2, rate: 0.8 }));
      yield* operation(Currencies.edit(World.usd, { decimals: 2, rate: 7 }));
      assert.deepStrictEqual(
        Array.map(yield* inquiry(Currencies.list), ({ code, rate }) => [code, rate]),
        [
          [World.usd, 1],
          [eur, 0.8],
          [jpy, 150],
        ],
      );
      yield* World.addProduct({ prices: { monthly: 1000 } });
      assert.strictEqual(
        yield* refusalOf(Currencies.edit(World.usd, { decimals: 3, rate: 1 })),
        "currencies_decimals_final",
      );
      assert.notStrictEqual(yield* refusalOf(Currencies.remove(World.usd)), "NotFound");
      yield* operation(Currencies.remove(eur));
    }),
  );

  test.effect("change places without anyone being charged anything else", () =>
    Effect.gen(function* () {
      yield* operation(Currencies.add({ code: eur, decimals: 2, rate: 0.75 }));
      yield* World.setRules({
        minimumPayout: 5000,
        lateFee: { after: 5, fee: { _tag: "Fixed", amount: 200 }, minimum: 20 },
        commission: { _tag: "Share", rate: 10_000 },
        projectRate: 4000,
        creditSteps: [1, 1000, 1001],
      });
      yield* operation(
        Writer.use((writer) => writer.update(tables.servers).set({ monthlyCost: OwnAmount.make(3000) })),
      );
      yield* operation(Currencies.makeStandard(jpy));
      assert.deepStrictEqual(
        Array.map(yield* inquiry(Currencies.list), ({ code, isDefault }) => [code, isDefault]),
        [
          [jpy, true],
          [eur, false],
          [World.usd, false],
        ],
      );
      const { settings } = yield* inquiry(Office);
      World.isWith(settings, {
        minimumPayout: 7500,
        lateFee: { after: 5, fee: { _tag: "Fixed", amount: 300 }, minimum: 30 },
        commission: { _tag: "Share", rate: 10_000 },
        projectRate: 6000,
        creditSteps: [2, 1500, 1502],
      });
      const { read } = yield* Database;
      assert.deepStrictEqual(
        Array.map(yield* read.query.servers.findMany(), ({ monthlyCost }) => monthlyCost),
        [OwnAmount.make(4500)],
      );
      const euro = yield* known(read.query.currencies.findFirst({ where: { code: eur } }));
      assert.strictEqual(yield* Currencies.local(settings.minimumPayout, euro), 3750);

      yield* operation(Currencies.makeStandard(World.usd));
      World.isWith((yield* inquiry(Office)).settings, { minimumPayout: 5000 });
    }),
  );

  test.effect("cannot lose their default one", () =>
    Effect.gen(function* () {
      const unset = Writer.use((writer) => writer.update(tables.currencies).set({ isDefault: false }));
      assert.strictEqual(yield* refusalOf(unset), "currencies_default_stays");
      assert.strictEqual(yield* refusalOf(Currencies.makeStandard(eur)), "NotFound");
    }),
  );
});
