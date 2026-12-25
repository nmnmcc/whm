import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Schema, Struct } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, ServiceId } from "#domain/Ids";
import { type Cancellation, OwnServiceEntry, OwnServiceView } from "#domain/Services";
import { HostName } from "#domain/Text";
import type { ContactPermission } from "#domain/Vocabulary";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Endings from "#server/Endings";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as OwnServices from "#server/OwnServices";
import * as Services from "#server/Services";
import * as Upgrades from "#server/Upgrades";

import * as World from "../support/world.ts";

/** Refuses what has more in it than its schema tells. */
const exact = { onExcessProperty: "error" } as const;

const only = (id: CustomerId) =>
  Effect.gen(function* () {
    const { entries } = yield* inquiry(ofAccount(id)(OwnServices.list({})));
    yield* Schema.decodeEffect(Schema.toType(Schema.Array(OwnServiceEntry)), exact)(entries);
    assert.strictEqual(entries.length, 1);
    return yield* Effect.fromNullishOr(entries[0]);
  });

/** What the page of a service tells a contact with these rights. */
const page = (customerId: CustomerId, id: ServiceId, ...permissions: ReadonlyArray<ContactPermission>) =>
  Effect.gen(function* () {
    const session = World.contactOf(customerId, ["services", "billing", ...permissions]);
    const view = yield* inquiry(ofAccount(customerId)(OwnServices.view(session, id)));
    return yield* Schema.decodeEffect(Schema.toType(OwnServiceView), exact)(view);
  });

const cancel = (customerId: CustomerId, id: ServiceId, kind: Cancellation["kind"]) =>
  World.onAccount(customerId, Endings.request(id, { kind, reason: "Too slow", stopDomain: false }));

const validUntil = DateTime.makeUnsafe("2025-04-15T00:00:00Z");

const look = (name: HostName) => ({
  name,
  checkedAt: DateTime.makeUnsafe("2025-01-15T00:00:00Z"),
  addresses: ["192.0.2.10"],
  nameservers: null,
  certificate: { _tag: "Shown", issuer: "An authority", validUntil, problem: null } as const,
  certificateState: "valid" as const,
});

