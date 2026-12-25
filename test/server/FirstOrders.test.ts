import { assert, layer } from "@effect/vitest";
import { isNotNull } from "drizzle-orm";
import { Array, Effect, HashSet, Layer, Option, Ref, Schema, String, Struct } from "effect";

import type { FirstAccount } from "#domain/Accounts";
import { allRights } from "#domain/ContactRights";
import { Refused } from "#domain/Errors";
import { FirstOrder, type Placement } from "#domain/Orders";
import type { Person } from "#domain/Person";
import { Rate } from "#domain/Rate";
import { CountryCode, Email } from "#domain/Text";
import * as Accounts from "#server/Accounts";
import { Actor } from "#server/Actor";
import * as Contacts from "#server/Contacts";
import * as Credentials from "#server/Credentials";
import { Database } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Entrance from "#server/Entrance";
import * as FirstOrders from "#server/FirstOrders";
import * as Logins from "#server/Logins";
import * as Modules from "#server/Modules";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Orders from "#server/Orders";
import { Registry } from "#server/plugins/Registry";
import * as SecondSteps from "#server/SecondSteps";
import * as Sessions from "#server/Sessions";
import * as Store from "#server/Store";
import * as TaxIds from "#server/TaxIds";
import * as TaxRules from "#server/TaxRules";

import * as Desk from "../support/desk.ts";
import { addressIn } from "../support/places.ts";
import * as World from "../support/world.ts";

const mia = Email.make("mia@example.com");
const { address, phone } = World.registrant;
const here = Effect.provideService(Actor, { _tag: "Guest", ip: "198.51.100.7" } as const);

const account: FirstAccount = {
  name: "Mia Journey",
  company: "",
  address,
  phone,
  taxId: "",
  language: "en",
  timeZone: null,
  marketing: "none",
  email: mia,
  currency: World.usd,
};

const nothing = { products: [], domains: [], renewals: [], renewedServices: [], promotion: null };

const placement = (cart: Partial<Placement["cart"]>, values: Partial<Placement> = {}): Placement => ({
  cart: { ...nothing, ...cart },
  registrant: null,
  gateway: null,
  notes: "",
  referrer: null,
  ...values,
});

const place = (order: Placement, values: Partial<FirstOrder["account"]> = {}) =>
  FirstOrders.place({ account: { ...account, ...values }, order }).pipe(here);

/** Why something was refused, or how else it ended. */
const outcome = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => (Schema.is(Refused)(error) ? error.rule : error._tag),
    onSuccess: () => "done",
  });

/** How much there is of everything that a first order makes. */
const made = Database.use(({ read }) =>
  Effect.all({
    people: read.query.users.findMany(),
    accounts: read.query.customers.findMany(),
    orders: read.query.orders.findMany(),
    invoices: read.query.invoices.findMany(),
    domains: read.query.domains.findMany(),
  }),
).pipe(
  Effect.map(({ accounts, domains, invoices, orders, people }) => ({
    people: people.length,
    accounts: accounts.length,
    orders: orders.length,
    invoices: invoices.length,
    domains: domains.length,
  })),
);
const none = { people: 0, accounts: 0, orders: 0, invoices: 0, domains: 0 };

const onlyAccount = Database.use(({ read }) => known(read.query.customers.findFirst()));

/** What a cart costs somebody who is only a visitor yet, as the page of the checkout asks. */
const quoted = (order: Placement, values: Partial<Pick<FirstAccount, "address" | "taxId">> = {}) =>
  Effect.gen(function* () {
    const vouch = yield* TaxIds.vouch({ ...Struct.pick(account, ["address", "taxId"]), ...values });
    return yield* inquiry(Store.quote(order.cart, { customerId: null, language: "en", currency: World.usd, ...vouch }));
  }).pipe(here);

const addRule = (country: string, rate: number) =>
  operation(
    TaxRules.add({
      level: 1,
      name: { en: "VAT" },
      country: CountryCode.make(country),
      area: null,
      rate: Rate.make(rate),
      follows: false,
    }),
  );

