import { assert, layer } from "@effect/vitest";
import { Array, Effect, Redacted, Schema, Struct } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import { DomainView } from "#domain/Domains";
import type { CustomerId } from "#domain/Ids";
import { OrderView } from "#domain/Orders";
import { ServiceView, type StaffServiceFilter, StaffServiceView } from "#domain/Services";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Domains from "#server/Domains";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Orders from "#server/Orders";
import * as OwnServices from "#server/OwnServices";
import * as Services from "#server/Services";
import * as Upgrades from "#server/Upgrades";

import * as World from "../support/world.ts";

/** A customer with a running plan and a domain, both from one order. */
const furnished = (name: string, host: string) =>
  Effect.gen(function* () {
    const { id } = yield* World.addCustomer(name);
    const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
    const domain = World.cartDomain(host);
    const { order, invoice } = yield* World.order(id, {
      products: [{ ...World.cartProduct(plan), domain: domain.name }],
      domains: [domain],
    });
    yield* World.pay(invoice, host);
    yield* World.work;
    const { entries } = yield* inquiry(Services.staffList({ orderId: order.id }));
    const service = yield* known(Effect.succeed(entries[0]));
    const registered = yield* known(
      Database.use(({ read }) => read.query.domains.findFirst({ where: { orderId: order.id } })),
    );
    return { id, plan, order, service, domain: registered };
  });

const reading = <A, E, R>(id: CustomerId, effect: Effect.Effect<A, E, R>) => inquiry(ofAccount(id)(effect));

const idsOf = (page: { readonly entries: ReadonlyArray<{ readonly id: string }> }) =>
  Array.map(page.entries, Struct.get("id"));

/** Refuses what has more in it than its schema tells. */
const exact = { onExcessProperty: "error" } as const;