layer(World.layer, { buildPerTest: true })("The services that a customer has", (test) => {
  test.effect("are told with their add-ons, and with what both cost together in each cycle", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const monthly = yield* World.addAddon(product, 300, 0);
      yield* World.running(id, product, {
        products: [{ ...World.cartProduct(product), addons: [{ productId: monthly, quantity: 1 }] }],
      });
      const entry = yield* only(id);
      assert.deepStrictEqual(entry.addons, [{ en: "Backups" }]);
      assert.deepStrictEqual(entry.prices, [{ cycle: "monthly", price: World.dollars(1300) }]);
      World.isWith(entry, { isWebsite: true, cancellation: null });

      yield* World.onAccount(id, Endings.request(entry.id, { kind: "end_of_period", reason: "", stopDomain: false }));
      World.isWith(yield* only(id), { cancellation: { endsOn: "2025-02-15", isOwn: true } });
    }),
  );

  test.effect("say how much space they use, and until when the certificate of their website is valid", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const service = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      World.isWith(yield* only(id), { space: null, certificate: null });

      const tell = (diskMegabytes: number) =>
        World.onAccount(
          id,
          Services.reportUsage(service.id, {
            diskMegabytes,
            diskLimit: 1000,
            trafficMegabytes: null,
            trafficLimit: null,
          }),
        );
      yield* tell(300);
      yield* World.setDay("2025-01-16");
      yield* tell(400);
      World.isWith((yield* only(id)).space ?? undefined, {
        day: "2025-01-16",
        usedMegabytes: 400,
        limitMegabytes: 1000,
      });

      const lookAt = (name: string) =>
        operation(
          Effect.gen(function* () {
            const writer = yield* Writer;
            const domain = HostName.make(name);
            yield* writer.insert(tables.looks).values(look(domain));
            yield* writer.delete(tables.hostedLooks);
            yield* writer.insert(tables.hostedLooks).values({ serviceId: service.id, domain, leading: "here" });
          }),
        );
      yield* lookAt("example.net");
      World.isWith(yield* only(id), { certificate: null });
      yield* lookAt("example.com");
      assert.deepStrictEqual((yield* only(id)).certificate, { state: "valid", validUntil });
    }),
  );

  test.effect("are websites only where they are hosting", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 }, values: { kind: "server" } }));
      World.isWith(yield* only(id), { isWebsite: false });
    }),
  );

  test.effect("say on their page what comes next, and which changes there have been", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const small = yield* World.addProduct({ prices: { monthly: 1000 } });
      const big = yield* World.addProduct({ prices: { monthly: 4000 } });
      yield* World.makeExchangeable(small, big);
      const { id } = yield* World.running(customerId, small);
      World.isWith(yield* page(customerId, id), {
        site: "example.com",
        owed: null,
        changes: [],
        suspendedOn: null,
        deletedOn: null,
        cancellation: null,
        isMetered: false,
      });
      const change = { productId: big, cycle: "monthly", quantity: 1, choices: [] } as const;
      const invoice = yield* Effect.fromNullishOr(yield* World.onAccount(customerId, Upgrades.order(id, change)));
      assert.deepStrictEqual((yield* page(customerId, id)).changes, []);
      yield* World.setDay("2025-01-16");
      yield* World.pay(invoice, "change");
      yield* World.work;
      assert.deepStrictEqual((yield* page(customerId, id)).changes, [
        { on: CalendarDate.make("2025-01-16"), product: { en: "Plan 2" }, quantity: 1, cycle: "monthly" },
      ]);
    }),
  );

  test.effect("say what is owed for them, since when they are suspended for it, and when they are deleted", () =>
    Effect.gen(function* () {
      yield* World.setRules({ suspendAfter: 3, terminateAfter: 10 });
      const { id: customerId } = yield* World.addCustomer();
      const { id } = yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
      yield* World.liveThrough("2025-02-15");
      const [invoice] = yield* World.unpaid(customerId);
      const owed = { id: invoice?.id, dueOn: "2025-02-15", balance: World.dollars(1000), hold: null, isWaived: true };
      const late = yield* page(customerId, id);
      World.isWith(late, { status: "active", suspendedOn: null, deletedOn: null });
      World.isWith(late.owed ?? undefined, owed);
      yield* World.liveThrough("2025-02-18");
      const stopped = yield* page(customerId, id);
      World.isWith(stopped, { status: "suspended", suspendedOn: "2025-02-18", deletedOn: "2025-02-25" });
      World.isWith(stopped.owed ?? undefined, owed);
      // The invoice is for those who see invoices. The others see what becomes of the service.
      const session = World.contactOf(customerId, ["services"]);
      const told = yield* inquiry(ofAccount(customerId)(OwnServices.view(session, id)));
      World.isWith(told, { status: "suspended", suspendedOn: "2025-02-18", deletedOn: "2025-02-25", owed: null });
      World.isWith(told.outlook ?? undefined, { invoice: null, method: null });
      yield* World.liveThrough("2025-02-25");
      World.isWith(yield* World.serviceNow(id), { status: "terminated" });
    }),
  );

  test.effect("say whether their invoice falls with them when they are cancelled", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const domains = Array.map(["one.example", "two.example"], (name) => HostName.make(name));
      const [one, two] = yield* Effect.forEach(domains, (domain) =>
        World.running(customerId, product, { products: [{ ...World.cartProduct(product), domain }] }),
      );
      assert(one !== undefined && two !== undefined);
      yield* World.liveThrough("2025-02-15");
      const [invoice, ...others] = yield* World.unpaid(customerId);
      assert(invoice !== undefined);
      assert.isEmpty(others);
      World.isWith((yield* page(customerId, one.id)).owed ?? undefined, { isWaived: false });

      yield* cancel(customerId, one.id, "end_of_period");
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "unpaid", payable: 1000 });
      const left = yield* page(customerId, one.id);
      assert.isNull(left.owed);
      World.isWith(left.cancellation ?? undefined, { endsOn: "2025-02-15", reason: "Too slow" });

      World.isWith((yield* page(customerId, two.id)).owed ?? undefined, { isWaived: true });
      yield* cancel(customerId, two.id, "end_of_period");
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "cancelled" });
    }),
  );

  test.effect(
    "are found by their domain, the one that goes on before those that ended, and only by their customer",
    () =>
      Effect.gen(function* () {
        const { id: customerId } = yield* World.addCustomer();
        const product = yield* World.addProduct({ prices: { monthly: 1000 } });
        const domain = HostName.make("example.com");
        const siteOf = (id: CustomerId) =>
          Effect.map(
            inquiry(ofAccount(id)(OwnServices.site(World.contactOf(id, ["services"]), domain))),
            Struct.get("id"),
          );
        const { id: first } = yield* World.running(customerId, product);
        const { id: second } = yield* World.running(customerId, product);
        assert.strictEqual(yield* siteOf(customerId), second);
        yield* cancel(customerId, second, "immediate");
        yield* World.work;
        World.isWith(yield* World.serviceNow(second), { status: "cancelled" });
        assert.strictEqual(yield* siteOf(customerId), first);
        assert.strictEqual((yield* page(customerId, first)).site, domain);
        assert.isNull((yield* page(customerId, second)).site);

        const other = yield* World.addCustomer("Mallory");
        World.isWith(yield* Effect.flip(siteOf(other.id)), { _tag: "NotFound" });
        World.isWith(yield* Effect.flip(page(other.id, first)), { _tag: "NotFound" });
      }),
  );
});
