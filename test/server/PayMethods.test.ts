/** Payment methods that are kept without a payment, and what their holders change of them. */
import { NodeHttpServer } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Layer, Redacted, Ref, String, Struct } from "effect";
import { HttpEffect } from "effect/http";
import { TestClock } from "effect/testing";

import { Address } from "#domain/Address";
import type { CustomerId, InvoiceId } from "#domain/Ids";
import { CountryCode } from "#domain/Text";
import { computer } from "#plugin/Testing";
import { Actor, type ActorKind } from "#server/Actor";
import { Database } from "#server/database/Database";
import { Backend } from "#server/http/Backend";
import { ModuleError } from "#server/modules/ModuleError";
import { inquiry, ofAccount } from "#server/Operation";
import * as Payments from "#server/Payments";
import * as PaymentTokens from "#server/security/PaymentTokens";
import { keptPage } from "#server/Site";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const services = Backend.layer.pipe(Layer.provide(NodeHttpServer.layerHttpServices), Layer.provideMerge(World.layer));

/** Where someone comes back to from the processor, with the note of their visit, and where that leads them. */
const back = Effect.fnUntraced(function* (
  customerId: CustomerId,
  search = "",
  side: "customer" | "staff" = "customer",
  note: string | null = null,
) {
  const { answer } = yield* Backend;
  const handle = HttpEffect.toWebHandler(answer);
  const context = yield* Effect.context();
  const { pathname } = yield* keptPage(side, customerId, "stripe");
  const cookie: Record<string, string> = note === null ? {} : { cookie: `__Host-wsctl-keeping=${note}` };
  const { headers, status } = yield* Effect.promise(() =>
    handle(new Request(new URL(pathname + search, "https://my.example"), { headers: cookie }), context),
  );
  return { status, location: headers.get("location") ?? "", cookie: headers.get("set-cookie") ?? "" };
});

const methodsOf = (customerId: CustomerId) =>
  Database.use(({ read }) => read.query.payMethods.findMany({ where: { customerId }, orderBy: { id: "asc" } }));

/** The one payment method of a customer. */
const onlyMethod = (customerId: CustomerId) =>
  Effect.flatMap(methodsOf(customerId), (all) => Effect.orDie(Effect.fromNullishOr(all[0])));

const loggedOf = (customerId: CustomerId) =>
  Database.use(({ read }) =>
    Effect.map(read.query.activities.findMany({ where: { customerId }, orderBy: { id: "asc" } }), (all) =>
      Array.map(all, ({ activity }) => activity._tag),
    ),
  );

const tokyo = Address.make({
  country: CountryCode.make("JP"),
  area: "13",
  locality: "Chiyoda-ku",
  district: "Marunouchi",
  postcode: "100-0005",
  sortingCode: "",
  lines: ["1-1-1"],
});

