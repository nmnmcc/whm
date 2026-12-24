import { assert, layer } from "@effect/vitest";
import { Array, Effect, HashMap, Option, Ref, Schema } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { Compared, PlanTakeover } from "#domain/Comparison";
import { Settling, Takeover } from "#domain/Comparison";
import { agree } from "#domain/Discount";
import { Refused } from "#domain/Errors";
import { type CustomerId, type ProductId, type ServerId, ServiceId } from "#domain/Ids";
import { CurrencyCode, Email, HostName } from "#domain/Text";
import * as Comparison from "#server/Comparison";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { first, inquiry, known, operation } from "#server/Operation";
import * as Servers from "#server/Servers";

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
  customerId: null,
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

const summary = ({ agreeing, different, lost, plans, resold, stray }: Compared) => ({
  stray: Array.map(stray, ({ account, address, customer }) => [account.username, address, customer?.name ?? null]),
  plans: Array.map(plans, ({ accounts, name, productId }) => [name, accounts, productId !== null]),
  lost: Array.map(lost, ({ username }) => username),
  different: Array.map(different, ({ differences, username }) => [
    username,
    Array.map(differences, ({ _tag }) => _tag),
  ]),
  agreeing: Array.map(agreeing, ({ username }) => username),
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
        agreeing: ["same", "waits"],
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
      // Nobody was invited. All that is left to do is to count what still differs.
      assert.deepStrictEqual(
        Array.map(yield* Ref.get((yield* World.Outside).waiting), ({ job }) => job._tag),
        ["Compare"],
      );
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

      const settled = yield* Comparison.settle(id, {
        settlements: [
          { _tag: "Here", serviceId: moved, kind: "Domain" },
          { _tag: "Here", serviceId: moved, kind: "Plan" },
          // The server does not say another address, so there is nothing to settle.
          { _tag: "Here", serviceId: moved, kind: "Address" },
          { _tag: "End", serviceId: gone },
        ],
      });
      assert.deepStrictEqual(settled, { here: 3, there: 0 });

      const [ended, corrected] = yield* servicesOf(id);
      World.isWith(ended, { id: gone, status: "terminated", terminatedOn: World.begin });
      World.isWith(corrected, { id: moved, domain: "new.example", productId: gold, status: "active" });
      assert.deepStrictEqual(summary(yield* compare(id)).different, [["moved", ["Status"]]]);
      assert.includeMembers(yield* trail, ["ServiceCorrected", "ServiceLost"]);

      // The list of servers has what is left of the differences.
      yield* World.work;
      World.isWith((yield* inquiry(Servers.view(id))).comparison ?? undefined, { accounts: 1, differences: 1 });
    }),
  );

  test.effect("are told what their services say, where staff want that", () =>
    Effect.gen(function* () {
      const { id } = yield* serverOf;
      const customer = yield* World.addCustomer();
      const starter = yield* World.addProduct({ prices: { monthly: 500 } });
      const runs = yield* addService(customer.id, starter, id, { username: "runs" });
      const stands = yield* addService(customer.id, starter, id, {
        username: "stands",
        status: "suspended",
        suspension: { _tag: "Staff", note: "" },
        suspendedOn: World.begin,
      });
      yield* putAccount("runs", { isSuspended: true });
      yield* putAccount("stands", { package: "starter" });

      const settled = yield* Comparison.settle(id, {
        settlements: [
          { _tag: "There", serviceId: runs, kind: "Plan" },
          { _tag: "There", serviceId: runs, kind: "Status" },
          { _tag: "There", serviceId: stands, kind: "Status" },
        ],
      });
      assert.deepStrictEqual(settled, { here: 0, there: 3 });
      yield* World.work;

      const accounts = yield* Ref.get((yield* World.Outside).accounts);
      World.isWith(HashMap.get(accounts, "runs").pipe(Option.getOrUndefined), {
        package: "starter",
        isSuspended: false,
      });
      World.isWith(HashMap.get(accounts, "stands").pipe(Option.getOrUndefined), { isSuspended: true });
      const [one, other] = yield* servicesOf(id);
      World.isWith(one, { productId: starter, status: "active" });
      World.isWith(other, { status: "suspended" });
      const kinds = Array.flatMap((yield* compare(id)).different, ({ differences }) =>
        Array.map(differences, ({ _tag }) => _tag),
      );
      assert.notIncludeMembers(kinds, ["Plan"]);
      assert.notIncludeMembers(kinds, ["Status"]);
    }),
  );

  test("are settled on one side, and at least one of them", () => {
    const isValid = Schema.is(Settling);
    const serviceId = ServiceId.make("0193b2c4-5d6e-7f80-91a2-b3c4d5e6f708");
    assert.isTrue(isValid({ settlements: [{ _tag: "Here", serviceId, kind: "Plan" }] }));
    assert.isFalse(isValid({ settlements: [] }));
    assert.isFalse(
      isValid({
        settlements: [
          { _tag: "Here", serviceId, kind: "Plan" },
          { _tag: "There", serviceId, kind: "Plan" },
        ],
      }),
    );
  });

  test.effect("become services of the customer whom staff choose, whatever their address is", () =>
    Effect.gen(function* () {
      const { id } = yield* serverOf;
      const grace = yield* World.addCustomer("Grace Hopper");
      const gold = yield* World.addProduct({ prices: { monthly: 900 }, package: "gold" });
      yield* putAccount("anonymous", { domain: null });
      yield* putAccount("other", { email: Email.make("other@example.org") });
      const plans = [plan({ plan: "gold", accounts: ["anonymous", "other"], productId: gold })];
      assert.deepStrictEqual(yield* Comparison.takeOver(id, takeover(plans, { customerId: grace.id })), {
        taken: 2,
        left: [],
      });
      assert.deepStrictEqual(
        Array.map(yield* servicesOf(id), ({ customerId }) => customerId),
        [grace.id, grace.id],
      );
    }),
  );

  test.effect("say what their takeover brings with it, which changes nothing", () =>
    Effect.gen(function* () {
      const { id } = yield* serverOf;
      const gold = yield* World.addProduct({ prices: { monthly: 900 }, package: "gold" });
      yield* putAccount("shop", { email: Email.make("shop@example.org"), since: CalendarDate.make("2024-05-30") });
      yield* putAccount("nobody", { domain: null });
      const accounts = Array.map((yield* compare(id)).stray, ({ account }) => account);
      const foresee = (chosen: ReadonlyArray<string>) =>
        Comparison.foresee(id, {
          ...takeover([plan({ plan: "gold", accounts: chosen, productId: gold })], { invites: true }),
          accounts,
        });

      const [added, renewal, mails, ...rest] = yield* foresee(["shop"]);
      World.isWith(added, { _tag: "Customer", email: "shop@example.org" });
      // It is paid until the 30th, and invoiced two weeks before.
      World.isWith(renewal, { _tag: "Renewal", day: "2025-01-16" });
      assert.strictEqual(renewal?._tag === "Renewal" ? renewal.of.amount : null, 900);
      assert.deepStrictEqual(mails, { _tag: "Mails", count: 1 });
      assert.deepStrictEqual(rest, []);
      assert.strictEqual(yield* ruleOf(foresee(["nobody"])), "address_unknown");

      assert.deepStrictEqual(yield* servicesOf(id), []);
      assert.isUndefined(
        yield* Database.use(({ read }) =>
          read.query.customers.findFirst({ where: { email: Email.make("shop@example.org") } }),
        ),
      );
      // No mail is on its way either.
      assert.deepStrictEqual(yield* Ref.get((yield* World.Outside).waiting), []);
    }),
  );

  test.effect("are compared every night, and the list of servers has how many differ", () =>
    Effect.gen(function* () {
      const { id } = yield* serverOf;
      const starter = yield* World.addProduct({ prices: { monthly: 500 } });
      const customer = yield* World.addCustomer();
      yield* addService(customer.id, starter, id, { username: "gone" });
      yield* addService(customer.id, starter, id, { username: "moved", domain: HostName.make("moved.example") });
      yield* putAccount("moved", { isSuspended: true });
      yield* putAccount("stray");
      const kept = Effect.map(inquiry(Servers.view(id)), ({ comparison }) => comparison);
      assert.isNull(yield* kept);
      yield* World.liveThrough("2025-01-16");
      // The plan and the state of one, the account of another, and the service of a third.
      World.isWith((yield* kept) ?? undefined, { accounts: 2, differences: 4 });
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