layer(World.layer, { buildPerTest: true })("Services, domains and orders", (test) => {
  test.effect("tell which domains end unless someone does something", () =>
    Effect.gen(function* () {
      const { domain, id } = yield* furnished("Ada", "ada.com");
      const { expiresOn } = yield* reading(id, Domains.view(domain.id));
      const day = yield* known(Effect.succeed(expiresOn ?? undefined));
      const ending = (endsBefore: CalendarDate.CalendarDate) =>
        Effect.map(reading(id, Domains.list({ endsBefore })), idsOf);
      const after = CalendarDate.addDays(day, 1);

      assert.deepStrictEqual(yield* ending(after), []);
      yield* operation(ofAccount(id)(Domains.setAutoRenew(domain.id, false)));
      assert.deepStrictEqual(yield* ending(day), []);
      assert.deepStrictEqual(yield* ending(after), [domain.id]);
      yield* operation(Writer.use((writer) => writer.update(tables.domains).set({ status: "grace" })));
      assert.deepStrictEqual(yield* ending(CalendarDate.addDays(day, -300)), [domain.id]);
    }),
  );

  test.effect("are shown to their customer and to no other", () =>
    Effect.gen(function* () {
      const ada = yield* furnished("Ada", "ada.com");
      const bob = yield* furnished("Bob", "bob.com");

      assert.deepStrictEqual(idsOf(yield* reading(ada.id, OwnServices.list({}))), [ada.service.id]);
      assert.deepStrictEqual(idsOf(yield* reading(ada.id, Domains.list({}))), [ada.domain.id]);
      assert.deepStrictEqual(idsOf(yield* reading(ada.id, Orders.list({}))), [ada.order.id]);

      const refused = yield* Effect.all([
        Effect.flip(reading(ada.id, Services.view(bob.service.id))),
        Effect.flip(reading(ada.id, Domains.view(bob.domain.id))),
        Effect.flip(reading(ada.id, Orders.view(bob.order.id))),
      ]);
      assert.deepStrictEqual(Array.map(refused, Struct.get("_tag")), ["NotFound", "NotFound", "NotFound"]);
    }),
  );

  test.effect("keep what staff write from their customer", () =>
    Effect.gen(function* () {
      const { id, service, domain, order } = yield* furnished("Ada", "ada.com");
      yield* operation(
        Writer.use((writer) =>
          Effect.all([
            writer.update(tables.services).set({ notes: "Late before" }),
            writer.update(tables.domains).set({ notes: "Late before" }),
          ]),
        ),
      );
      const views = {
        service: yield* reading(id, Services.view(service.id)),
        domain: yield* reading(id, Domains.view(domain.id)),
        order: yield* reading(id, Orders.view(order.id)),
      };
      yield* Schema.decodeEffect(Schema.toType(ServiceView), exact)(views.service);
      yield* Schema.decodeEffect(Schema.toType(DomainView), exact)(views.domain);
      yield* Schema.decodeEffect(Schema.toType(OrderView), exact)(views.order);
      World.isWith(views.service, { status: "active", recurring: World.dollars(1000), cancellation: null });
      const atRegistrar = ["nameservers", "lock", "unlock", "authCode", "contacts", "verification", "hosts"];
      assert.deepStrictEqual<ReadonlyArray<string>>(views.domain.actions, atRegistrar);
      World.isWith(views.order, { total: World.dollars(2200), promotion: null });

      const staff = yield* inquiry(Services.staffView(service.id));
      yield* Schema.decodeEffect(Schema.toType(StaffServiceView), exact)(staff);
      World.isWith(staff, { notes: "Late before", hasPassword: true, customer: { id, name: "Ada", group: null } });
    }),
  );

  test.effect("offer what can be done at a panel only where there is one", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const shown = (module: "cpanel" | null) =>
        Effect.gen(function* () {
          const product = yield* World.addProduct({ prices: { monthly: 1000 }, values: { module } });
          return yield* inquiry(Services.staffView((yield* World.running(id, product)).id));
        });
      World.isWith(yield* shown("cpanel"), {
        panel: "cpanel",
        actions: ["suspend", "terminate", "change", "password", "login"],
      });
      World.isWith(yield* shown(null), { panel: null, actions: ["suspend", "terminate"] });
    }),
  );

  test.effect("are found by staff in any script, and in parts", () =>
    Effect.gen(function* () {
      // A registrar that registers names in other scripts.
      yield* operation(World.addExtension(".net", { registrar: "resellerclub" }));
      const ada = yield* furnished("Ada", "xn--bcher-kva.net");
      const bob = yield* furnished("Bob", "bob.com");
      const services = (filter: StaffServiceFilter) => Effect.map(inquiry(Services.staffList(filter)), idsOf);

      assert.deepStrictEqual(yield* services({}), [bob.service.id, ada.service.id]);
      assert.deepStrictEqual(yield* services({ before: bob.service.id }), [ada.service.id]);
      assert.deepStrictEqual(yield* services({ search: "Bücher" }), [ada.service.id]);
      assert.deepStrictEqual(yield* services({ search: bob.service.username }), [bob.service.id]);
      assert.deepStrictEqual(yield* services({ search: "%" }), []);
      assert.deepStrictEqual(yield* services({ customerId: ada.id, status: "suspended" }), []);
      assert.deepStrictEqual(idsOf(yield* inquiry(Domains.staffList({ search: "BÜCHER.net" }))), [ada.domain.id]);
      assert.deepStrictEqual(idsOf(yield* inquiry(Orders.staffList({ search: bob.order.number }))), [bob.order.id]);
    }),
  );

  test.effect("list what waits to be cancelled until it is dismissed", () =>
    Effect.gen(function* () {
      const { id, service } = yield* furnished("Ada", "ada.com");
      yield* World.onAccount(
        id,
        Services.requestCancellation(service.id, { kind: "end_of_period", reason: "Moving", stopDomain: false }),
      );
      const { entries } = yield* inquiry(Services.cancelRequests({}));
      assert.strictEqual(entries.length, 1);
      World.isWith(entries[0], { kind: "end_of_period", reason: "Moving", customer: { id, name: "Ada", group: null } });
      World.isWith(yield* reading(id, Services.view(service.id)), { cancellation: "end_of_period" });

      yield* World.onAccount(id, Services.dismissCancellation(service.id));
      assert.deepStrictEqual((yield* inquiry(Services.cancelRequests({}))).entries, []);
    }),
  );

  test.effect("show a password only with a trace in the log", () =>
    Effect.gen(function* () {
      const { id, service } = yield* furnished("Ada", "ada.com");
      const password = yield* World.onAccount(id, Services.password(service.id));
      assert.isNotEmpty(Redacted.value(password));
      const trace = yield* Database.use(({ read }) =>
        read.query.activities.findFirst({ where: { customerId: id }, orderBy: { id: "desc" } }),
      );
      World.isWith(trace?.activity, { _tag: "ServicePasswordShown", service: "ada.com" });
    }),
  );

  test.effect("list changes with the invoices that pay for them", () =>
    Effect.gen(function* () {
      const { id, plan, service } = yield* furnished("Ada", "ada.com");
      const other = yield* World.addCustomer("Bob");
      const big = yield* World.addProduct({ prices: { monthly: 3000 } });
      yield* World.makeExchangeable(plan, big);
      const invoice = yield* World.onAccount(
        id,
        Upgrades.order(service.id, { productId: big, cycle: "monthly", quantity: 1, choices: [] }),
      );
      const { entries } = yield* reading(id, Upgrades.list({}));
      World.isWith(entries[0], { applied: false, recurring: World.dollars(3000) });
      assert.strictEqual(entries[0]?.invoice?.id, invoice?.id);
      assert.deepStrictEqual((yield* reading(other.id, Upgrades.list({}))).entries, []);
    }),
  );
});