layer(services, { buildPerTest: true })("Keeping a payment method", (test) => {
  test.effect("does not store the processor token as plain text", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.tell({
        _tag: "Kept",
        customerId: id,
        kept: { token: Redacted.make("tok_1"), label: "Visa •••• 4242", expires: "2030-01" },
      });
      const [method] = yield* methodsOf(id);
      assert(method !== undefined);
      assert.notDeepEqual(Array.fromIterable(method.token), Array.fromIterable(new TextEncoder().encode("tok_1")));
      assert.strictEqual(Redacted.value(yield* PaymentTokens.open(method.token)), "tok_1");
    }),
  );

  test.effect("begins at the processor and is kept when the customer comes back, once", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      const { begun } = yield* Payments.beginKeeping(id, "stripe", { side: "customer" });
      assert.deepStrictEqual(begun, { _tag: "Redirect", url: new URL(`https://pay.example/keep/${id}`) });
      const before = yield* back(id);
      assert.strictEqual(before.status, 303);
      assert.isTrue(String.endsWith(`/payment-methods?account=${id}&kept=pending`)(before.location));
      assert.isTrue(
        String.endsWith(`/payment-methods?account=${id}&kept=kept`)((yield* back(id, "?session=tok_1")).location),
      );
      assert.isTrue(
        String.endsWith(`/payment-methods?account=${id}&kept=kept`)((yield* back(id, "?session=tok_1")).location),
      );
      const [method, ...others] = yield* methodsOf(id);
      assert(method !== undefined);
      World.isWith(method, { label: "Visa •••• 4242", expires: "2030-01", position: 0, name: "" });
      assert.strictEqual(Redacted.value(yield* PaymentTokens.open(method.token)), "tok_1");
      assert.lengthOf(others, 0);
      assert.deepStrictEqual(yield* loggedOf(id), ["PayMethodKept"]);
      assert.deepStrictEqual(yield* Ref.get(calls), [
        "keep Ada Lovelace",
        "kept Ada Lovelace",
        "kept Ada Lovelace",
        "kept Ada Lovelace",
      ]);
    }),
  );

  test.effect("asks the processor about what it holds for the visit, of the same customer, for an hour", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const ada = yield* World.addCustomer();
      const bob = yield* World.addCustomer("Bob");
      const { note } = yield* Payments.beginKeeping(ada.id, "stripe", { side: "customer" });
      assert.isString(note);
      const given = note ?? "";
      const returned = yield* back(ada.id, "", "customer", given);
      // The note is good for one way back.
      assert.isTrue(String.startsWith("__Host-wsctl-keeping=;")(returned.cookie));
      assert.include(returned.cookie, "Max-Age=0");
      yield* back(bob.id, "", "customer", given);
      yield* back(ada.id, "", "customer", World.forged(given));
      yield* TestClock.adjust("61 minutes");
      yield* back(ada.id, "", "customer", given);
      assert.deepStrictEqual(Array.drop(yield* Ref.get(calls), 1), [
        "kept Ada Lovelace after the setup of Ada Lovelace",
        "kept Bob",
        "kept Ada Lovelace",
        "kept Ada Lovelace",
      ]);
    }),
  );

  test.effect("gives it the name, the address and the place that its holder wanted, and says who wanted them", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.addPayMethod(id);
      const owner = yield* Effect.orDie(World.ownerOf(id));
      const begin = (address: Address) =>
        Payments.beginKeeping(id, "stripe", {
          side: "customer",
          wishes: { name: "Travel card", address, position: 0 },
        }).pipe(Effect.provideService(Actor, { _tag: "User", id: owner.id, contactId: null, ip: "192.0.2.7" }));
      const nowhere = { ...tokyo, area: "99" };
      World.isWith(yield* Effect.flip(begin(nowhere)), { _tag: "Refused", rule: "address_area_unknown" });
      const { note } = yield* begin(tokyo);
      yield* back(id, "?session=tok_1", "customer", note);
      const [first, second] = yield* inquiry(ofAccount(id)(Payments.methods));
      World.isWith(first, { name: "Travel card", address: tokyo });
      World.isWith(second, { name: "", address: null });
      const { read } = yield* Database;
      const logged = yield* read.query.activities.findMany({ where: { customerId: id }, orderBy: { id: "asc" } });
      assert.deepStrictEqual(
        Array.map(logged, ({ activity, actorId }) => [activity._tag, actorId === owner.id]),
        [
          ["PayMethodKept", false],
          ["PayMethodChanged", true],
          ["PayMethodsArranged", true],
        ],
      );
    }),
  );

  test.effect("knows who has left it, also if the processor tells of it first, but not from staff", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const owner = yield* Effect.orDie(World.ownerOf(id));
      const begin = Payments.beginKeeping(id, "stripe", { side: "customer" });
      const { note } = yield* Effect.provideService(begin, Actor, {
        _tag: "User",
        id: owner.id,
        contactId: null,
        ip: "192.0.2.7",
      });
      const kept = { token: Redacted.make("tok_1"), label: "Visa •••• 4242", expires: "2030-01" };
      yield* World.tell({ _tag: "Kept", customerId: id, kept });
      const holders = Effect.map(methodsOf(id), Array.map(Struct.get("userId")));
      assert.deepStrictEqual(yield* holders, [null]);
      yield* back(id, "?session=tok_1", "customer", note);
      assert.deepStrictEqual(yield* holders, [owner.id]);
      const { note: ofStaff } = yield* Payments.beginKeeping(id, "stripe", { side: "staff" });
      yield* back(id, "?session=tok_2", "staff", ofStaff);
      assert.deepStrictEqual(yield* holders, [owner.id, null]);
    }),
  );

  test.effect("knows who has left it with a payment, if only one person has begun that", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const owner = yield* Effect.orDie(World.ownerOf(id));
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const begin = (invoiceId: InvoiceId, actor: ActorKind) =>
        Effect.provideService(Payments.checkout({ customerId: id, id: invoiceId }, "stripe", computer), Actor, actor);
      const themselves: ActorKind = { _tag: "User", id: owner.id, contactId: null, ip: "192.0.2.7" };
      const paidWith = Effect.fnUntraced(function* (token: string, ...actors: ReadonlyArray<ActorKind>) {
        const { invoice } = yield* World.order(id, { products: [World.cartProduct(plan)] });
        yield* Effect.forEach(actors, (actor) => begin(invoice.id, actor), { discard: true });
        const kept = { token: Redacted.make(token), label: token, expires: "2030-01" };
        const amount = World.dollars(1000);
        yield* World.tell({ _tag: "Paid", payableId: invoice.id, reference: token, amount, fee: null, kept });
      });
      yield* paidWith("one", themselves, themselves);
      yield* paidWith("two", themselves, { _tag: "Guest", ip: "192.0.2.8" });
      yield* paidWith("none");
      assert.deepStrictEqual(Array.map(yield* methodsOf(id), Struct.pick(["label", "userId"])), [
        { label: "one", userId: owner.id },
        { label: "two", userId: null },
        { label: "none", userId: null },
      ]);
    }),
  );

  test.effect("leads staff back to the customer, and says what went wrong", () =>
    Effect.gen(function* () {
      const { trouble } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      yield* Ref.set(trouble, new ModuleError({ reason: "Refused", detail: "The card was declined." }));
      const refused = yield* back(id, "?session=tok_1", "staff");
      assert.isTrue(String.endsWith(`/admin/customers/${id}/payment-methods?kept=failed`)(refused.location));
      yield* Ref.set(trouble, World.unreachable);
      assert.isTrue(
        String.endsWith(`/payment-methods?account=${id}&kept=pending`)((yield* back(id, "?session=tok_1")).location),
      );
      assert.lengthOf(yield* methodsOf(id), 0);
    }),
  );

  test.effect("leads to the payment methods also when it was taken too often", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* Effect.replicateEffect(back(id), 30, { discard: true });
      assert.isTrue(
        String.endsWith(`/payment-methods?account=${id}&kept=pending`)((yield* back(id, "?session=tok_1")).location),
      );
      assert.lengthOf(yield* methodsOf(id), 0);
    }),
  );

  test.effect("leads nowhere for whom and what does not exist", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { answer } = yield* Backend;
      const handle = HttpEffect.toWebHandler(answer);
      const context = yield* Effect.context();
      const statusOf = (path: string) =>
        Effect.promise(() => handle(new Request(new URL(path, "https://my.example")), context)).pipe(
          Effect.map(Struct.get("status")),
        );
      const paths = [
        `/api/payment-methods/visitor/${id}/return/stripe`,
        `/api/payment-methods/customer/1/return/stripe`,
        `/api/payment-methods/customer/${id}/return/No_Body`,
        `/api/payment-methods/customer/019b3a5e-0000-7000-8000-000000000099/return/stripe?session=tok_1`,
      ];
      assert.deepStrictEqual(yield* Effect.forEach(paths, statusOf), [404, 404, 404, 404]);
    }),
  );

  test.effect("is told by the processor, which may also renew what it keeps", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const kept = { token: Redacted.make("tok_2"), label: "Visa •••• 4242", expires: "2026-12" };
      yield* World.tell({ _tag: "Kept", customerId: id, kept });
      yield* World.tell({ _tag: "Renewed", kept: { ...kept, label: "Visa •••• 1881", expires: "2031-09" } });
      // What nobody keeps here stays unknown.
      yield* World.tell({ _tag: "Renewed", kept: { ...kept, token: Redacted.make("tok_3") } });
      const [method, ...others] = yield* methodsOf(id);
      assert(method !== undefined);
      World.isWith(method, { label: "Visa •••• 1881", expires: "2031-09" });
      assert.strictEqual(Redacted.value(yield* PaymentTokens.open(method.token)), "tok_2");
      assert.lengthOf(others, 0);
      assert.deepStrictEqual(yield* loggedOf(id), ["PayMethodKept", "PayMethodChanged"]);
    }),
  );

  test.effect("is left by nobody but its holder where only the holder can give it, also not in their place", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const admin = yield* Desk.addAdmin("Grace");
      const fromHolder = World.stripeWith({ keepsFromHolder: true });
      const offered = Effect.map(inquiry(ofAccount(id)(Payments.keepersFor("customer"))), Struct.get("gateways"));
      assert.deepStrictEqual(yield* fromHolder(offered), ["stripe"]);
      // Such as staff who are in the account of the customer.
      assert.deepStrictEqual(yield* fromHolder(offered.pipe(Desk.asAdmin(admin))), []);
      const begun = fromHolder(Payments.beginKeeping(id, "stripe", { side: "customer" }).pipe(Desk.asAdmin(admin)));
      assert.deepInclude(yield* Effect.flip(begun), { _tag: "Refused", rule: "gateway_disabled" });
    }),
  );

  test.effect("is offered by the processors that can, and removed by customers only if the operator lets them", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.addPayMethod(id);
      const method = yield* onlyMethod(id);
      assert.deepStrictEqual(yield* inquiry(ofAccount(id)(Payments.keepersFor("customer"))), {
        gateways: ["stripe"],
        canRemove: true,
      });
      yield* World.setRules({ payMethodsRemovable: false });
      assert.deepStrictEqual(yield* inquiry(ofAccount(id)(Payments.keepersFor("customer"))), {
        gateways: ["stripe"],
        canRemove: false,
      });
      assert.isTrue((yield* inquiry(ofAccount(id)(Payments.keepersFor("staff")))).canRemove);
      const refusal = yield* Effect.flip(inquiry(Payments.forgetOwn(id, method.id)));
      assert.deepInclude(refusal, { _tag: "Refused", rule: "pay_method_removal_closed" });
      yield* Payments.forget(id, method.id);
      assert.lengthOf(yield* methodsOf(id), 0);
    }),
  );
});

