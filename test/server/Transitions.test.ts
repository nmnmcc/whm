/** The changes and cancellations of services as staff look through them. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Schema, Struct } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import { TransitionId } from "#domain/Ids";
import { size } from "#domain/Page";
import { OptionalLine } from "#domain/Text";
import { TransitionCounts, type TransitionEntry, type TransitionFilter, TransitionView } from "#domain/Transitions";
import type { ServiceChange } from "#domain/Upgrades";
import type { ChangeStart } from "#domain/Vocabulary";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Endings from "#server/Endings";
import { inquiry, known, operation } from "#server/Operation";
import * as Reports from "#server/Reports";
import * as SavedViews from "#server/SavedViews";
import * as Services from "#server/Services";
import * as Transitions from "#server/Transitions";
import * as Upgrades from "#server/Upgrades";

import { addAdmin, asAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

const listed = (filter: TransitionFilter) => Effect.map(inquiry(Transitions.list(filter)), Struct.get("entries"));

/** One in a few words: whose it is, what, how it stands and on which day. */
const inShort = ({ customer, day, state, what, withdrawnOn }: TransitionEntry) =>
  `${customer.name} ${what._tag} ${state} ${day ?? withdrawnOn}`;

const shown = (filter: TransitionFilter) => Effect.map(listed(filter), Array.map(inShort));

/** Whose are found with some words. */
const whose = (search: string) =>
  Effect.map(
    listed({ search: OptionalLine.make(search) }),
    Array.map(({ customer }) => customer.name),
  );

const only = Effect.fnUntraced(function* (filter: TransitionFilter) {
  const [entry, ...others] = yield* listed(filter);
  assert(entry !== undefined && Array.isReadonlyArrayEmpty(others));
  return entry;
});

type Running = Effect.Success<ReturnType<typeof World.running>>;

const change = Effect.fnUntraced(function* (
  { customerId, id }: Pick<Running, "customerId" | "id">,
  starts: ChangeStart,
  values: Partial<ServiceChange>,
) {
  const { choices, cycle, productId, quantity } = yield* World.serviceNow(id);
  assert(productId !== null);
  return yield* World.onAccount(
    customerId,
    Upgrades.decide(id, { productId, cycle, quantity, choices, starts, ...values }),
  );
});

const cancel = ({ customerId, id }: Pick<Running, "customerId" | "id">, reason = "") =>
  World.onAccount(customerId, Endings.request(id, { kind: "end_of_period", reason, stopDomain: false }));

/** Three customers with a small plan each, which can become a big one. */
const three = Effect.gen(function* () {
  const small = yield* World.addProduct({
    prices: { monthly: 1000, annually: 9600 },
    values: { name: { en: "Starter" } },
  });
  const big = yield* World.addProduct({
    prices: { monthly: 4000 },
    package: "business",
    values: { name: { en: "Business" } },
  });
  yield* World.makeExchangeable(small, big);
  const runningFor = Effect.fnUntraced(function* (name: string) {
    const { id } = yield* World.addCustomer(name);
    return yield* World.running(id, small);
  });
  return {
    small,
    big,
    ada: yield* runningFor("Ada"),
    bob: yield* runningFor("Bob"),
    eve: yield* runningFor("Eve"),
  };
});