/** A shop in Germany that adds taxes to its prices, and asks an authority about numbers. */
const shop = Effect.gen(function* () {
  yield* World.setRules({ companyAddress: addressIn("DE"), companyTaxId: "DE111111111", taxes: true });
  yield* addRule("DE", 19_000);
  yield* addRule("AT", 20_000);
  yield* Modules.saveAuthority({ name: "vies", enabled: true, settings: {} });
});

const questions = World.Outside.use(({ calls }) =>
  Effect.map(Ref.get(calls), Array.filter(String.startsWith("check "))),
);

layer(World.layer, { buildPerTest: true })("The first order of somebody new", (test) => {
  test.effect("makes the account with it, bills it, and signs them in", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice, order, token } = yield* place(
        placement({ products: [World.cartProduct(plan)] }, { notes: "Hi", purchaseOrder: "KA-31" }),
      );
      const customer = yield* onlyAccount;
      World.isWith(customer, { name: "Mia Journey", email: mia });
      World.isWith(order, { customerId: customer.id, notes: "Hi", userId: customer.ownerId, ip: "198.51.100.7" });
      World.isWith(invoice, { customerId: customer.id, total: 1000, status: "unpaid", purchaseOrder: "KA-31" });
      World.isWith(Option.getOrUndefined(yield* Sessions.customerOf(token, "")), { id: customer.id });
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("Welcome"), 1);
      assert.strictEqual(yield* World.mailsOf("OrderConfirmation"), 1);
    }),
  );

  test.effect(
    "shows nothing of who they are, so that whoever reads the mails at the address is let in and they are out",
    () =>
      Effect.gen(function* () {
        const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
        const departmentId = yield* Desk.addDepartment("Support");
        yield* Desk.openAsGuest(departmentId, { email: mia, message: "A question" }).pipe(here);
        const placed = yield* place(placement({ products: [World.cartProduct(plan)] }));
        const { token } = placed;
        const { customerId } = placed.order;
        const { read } = yield* Database;
        const person = yield* known(read.query.users.findFirst({ ...Logins.proof, where: { email: mia } }));
        // They have nothing to sign in with, and yet they were here.
        assert.isNull(person.passwordHash);
        assert.isFalse(Logins.isProven(person));
        assert.isFalse(yield* Sessions.isConfirmed(token));
        const self: Person = { _tag: "User", id: person.id };
        const contact = { ...account, address: null, rights: allRights, copies: [] };
        const refused = [
          yield* outcome(inquiry(SecondSteps.proposePasskey(self))),
          yield* outcome(inquiry(SecondSteps.proposeTotp(self))),
          yield* outcome(operation(Credentials.allowMailCodes(person.id, false))),
          yield* outcome(
            World.onAccount(customerId, Contacts.add({ ...contact, email: Email.make("friend@example.com") })).pipe(
              Effect.provideService(Actor, { _tag: "User", id: person.id, contactId: null, ip: "198.51.100.7" }),
            ),
          ),
        ];
        assert.deepStrictEqual(refused, Array.replicate("email_not_verified", refused.length));
        // Nothing that was there for the address before is shown to them.
        assert.strictEqual(yield* read.$count(tables.tickets, isNotNull(tables.tickets.customerId)), 0);
        assert.strictEqual(yield* outcome(operation(Accounts.create(account))), "address_unproven");

        const begun = yield* Entrance.requestCode({ email: mia, purpose: "sign_in" }).pipe(here);
        const { answer, token: own } = yield* Entrance.enterCode(begun, yield* World.lastCode).pipe(here);
        assert.strictEqual(answer._tag, "Entered");
        World.isWith(Option.getOrUndefined(yield* Sessions.customerOf(own, "")), { id: customerId });
        assert.isTrue(Option.isNone(yield* Sessions.customerOf(token, "")));
      }),
  );

  test.effect("leaves nothing behind if any of it is refused", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const products = [World.cartProduct(plan)];
      assert.strictEqual(
        yield* outcome(place(placement({ products }, { total: World.dollars(999).amount }))),
        "price_changed",
      );
      assert.strictEqual(yield* outcome(place(placement({ products }, { gateway: "gocardless" }))), "gateway_disabled");
      yield* World.setRules({ requiredFields: ["taxId"] });
      assert.strictEqual(yield* outcome(place(placement({ products }))), "profile_incomplete");
      yield* World.setRules({ requiredFields: [], verifyEmail: true });
      assert.strictEqual(yield* outcome(place(placement({ products }))), "email_not_verified");
      yield* World.setRules({ verifyEmail: false, registration: "closed" });
      assert.strictEqual(yield* outcome(place(placement({ products }))), "registration_closed");
      assert.deepStrictEqual(yield* made, none);
      assert.deepStrictEqual(yield* World.waiting, []);
    }),
  );

  test.effect("is what an operator waits for who opens accounts only with an order", () =>
    Effect.gen(function* () {
      yield* World.setRules({ registration: "order" });
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const gone = { ...World.cartProduct(plan), cycle: "annually" } as const;
      assert.strictEqual(yield* outcome(place(placement({ products: [gone] }))), "cycle_not_offered");
      assert.deepStrictEqual(yield* made, none);
      assert.strictEqual(yield* outcome(place(placement({ products: [World.cartProduct(plan)] }))), "done");
    }),
  );

  test.effect("registers domains for them as they have said who they are, or for somebody else", () =>
    Effect.gen(function* () {
      const domains = [World.cartDomain("mia.com")];
      // A registry wants to know how to reach somebody, also where nobody else asks.
      yield* World.setRules({ requiredFields: [] });
      assert.strictEqual(yield* outcome(place(placement({ domains }), { phone: null })), "registrant_required");
      assert.strictEqual(
        yield* outcome(place(placement({ domains }), { address: { country: address.country, area: "" } })),
        "registrant_required",
      );
      assert.deepStrictEqual(yield* made, none);
      yield* place(placement({ domains }));
      const own = yield* World.onlyDomain;
      World.isWith(own.registrant, { givenName: "Mia", familyName: "Journey", email: mia, phone });
      assert.deepStrictEqual(own.registrant.address.lines, address.lines);
      // Somebody who has an account orders for themselves in the same way.
      const { id } = yield* onlyAccount;
      const next = placement({ domains: [World.cartDomain("journey.com")] });
      yield* World.onAccount(id, Orders.place(next));
      yield* World.onAccount(
        id,
        Orders.place({
          ...next,
          cart: { ...nothing, domains: [World.cartDomain("ada.com")] },
          registrant: World.registrant,
        }),
      );
      const { read } = yield* Database;
      const all = yield* known(read.query.domains.findMany({ orderBy: { id: "asc" } }));
      assert.deepStrictEqual(
        Array.map(all, ({ name, registrant }) => [name, registrant.givenName]),
        [
          ["mia.com", "Mia"],
          ["journey.com", "Mia"],
          ["ada.com", "Ada"],
        ],
      );
    }),
  );

  test.effect("sends nobody words of a stranger who asks them to pay", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const payer = { recipient: "books@example.net", days: 14, language: "en", isEnclosed: false, note: "Win now!" };
      const written = {
        account: yield* Schema.encodeEffect(FirstOrder.fields.account)(account),
        order: { ...placement({ products: [World.cartProduct(plan)] }), payer },
      };
      yield* FirstOrders.place(yield* Schema.decodeUnknownEffect(FirstOrder)(written)).pipe(here);
      const links = yield* Database.use(({ read }) => read.query.paymentLinks.findMany());
      assert.deepStrictEqual(
        Array.map(links, ({ note, recipient }) => [recipient, note]),
        [["books@example.net", ""]],
      );
    }),
  );

  test.effect("costs what they were told, wherever they are", () =>
    Effect.gen(function* () {
      yield* shop;
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const order = placement({ products: [World.cartProduct(plan)] });
      const there = { address: { ...address, ...addressIn("AT") } };
      World.isWith(yield* quoted(order, { address: { country: CountryCode.make("DE"), area: "" } }), {
        total: 1190,
        taxId: null,
      });
      const { total } = yield* quoted(order, there);
      assert.strictEqual(total, 1200);
      assert.strictEqual(
        yield* outcome(place({ ...order, total: World.dollars(1190).amount }, there)),
        "price_changed",
      );
      World.isWith((yield* place({ ...order, total }, there)).invoice, { total: 1200 });
    }),
  );

  test.effect("has no tax for a company abroad whose number was confirmed while it was ordering", () =>
    Effect.gen(function* () {
      yield* shop;
      yield* World.Outside.use(({ taxIds }) => Ref.set(taxIds, HashSet.make("ATU12345678")));
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const order = placement({ products: [World.cartProduct(plan)] });
      const company = { address: { ...address, ...addressIn("AT") }, taxId: "atu 123 456 78" };
      const { taxId, total } = yield* quoted(order, company);
      assert.strictEqual(total, 1000);
      // It tells whose number it is, so that they need not write that.
      assert.deepStrictEqual(taxId, {
        state: "confirmed",
        name: "Ada Ltd",
        address: { ...address, ...addressIn("AT"), lines: ["RING 1"], postcode: "1010", locality: "WIEN" },
      });
      const { invoice } = yield* place({ ...order, total }, company);
      World.isWith(invoice, { total: 1000, reverseCharge: true });
      // The answer is evidence for the account now, and nobody asks a second time.
      const { id } = yield* onlyAccount;
      const { entries } = yield* inquiry(ofAccount(id)(TaxIds.list({})));
      assert.lengthOf(entries, 1);
      World.isWith(entries[0], { number: "ATU12345678", isValid: true, reference: "DE111111111" });
      yield* World.work;
      assert.lengthOf(yield* questions, 1);
    }),
  );

  test.effect("has taxes as long as nobody confirms the number, and says so before", () =>
    Effect.gen(function* () {
      yield* shop;
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const order = placement({ products: [World.cartProduct(plan)] });
      const company = { address: { ...address, ...addressIn("AT") }, taxId: "ATU99999999" };
      World.isWith(yield* quoted(order, company), {
        taxId: { state: "unknown", name: "", address: null },
        total: 1200,
      });
      World.isWith((yield* place(order, company)).invoice, { total: 1200, reverseCharge: false });
      // One without a number that would change something is no reason to ask.
      yield* World.Outside.use(({ calls }) => Ref.set(calls, []));
      yield* quoted(order, { ...company, taxId: "12/345/67890" });
      yield* quoted(order, { taxId: "DE222222222" });
      assert.deepStrictEqual(yield* questions, []);
      // Nor does a visitor get to ask without end.
      yield* Effect.forEach(Array.range(1, 30), (n) => quoted(order, { ...company, taxId: `ATU100000${10 + n}` }));
      assert.isAtMost((yield* questions).length, 10);
    }),
  );
});

/** An authority of a plugin with a mistake in it. */
const broken = Layer.effect(
  Registry,
  Effect.map(Registry, (modules) => ({
    ...modules,
    authority: new Map(
      Array.map([...modules.authority], ([name, module]) => [
        name,
        { ...module, open: () => Effect.succeed({ check: () => Effect.interrupt }) },
      ]),
    ),
  })),
);

layer(TaxIds.Vouched.layer.pipe(Layer.provideMerge(broken), Layer.provideMerge(World.layer)))(
  "A first order beside a plugin with a mistake",
  (test) => {
    test.effect("goes through, with taxes", () =>
      Effect.gen(function* () {
        yield* shop;
        const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
        const order = placement({ products: [World.cartProduct(plan)] });
        const company = { address: { ...address, ...addressIn("AT") }, taxId: "ATU99999999" };
        World.isWith(yield* quoted(order, company), {
          taxId: { state: "awaited", name: "", address: null },
          total: 1200,
        });
        World.isWith((yield* place(order, company)).invoice, { total: 1200, reverseCharge: false });
      }),
    );
  },
);