layer(services, { buildPerTest: true })("Changing a kept payment method", (test) => {
  test.effect("tells the processor a new end or address, and nothing else", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      yield* World.tell({
        _tag: "Kept",
        customerId: id,
        kept: { token: Redacted.make("tok_1"), label: "Visa •••• 4242", expires: "2027-04" },
      });
      const method = yield* onlyMethod(id);
      yield* Ref.set(calls, []);
      yield* Payments.edit(id, method.id, { name: "Company card", expires: "2027-04", address: null });
      yield* Payments.edit(id, method.id, { name: "Company card", expires: "2029-10", address: tokyo });
      // A card always has an end.
      yield* Payments.edit(id, method.id, { name: "", expires: null, address: tokyo });
      assert.deepStrictEqual(yield* Ref.get(calls), ["change tok_1 to 2029-10"]);
      World.isWith((yield* methodsOf(id))[0], { name: "", expires: "2029-10", address: tokyo });
      assert.deepStrictEqual(yield* loggedOf(id), [
        "PayMethodKept",
        "PayMethodChanged",
        "PayMethodChanged",
        "PayMethodChanged",
      ]);
    }),
  );

  test.effect("gives no end to a bank account", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.addPayMethod(id, "bank");
      const method = yield* onlyMethod(id);
      yield* Payments.edit(id, method.id, { name: "Savings", expires: "2030-01", address: null });
      World.isWith((yield* methodsOf(id))[0], { name: "Savings", expires: null });
    }),
  );

  test.effect("of another customer is not found, and changes nothing", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      yield* World.addPayMethod(id);
      const method = yield* onlyMethod(id);
      const error = yield* Effect.flip(
        Payments.edit(other, method.id, { name: "Mine", expires: "2030-01", address: tokyo }),
      );
      assert.strictEqual(error._tag, "NotFound");
      assert.deepStrictEqual(yield* Ref.get(calls), []);
      World.isWith((yield* methodsOf(id))[0], { name: "" });
    }),
  );
});