layer(World.layer, { buildPerTest: true })("Changes and cancellations", (test) => {
  test.effect("are in one list, by the day on which they happen", () =>
    Effect.gen(function* () {
      const { ada, big, bob, eve } = yield* three;
      yield* cancel(ada, "Moving");
      const invoice = yield* change(bob, "paid", { productId: big });
      assert(invoice !== undefined);
      yield* change(eve, "renewal", { productId: big });
      assert.deepStrictEqual(yield* shown({ state: "open" }), [
        "Bob Change unpaid 2025-01-15",
        "Ada Cancellation scheduled 2025-02-15",
        "Eve Change scheduled 2025-02-15",
      ]);

      yield* World.pay(yield* World.invoiceNow(invoice.id), "change");
      yield* World.onAccount(eve.customerId, Upgrades.giveUp(eve.id));
      assert.deepStrictEqual(yield* shown({ state: "open" }), ["Ada Cancellation scheduled 2025-02-15"]);
      assert.deepStrictEqual(yield* shown({ kind: "change" }), [
        "Eve Change withdrawn 2025-01-15",
        "Bob Change done 2025-01-15",
      ]);
      const counted = yield* inquiry(Transitions.counts({}));
      assert.isTrue(Schema.is(TransitionCounts)(counted));
      assert.deepStrictEqual(counted, { open: 1, cancellations: 1, changes: 2, done: 1 });
      assert.deepStrictEqual(yield* inquiry(Transitions.counts({ customerId: ada.customerId })), {
        open: 1,
        cancellations: 1,
        changes: 0,
        done: 0,
      });
    }),
  );

  test.effect("say what a service was, what it becomes, and what that brings in each month", () =>
    Effect.gen(function* () {
      const { ada, big, bob } = yield* three;
      const grace = yield* addAdmin("Grace");
      yield* asAdmin(grace)(change(ada, "paid", { productId: big }));
      const { askedBy, due, id, monthly, what } = yield* only({ customerId: ada.customerId });
      assert(what._tag === "Change");
      World.isWith(what.from, { cycle: "monthly", quantity: 1, recurring: World.dollars(1000) });
      World.isWith(what.to, { cycle: "monthly", quantity: 1, recurring: World.dollars(4000) });
      assert.deepStrictEqual(
        { askedBy, due, monthly },
        { askedBy: "admin", due: World.dollars(3000), monthly: World.dollars(3000) },
      );
      const view = yield* inquiry(Transitions.view(id));
      assert.isTrue(Schema.is(TransitionView)(view));
      World.isWith(view, { endings: [], isRevocable: false });
      World.isWith(view.invoice ?? undefined, { status: "unpaid" });

      // A year at once is less in each month.
      yield* change(bob, "renewal", { cycle: "annually" });
      const later = yield* only({ customerId: bob.customerId });
      World.isWith(later, { due: World.dollars(0), monthly: World.dollars(-200) });
      World.isWith(yield* inquiry(Transitions.view(later.id)), { invoice: null, isRevocable: true });
    }),
  );

  test.effect("end with all that belongs to the service, and keep the day on which one is taken back", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const addon = yield* World.addAddon(plan, 300, 0);
      const service = yield* World.running(id, plan, { domains: [World.cartDomain("example.com")] });
      const extra = yield* World.order(id, {
        products: [{ ...World.cartProduct(addon), parentId: service.id, domain: null }],
      });
      yield* World.pay(extra.invoice, "extra");
      yield* World.work;
      const domain = yield* known(
        Database.use(({ read }) => read.query.domains.findFirst({ where: { customerId: id } })),
      );
      yield* World.onAccount(
        id,
        Endings.request(service.id, { kind: "end_of_period", reason: "Moving", stopDomain: true }),
      );

      const entry = yield* only({});
      World.isWith(entry, { due: null, monthly: World.dollars(-1000), withdrawnOn: null });
      assert(entry.what._tag === "Cancellation");
      World.isWith(entry.what, { cause: "wish", reason: "Moving" });
      const view = yield* inquiry(Transitions.view(entry.id));
      assert.isTrue(Schema.is(TransitionView)(view));
      assert.isTrue(view.isRevocable);
      assert.deepStrictEqual(
        Array.map(view.endings, ({ _tag, on }) => `${_tag} ${on}`),
        ["Account 2025-02-15", "Addon 2025-02-15", `Domain ${domain.expiresOn}`],
      );

      yield* World.setDay("2025-01-20");
      yield* World.onAccount(id, Endings.dismiss(service.id));
      World.isWith(yield* only({}), {
        state: "withdrawn",
        day: null,
        withdrawnOn: "2025-01-20",
        monthly: World.dollars(0),
      });
      World.isWith(yield* inquiry(Transitions.view(entry.id)), { endings: [], isRevocable: false });
      World.isWith(yield* inquiry(Services.staffView(service.id)), { cancellation: null });
      // Whoever counts the cancellations does not count what has not happened.
      assert.deepStrictEqual((yield* inquiry(Reports.view("cancellations", {}))).rows, []);

      // Another one can be asked for, and both are in the list.
      yield* cancel(service);
      assert.deepStrictEqual(yield* shown({}), [
        "Ada Cancellation scheduled 2025-02-15",
        "Ada Cancellation withdrawn 2025-01-20",
      ]);
    }),
  );

  test.effect("say that an account is deleted only of a service that has one at a panel", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const byHand = yield* World.addProduct({
        prices: { monthly: 1000 },
        values: { module: null },
      });
      const service = yield* World.running(id, plan);
      const extra = yield* World.order(id, {
        products: [
          { ...World.cartProduct(yield* World.addAddon(plan, 300, 0)), parentId: service.id, domain: null },
          World.cartProduct(byHand),
        ],
      });
      yield* World.pay(extra.invoice, "extra");
      yield* World.work;
      const others = yield* Database.use(({ read }) =>
        read.query.services.findMany({ where: { orderId: extra.order.id }, orderBy: { id: "asc" } }),
      );
      assert.strictEqual(others.length, 2);
      yield* Effect.forEach(others, (one) =>
        Effect.gen(function* () {
          yield* cancel(one);
          const { id: transition } = yield* only({ serviceId: one.id });
          assert.deepStrictEqual((yield* inquiry(Transitions.view(transition))).endings, []);
        }),
      );
    }),
  );

  test.effect("are found by the service, the customer and either plan, and only as far back as asked", () =>
    Effect.gen(function* () {
      const { ada, big, bob } = yield* three;
      yield* cancel(ada);
      yield* change(bob, "now", { productId: big });
      assert.deepStrictEqual(yield* whose("ada"), ["Ada"]);
      assert.deepStrictEqual(yield* whose("business"), ["Bob"]);
      assert.deepStrictEqual(yield* whose("starter"), ["Ada", "Bob"]);
      assert.deepStrictEqual(yield* whose("reseller"), []);
      assert.deepStrictEqual(yield* shown({ serviceId: bob.id }), ["Bob Change done 2025-01-15"]);

      yield* World.setDay("2025-03-01");
      assert.deepStrictEqual(yield* shown({ days: "30" }), ["Ada Cancellation scheduled 2025-02-15"]);
      assert.deepStrictEqual(yield* shown({ days: "90", state: "done" }), ["Bob Change done 2025-01-15"]);
      World.isWith(yield* inquiry(Transitions.counts({})), { cancellations: 1, changes: 0, done: 1 });

      const conditions = { _tag: "Changes", filter: { kind: "change" } } as const;
      assert.strictEqual(yield* inquiry(SavedViews.count(conditions)), 1);
    }),
  );

  test.effect("come in parts, and one that nobody has asked for is not found", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const service = yield* World.running(id, plan);
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.cancelRequests).values(
            Array.makeBy(size + 5, (index) => ({
              serviceId: service.id,
              askedBy: "customer" as const,
              // Many end on the same day.
              endsOn: CalendarDate.make(index % 2 === 0 ? "2025-01-10" : "2025-01-12"),
              reason: `No. ${index}`,
              done: true,
            })),
          ),
        ),
      );
      const first = yield* inquiry(Transitions.list({}));
      assert.strictEqual(first.entries.length, size);
      assert(first.next !== null);
      const rest = yield* inquiry(Transitions.list({ before: first.next }));
      assert.isNull(rest.next);
      const all = Array.map([...first.entries, ...rest.entries], Struct.get("id"));
      assert.strictEqual(new Set(all).size, size + 5);

      const none = yield* Effect.flip(inquiry(Transitions.view(TransitionId.make(service.id))));
      World.isWith(none, { _tag: "NotFound" });
    }),
  );
});
