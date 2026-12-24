import { assert, layer } from "@effect/vitest";
import { Array, Effect, HashMap, Ref, Schema } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { Compared, PlanTakeover } from "#domain/Comparison";
import { Takeover } from "#domain/Comparison";
import { agree } from "#domain/Discount";
import { Refused } from "#domain/Errors";
import type { CustomerId, ProductId, ServerId } from "#domain/Ids";
import { CurrencyCode, Email, HostName } from "#domain/Text";
import * as Comparison from "#server/Comparison";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { first, known, operation } from "#server/Operation";

import * as World from "../support/world.ts";

const serverOf = Database.use(({ read }) => known(read.query.servers.findFirst({ columns: { id: true } })));

/** Puts an account on the panel that nobody here asked for. */
const putAccount = (username: string, account: Partial<World.PanelAccount> = {}) =>
  Effect.flatMap(World.Outside, ({ accounts }) =>
    Ref.update(
      accounts,
      HashMap.set(username, {
        domain: `${username}.example`,
        package: "gold",
        quantity: 1,
        options: {},
        password: "",
        isSuspended: false,
        links: [],
        ...account,
      }),
    ),
  );

/** A service of the server, as if it had been set up long ago. */
const addService = (
  customerId: CustomerId,
  productId: ProductId,
  serverId: ServerId,
  values: Partial<typeof tables.services.$inferInsert> = {},
) => {
  const row: typeof tables.services.$inferInsert = {
    customerId,
    productId,
    serverId,
    status: "active",
    cycle: "monthly",
    firstAmount: Amount.zero,
    recurringAmount: agree(Amount.zero),
    anchorDay: 1,
    registeredOn: CalendarDate.make("2024-06-01"),
    nextDue: CalendarDate.make("2025-02-01"),
    nextInvoice: CalendarDate.make("2025-02-01"),
    choices: [],
    ...values,
  };
  return operation(
    Writer.use((writer) =>
      known(first(writer.insert(tables.services).values(row).returning({ id: tables.services.id }))),
    ),
  ).pipe(Effect.map(({ id }) => id));
};

/** What the server, which always answers here, has beside the services. */
const compare = (id: ServerId) =>
  Effect.filterOrFail(Comparison.view(id), (comparison): comparison is Compared => comparison._tag === "Compared");

const plan = (values: Partial<PlanTakeover> & Pick<PlanTakeover, "plan" | "accounts">): PlanTakeover => ({
  productId: null,
  cycle: "monthly",
  price: Amount.Price.make(900),
  ...values,
});

const takeover = (plans: ReadonlyArray<PlanTakeover>, values: Partial<Takeover> = {}): Takeover => ({
  plans,
  groupId: null,
  due: { _tag: "Anniversary" },
  invites: false,
  ...values,
});

const servicesOf = (serverId: ServerId) =>
  Database.use(({ read }) =>
    read.query.services.findMany({
      where: { serverId },
      with: { customer: { columns: { email: true, name: true } }, product: { columns: { name: true, status: true } } },
      orderBy: { username: "asc" },
    }),
  );

const trail = Database.use(({ read }) => read.query.activities.findMany({ orderBy: { id: "asc" } })).pipe(
  Effect.map(Array.map(({ activity }) => activity._tag)),
);

const ruleOf = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.map(Effect.flip(effect), (error) => (Schema.is(Refused)(error) ? error.rule : "other"));

const summary = ({ different, equal, lost, plans, resold, stray }: Compared) => ({
  stray: Array.map(stray, ({ account, address, customer }) => [account.username, address, customer?.name ?? null]),
  plans: Array.map(plans, ({ accounts, name, productId }) => [name, accounts, productId !== null]),
  lost: Array.map(lost, ({ username }) => username),
  different: Array.map(different, ({ differences, username }) => [
    username,
    Array.map(differences, ({ _tag }) => _tag),
  ]),
  equal,
  resold,
});

layer(World.layer, { buildPerTest: true })("The accounts of a server", (test) => {
  test.effect("are those of its services, those that only it has, and those that differ", () =>
    Effect.gen(function* () {
      const { id } = yield* serverOf;
      const customer = yield* World.addCustomer("Grace Hopper", { email: Email.make("grace@example.org") });
      const starter = yield* World.addProduct({ prices: { monthly: 500 } });
      yield* World.addProduct({ prices: { monthly: 900 }, package: "gold" });
      yield* addService(customer.id, starter, id, { username: "same", domain: HostName.make("same.example") });
      yield* addService(customer.id, starter, id, { username: "moved", domain: HostName.make("old.example") });
      yield* addService(customer.id, starter, id, { username: "gone", domain: HostName.make("gone.example") });
      yield* addService(customer.id, starter, id, { username: "waits", status: "pending" });
      yield* addService(customer.id, starter, id, {
        username: "ended",
        status: "terminated",
        terminatedOn: World.begin,
      });
      yield* putAccount("same", { package: "starter" });
      yield* putAccount("moved", { domain: "new.example", isSuspended: true, since: CalendarDate.make("2020-03-04") });
      yield* putAccount("waits", { package: "starter" });
      yield* putAccount("stray", { email: Email.make("grace@example.org") });
      yield* putAccount("other", { package: "" });
      yield* putAccount("resold", { reseller: "agency" });

      assert.deepStrictEqual(summary(yield* compare(id)), {
        stray: [
          ["other", "postmaster@other.example", null],
          ["stray", "grace@example.org", "Grace Hopper"],
        ],
        plans: [
          ["", 1, false],
          ["gold", 1, true],
        ],
        lost: ["gone"],
        different: [["moved", ["Domain", "Plan", "Status", "Since"]]],
        equal: 2,
        resold: 1,
      });
    }),
  );

  test.effect("are told for a service of its own, and never the one that another service has", () =>
    Effect.gen(function* () {
      const { id: serverId } = yield* serverOf;
      const { id } = yield* World.addCustomer();
      const starter = yield* World.addProduct({ prices: { monthly: 500 } });
      const gold = yield* World.addProduct({ prices: { monthly: 900 }, package: "gold" });
      const domain = HostName.make("same.example");
      const same = yield* addService(id, starter, serverId, { username: "same", domain });
      const moved = yield* addService(id, starter, serverId, { username: "moved" });
      const gone = yield* addService(id, starter, serverId, { username: "gone", domain });
      const nowhere = yield* addService(id, starter, serverId, { serverId: null });
      yield* putAccount("same", { package: "starter", domain });
      yield* putAccount("moved", { isSuspended: true });

      World.isWith(yield* Comparison.accountOf(same), {
        _tag: "Found",
        username: "same",
        domain,
        plan: "starter",
        status: "active",
      });
      const found = yield* Comparison.accountOf(moved);
      World.isWith(found, { _tag: "Found", domain: "moved.example", plan: "gold", status: "suspended" });
      assert.strictEqual(found._tag === "Found" ? found.product?.id : null, gold);
      assert.deepStrictEqual(yield* Comparison.accountOf(gone), { _tag: "Missing" });
      assert.deepStrictEqual(yield* Comparison.accountOf(nowhere), { _tag: "Unlisted" });
    }),
  );

  test.effect("become services of the customers with their addresses, or of new ones", () =>
    Effect.gen(function* () {
      const { id } = yield* serverOf;
      const grace = yield* World.addCustomer("Grace Hopper", { email: Email.make("grace@example.org") });
      const gold = yield* World.addProduct({ prices: { monthly: 900, annually: 9000 }, package: "gold" });
      yield* World.setDay("2025-01-15");
      yield* putAccount("grace", { email: Email.make("grace@example.org"), since: CalendarDate.make("2023-05-31") });
      yield* putAccount("nomail", { package: "silver", domain: "shop.example", isSuspended: true });
      yield* putAccount("skipped");

      const result = yield* Comparison.takeOver(
        id,
        takeover([
          plan({ plan: "gold", accounts: ["grace"], productId: gold, cycle: "annually" }),
          plan({ plan: "silver", accounts: ["nomail"], price: Amount.Price.make(400) }),
        ]),
      );
      assert.deepStrictEqual(result, { taken: 2, left: [] });

      const [graces, shop] = yield* servicesOf(id);
      World.isWith(graces, {
        username: "grace",
        customerId: grace.id,
        productId: gold,
        status: "active",
        cycle: "annually",
        recurringAmount: 9000,
        registeredOn: "2023-05-31",
        // The account was paid for a year from the day it was made.
        nextDue: "2025-05-31",
        anchorDay: 31,
      });
      World.isWith(shop, { username: "nomail", status: "suspended", cycle: "monthly", recurringAmount: 400 });
      World.isWith(shop?.customer, { email: "postmaster@shop.example", name: "shop.example" });
      World.isWith(shop?.product ?? undefined, { name: { en: "silver" }, status: "unlisted" });
      assert.deepStrictEqual(summary(yield* compare(id)).stray, [["skipped", "postmaster@skipped.example", null]]);
      assert.includeMembers(yield* trail, ["AccountCreated", "RecordSaved", "ServiceTakenOver"]);
      // Nobody was invited.
      assert.deepStrictEqual(yield* Ref.get((yield* World.Outside).waiting), []);
    }),
  );

  test.effect("become services of whoever pays in another currency too, with a product made from their plan", () =>
    Effect.gen(function* () {
      const { id } = yield* serverOf;
      const email = Email.make("sakura@example.org");
      const sakura = yield* World.addCustomer("Sakura", { email, currency: CurrencyCode.make("JPY") });
      yield* putAccount("sakura", { package: "silver", email });
      const result = yield* Comparison.takeOver(id, takeover([plan({ plan: "silver", accounts: ["sakura"] })]));
      assert.deepStrictEqual(result, { taken: 1, left: [] });
      const [service] = yield* servicesOf(id);
      // A dollar is worth 150 yen, which have no smaller unit.
      World.isWith(service, { customerId: sakura.id, recurringAmount: 1350 });
    }),
  );

  test.effect("stay as they are where something is missing, and say why", () =>
    Effect.gen(function* () {
      const { id } = yield* serverOf;
      // Whoever signs up with the address of an account at a panel does not get it for that.
      yield* putAccount("coveted", { email: Email.make("coveted@example.org") });
      yield* World.addCustomer("Mallory", { email: Email.make("coveted@example.org"), isProven: false });
      assert.deepStrictEqual(summary(yield* compare(id)).stray, [["coveted", "coveted@example.org", null]]);
      yield* putAccount("anonymous", { domain: null });
      yield* putAccount("changed", { package: "silver" });
      yield* putAccount("closed", { email: Email.make("closed@example.org") });
      yield* World.addCustomer("Closed", { email: Email.make("closed@example.org"), status: "closed" });

      const result = yield* Comparison.takeOver(
        id,
        takeover([plan({ plan: "gold", accounts: ["anonymous", "changed", "closed", "coveted", "unknown"] })]),
      );
      assert.deepStrictEqual(result, {
        taken: 0,
        left: [
          { account: "anonymous", rule: "address_unknown" },
          { account: "changed", rule: "reference_missing" },
          { account: "closed.example", rule: "account_closed" },
          { account: "coveted.example", rule: "address_unproven" },
          { account: "unknown", rule: "reference_missing" },
        ],
      });
      assert.deepStrictEqual(yield* servicesOf(id), []);
    }),
  );

  test("are taken over with a product where they have no plan, and at least one of them", () => {
    const isValid = Schema.is(Takeover);
    assert.isTrue(isValid(takeover([plan({ plan: "", accounts: [] }), plan({ plan: "gold", accounts: ["a"] })])));
    assert.isFalse(isValid(takeover([plan({ plan: "", accounts: ["a"] })])));
    assert.isFalse(isValid(takeover([plan({ plan: "gold", accounts: [] })])));
  });

  test.effect("correct services and end those that the server lacks", () =>
    Effect.gen(function* () {
      const { id } = yield* serverOf;
      const customer = yield* World.addCustomer();
      const starter = yield* World.addProduct({ prices: { monthly: 500 } });
      const gold = yield* World.addProduct({ prices: { monthly: 900 }, package: "gold" });
      const moved = yield* addService(customer.id, starter, id, {
        username: "moved",
        domain: HostName.make("old.example"),
      });
      const gone = yield* addService(customer.id, starter, id, { username: "gone" });
      yield* putAccount("moved", { domain: "new.example", isSuspended: true });

      yield* Comparison.correct(id, { corrections: [{ serviceId: moved, kinds: ["Domain", "Plan"] }] });
      yield* Comparison.end(id, { services: [gone] });

      const [ended, corrected] = yield* servicesOf(id);
      World.isWith(ended, { id: gone, status: "terminated", terminatedOn: World.begin });
      World.isWith(corrected, { id: moved, domain: "new.example", productId: gold, status: "active" });
      assert.deepStrictEqual(summary(yield* compare(id)).different, [["moved", ["Status"]]]);
      assert.includeMembers(yield* trail, ["ServiceCorrected", "ServiceLost"]);
    }),
  );

  test.effect("say why a server that does not answer cannot be compared", () =>
    Effect.gen(function* () {
      const { id } = yield* serverOf;
      const { trouble } = yield* World.Outside;
      yield* Ref.set(trouble, World.unreachable);
      assert.deepStrictEqual(yield* Comparison.view(id), {
        _tag: "Unanswered",
        server: { name: "One", module: "cpanel", hostname: HostName.make("one.example.net") },
        trouble: { reason: "Unreachable", detail: "No answer.", certificate: null },
      });
    }),
  );

  test.effect("cannot be read of a panel that does not tell them", () =>
    Effect.gen(function* () {
      yield* World.runningMachine;
      const { read } = yield* Database;
      const { id } = yield* known(read.query.servers.findFirst({ where: { module: "proxmox" } }));
      assert.strictEqual(yield* ruleOf(compare(id)), "module_unavailable");
    }),
  );
});
