/** What customers and staff do over HTTP in the store, and with orders, services and domains. */
import { NodeHttpServer } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, HashMap, Layer, Redacted, Ref, Schema, String, Struct } from "effect";
import { HttpEffect } from "effect/http";

import { Amount } from "#domain/Amount";
import { customerCookie, staffCookie } from "#domain/api/Access";
import { CalendarDate } from "#domain/CalendarDate";
import { Cart } from "#domain/Cart";
import { DomainEntry } from "#domain/Domains";
import { Refused } from "#domain/Errors";
import { HoldingsRefusals } from "#domain/Holdings";
import type { CustomerId } from "#domain/Ids";
import { Placed, Placement } from "#domain/Orders";
import { Page } from "#domain/Page";
import { InvoiceName } from "#domain/Reference";
import { OwnServiceEntry, OwnServiceView } from "#domain/Services";
import { CartQuote } from "#domain/Store";
import { Email } from "#domain/Text";
import { ChangeQuote, StaffPlans } from "#domain/Upgrades";
import type { ContactPermission } from "#domain/Vocabulary";
import { Database } from "#server/database/Database";
import { Backend } from "#server/http/Backend";
import * as Logs from "#server/Logs";
import { inquiry, known, operation } from "#server/Operation";
import * as Sessions from "#server/Sessions";

import { addAdmin, addMember } from "../support/desk.ts";
import * as World from "../support/world.ts";

const services = Backend.layer.pipe(Layer.provide(NodeHttpServer.layerHttpServices), Layer.provideMerge(World.layer));

const json = Schema.fromJsonString(Schema.Json);

const answerOf = Effect.fnUntraced(function* (path: string, cookie = "", method = "GET", body: Schema.Json = null) {
  const { answer } = yield* Backend;
  const handle = HttpEffect.toWebHandler(answer);
  const context = yield* Effect.context();
  const sent = body === null ? {} : { body: yield* Schema.encodeEffect(json)(body) };
  const request = new Request(new URL(`/api${path}`, "https://my.example.com"), {
    method,
    ...sent,
    headers: { cookie, "sec-fetch-site": "same-origin", "content-type": "application/json" },
  });
  const response = yield* Effect.promise(() => handle(request, context));
  const text = yield* Effect.promise(() => response.text());
  return { status: response.status, body: text === "" ? null : yield* Schema.decodeEffect(json)(text) };
});

/** Sends something that is right, and reads what comes back. */
const read =
  <A, I>(schema: Schema.Codec<A, I>) =>
  (...call: Parameters<typeof answerOf>) =>
    Effect.flatMap(answerOf(...call), ({ body, status }) => {
      assert.strictEqual(status, 200, call[0]);
      return Schema.decodeEffect(Schema.toCodecJson(schema), { onExcessProperty: "error" })(body);
    });

const refusalIn = Schema.decodeUnknownEffect(Schema.toCodecJson(Refused));

const statusOf = (...call: Parameters<typeof answerOf>) => Effect.map(answerOf(...call), ({ status }) => status);

const customer = (id: CustomerId) =>
  Effect.map(
    operation(Effect.flatMap(Effect.orDie(World.ownerOf(id)), (person) => Sessions.begin(person, ["password"]))),
    (token) => `${customerCookie.key}=${Redacted.value(token)}`,
  );

/** Somebody who may do only some things in the account. */
const contact = Effect.fnUntraced(function* (id: CustomerId, permissions: ReadonlyArray<ContactPermission>) {
  const email = Email.make(`kim${permissions.length}@example.org`);
  const { userId } = yield* addMember(id, { name: "Kim", email, rights: World.rightsTo(...permissions) });
  const token = yield* operation(Sessions.begin({ _tag: "User", id: userId }, ["password"]));
  return `${customerCookie.key}=${Redacted.value(token)}`;
});

const staff = Effect.gen(function* () {
  const token = yield* operation(Sessions.begin({ _tag: "Admin", id: yield* addAdmin("Grace") }, ["password"]));
  return `${staffCookie.key}=${Redacted.value(token)}`;
});

const onlyOne = <A>(entries: ReadonlyArray<A>) => {
  assert.lengthOf(entries, 1);
  return known(Effect.succeed(entries[0]));
};

/** A customer who has ordered a plan and a domain in the store, paid for them and got them. */
const served = Effect.gen(function* () {
  const { id } = yield* World.addCustomer();
  const cookie = yield* customer(id);
  const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
  yield* World.addAddon(plan, 200, 0);
  const cart: Cart = {
    products: [World.cartProduct(plan)],
    domains: [World.cartDomain("example.com")],
    renewals: [],
    renewedServices: [],
    promotion: null,
  };
  const quote = yield* read(CartQuote)(
    "/store/quotes?language=en",
    "",
    "POST",
    yield* Schema.encodeEffect(Schema.toCodecJson(Cart))(cart),
  );
  const placement = { cart, registrant: World.registrant, gateway: null, notes: "", referrer: null };
  const placed = yield* read(Placed)(
    "/orders",
    cookie,
    "POST",
    yield* Schema.encodeEffect(Schema.toCodecJson(Placement))(placement),
  );
  const invoice = yield* World.invoiceNow(placed.invoice.id);
  assert.strictEqual(invoice.total, quote.total);
  yield* World.pay(invoice, "order");
  yield* World.work;
  const service = yield* onlyOne((yield* read(Page(OwnServiceEntry))("/services", cookie)).entries);
  const domain = yield* onlyOne((yield* read(Page(DomainEntry))("/domains", cookie)).entries);
  assert.deepStrictEqual([service.status, domain.status], ["active", "active"]);
  return { cookie, plan, placed, service, domain };
});

layer(services, { buildPerTest: true })("The trade over HTTP", (test) => {
  test.effect("shows everybody what is theirs to see", () =>
    Effect.gen(function* () {
      const { cookie, domain, placed, plan, service } = yield* served;
      const look = "language=ja&currency=EUR";
      const everyone = [
        `/store?${look}`,
        `/store/groups/hosting?${look}`,
        `/store/products/plan-1?${look}`,
        `/store/extensions?${look}`,
        `/store/domains?${look}&wanted=https://Bücher.com/`,
      ];
      const own = [
        "/orders",
        `/orders/${placed.id}`,
        `/services/${service.id}`,
        `/sites/${domain.name}`,
        `/services/${service.id}/usage`,
        `/services/${service.id}/plans`,
        `/services/${service.id}/addons`,
        "/orders/summary",
        `/orders?part=done&about=${service.id}&from=2025-01-01`,
        `/account/history?about=${placed.id}`,
        `/domains/${domain.id}`,
        `/domains/${domain.id}/information`,
        "/account/products?part=website",
        "/account/products/summary",
      ];
      const { addon, server } = yield* inquiry(
        Database.use(({ read: { query } }) =>
          Effect.all({
            addon: known(query.products.findFirst({ where: { groupId: { isNull: true } } })),
            server: known(query.servers.findFirst()),
          }),
        ),
      );
      const ofStaff = [
        `/orders?search=${String.slice(0, 5)(placed.number)}`,
        `/orders/${placed.id}`,
        `/services?productId=${plan}&status=active`,
        `/services/${service.id}`,
        `/services/${service.id}/abilities`,
        "/service-places",
        "/service-changes",
        "/service-change-counts",
        "/domains?search=example",
        `/domains/${domain.id}`,
        `/domains/${domain.id}/information`,
        "/catalog-choices",
        "/product-groups",
        "/products",
        `/products/${plan}`,
        `/products/${addon.id}`,
        "/option-groups",
        "/promotions",
        "/extensions",
        "/extensions/.com",
        "/settings",
        "/servers",
        `/servers/${server.id}`,
        "/gateways",
        "/registrars",
        "/currencies",
        "/tax-rules",
      ];
      const admin = yield* staff;
      yield* Effect.forEach(everyone, (path) =>
        Effect.map(statusOf(path), (status) => assert.strictEqual(status, 200, path)),
      );
      yield* Effect.forEach(own, (path) =>
        Effect.map(statusOf(path, cookie), (status) => assert.strictEqual(status, 200, path)),
      );
      yield* Effect.forEach(ofStaff, (path) =>
        Effect.map(statusOf(`/staff${path}`, admin), (status) => assert.strictEqual(status, 200, path)),
      );
      // What staff have read they can save as it is.
      const editable = [`/products/${plan}`, `/products/${addon.id}`, "/extensions/.com", "/settings"];
      yield* Effect.forEach(editable, (path) =>
        Effect.gen(function* () {
          const { body } = yield* answerOf(`/staff${path}`, admin);
          assert.include([200, 204], yield* statusOf(`/staff${path}`, admin, "PUT", body), path);
        }),
      );
    }),
  );

  test.effect("has staff see what a change costs, and make it for the customer", () =>
    Effect.gen(function* () {
      const { plan, service } = yield* served;
      const large = yield* World.addProduct({ prices: { monthly: 3000 } });
      yield* World.makeExchangeable(plan, large);
      const admin = yield* staff;
      const path = `/staff/services/${service.id}`;
      const { plans } = yield* read(StaffPlans)(`${path}/plans`, admin);
      const change = { productId: large, cycle: "monthly", quantity: 1, choices: [], starts: "paid" };
      const quote = yield* read(ChangeQuote)(`${path}/quotes`, admin, "POST", change);
      assert.strictEqual(quote.due.amount, 2000);
      assert.deepStrictEqual(
        Array.map(plans, ({ due, options, product: { id } }) => ({ id, due: due?.amount ?? null, options })),
        [
          { id: plan, due: null, options: [] },
          { id: large, due: Amount.make(2000), options: [] },
        ],
      );
      World.isWith(yield* World.serviceNow(service.id), { productId: plan });
      const invoice = yield* read(InvoiceName)(`${path}/changes`, admin, "POST", change);
      const billed = yield* World.invoiceNow(invoice.id);
      World.isWith(billed, { total: 2000, status: "unpaid" });
      yield* World.pay(billed, "change");
      World.isWith(yield* World.serviceNow(service.id), { productId: large });
    }),
  );

  test.effect("stops the renewal of a domain with its service, if whoever cancels may change domains", () =>
    Effect.gen(function* () {
      const { cookie, domain, service } = yield* served;
      const { customerId } = yield* World.serviceNow(service.id);
      const path = `/services/${service.id}`;
      const renewals = Effect.map(read(OwnServiceView)(path, cookie), ({ cancellation, registration }) => ({
        cancellation: cancellation?.endsOn ?? null,
        id: registration?.id,
        autoRenew: registration?.autoRenew,
      }));
      assert.deepStrictEqual(yield* renewals, { cancellation: null, id: domain.id, autoRenew: true });
      const both = { kind: "end_of_period", reason: "", stopDomain: true };
      assert.strictEqual(
        yield* statusOf(`${path}/cancellation`, yield* contact(customerId, ["services.change"]), "POST", both),
        404,
      );
      assert.deepStrictEqual(yield* renewals, { cancellation: null, id: domain.id, autoRenew: true });
      const other = yield* contact(customerId, ["services.change", "domains.change"]);
      assert.strictEqual(yield* statusOf(`${path}/cancellation`, other, "POST", both), 204);
      assert.deepStrictEqual(yield* renewals, {
        cancellation: CalendarDate.make("2025-02-15"),
        id: domain.id,
        autoRenew: false,
      });
      World.isWith(yield* World.domainNow(domain.id), { autoRenew: false, status: "active" });
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("CancellationReceived"), 1);
    }),
  );

  test.effect("switches whether several products renew themselves, each as if it were alone", () =>
    Effect.gen(function* () {
      const { cookie, domain, service } = yield* served;
      const { customerId } = yield* World.serviceNow(service.id);
      const path = "/account/renewals/automatic";
      const both = { services: [service.id], domains: [domain.id] };
      const isAutomatic = Effect.gen(function* () {
        const { cancellation } = yield* read(OwnServiceView)(`/services/${service.id}`, cookie);
        const { autoRenew } = yield* World.domainNow(domain.id);
        return { service: cancellation === null, domain: autoRenew };
      });
      const off = { ...both, isAutomatic: false };
      const refusals = read(HoldingsRefusals);

      const kim = yield* contact(customerId, ["services", "domains.change"]);
      assert.strictEqual(yield* statusOf(path, kim, "PUT", off), 403);
      const stranger = yield* customer((yield* World.addCustomer("Mallory")).id);
      assert.deepStrictEqual(yield* refusals(path, stranger, "PUT", off), []);
      assert.deepStrictEqual(yield* isAutomatic, { service: true, domain: true });

      assert.deepStrictEqual(yield* refusals(path, cookie, "PUT", off), []);
      assert.deepStrictEqual(yield* isAutomatic, { service: false, domain: false });

      yield* World.setRules({ cancellation: false });
      const kept = yield* refusals(path, cookie, "PUT", { ...both, isAutomatic: true });
      assert.deepStrictEqual(Array.map(kept, Struct.pick(["id", "rule"])), [
        { id: service.id, rule: "cancellation_not_offered" },
      ]);
      assert.deepStrictEqual(yield* isAutomatic, { service: false, domain: true });
    }),
  );

  test.effect("does nothing with what belongs to someone else", () =>
    Effect.gen(function* () {
      const { domain, placed, service } = yield* served;
      const { calls } = yield* World.Outside;
      yield* Ref.set(calls, []);
      const { id } = yield* World.addCustomer("Mallory");
      const cookie = yield* customer(id);
      const tried: ReadonlyArray<readonly [path: string, method: string, body?: Schema.Json]> = [
        [`/orders/${placed.id}`, "GET"],
        [`/services/${service.id}`, "GET"],
        [`/sites/${domain.name}`, "GET"],
        [`/services/${service.id}/looks`, "POST"],
        [`/services/${service.id}/usage`, "GET"],
        [`/services/${service.id}/usage`, "POST"],
        [`/services/${service.id}/usage/file`, "GET"],
        [`/services/${service.id}/sign-ins`, "POST"],
        [`/services/${service.id}/password`, "PUT", { password: "correct horse battery" }],
        [`/services/${service.id}/cancellation`, "POST", { kind: "immediate", reason: "", stopDomain: false }],
        [`/services/${service.id}/plans`, "GET"],
        [`/services/${service.id}/addons`, "GET"],
        [`/domains/${domain.id}`, "GET"],
        [`/domains/${domain.id}/information`, "GET"],
        [`/domains/${domain.id}/nameservers`, "PUT", { nameservers: ["ns1.example.net", "ns2.example.net"] }],
        [`/domains/${domain.id}/lock`, "PUT", { isLocked: false }],
        [`/domains/${domain.id}/auth-code`, "POST"],
        [`/domains/${domain.id}/renewal`, "PUT", { isAutomatic: false }],
      ];
      yield* Effect.forEach(tried, ([path, method, body]) =>
        Effect.map(statusOf(path, cookie, method, body), (status) => assert.strictEqual(status, 404, path)),
      );
      assert.deepStrictEqual(yield* Ref.get(calls), []);
    }),
  );

  test.effect("tells staff what another system says, and customers only that there is trouble", () =>
    Effect.gen(function* () {
      const { cookie, domain } = yield* served;
      const { trouble } = yield* World.Outside;
      yield* Ref.set(trouble, World.unreachable);
      const path = `/domains/${domain.id}/lock`;
      const unlocked = { isLocked: false };
      const told = yield* answerOf(path, cookie, "PUT", unlocked);
      const explained = yield* answerOf(`/staff${path}`, yield* staff, "PUT", unlocked);
      assert.deepStrictEqual([told.status, explained.status], [409, 409]);
      const rule = "module_unreachable";
      const toCustomer = yield* refusalIn(told.body);
      assert.deepStrictEqual([toCustomer.rule, toCustomer.detail], [rule, undefined]);
      const toStaff = yield* refusalIn(explained.body);
      assert.deepStrictEqual([toStaff.rule, toStaff.detail], [rule, "No answer."]);
    }),
  );

  test.effect("keeps for the staff what another system said to a customer who only looked", () =>
    Effect.gen(function* () {
      const { cookie, domain, service } = yield* served;
      const { domains, trouble } = yield* World.Outside;
      const looks = [
        `/domains/${domain.id}/information`,
        `/domains/${domain.id}/contacts`,
        `/services/${service.id}/mail`,
      ];
      const look = Effect.forEach(looks, (path) => statusOf(path, cookie));
      const kept = Effect.flatMap(inquiry(Logs.calls({})), ({ entries }) =>
        Effect.forEach(Array.reverse(Array.take(entries, looks.length)), ({ id }) =>
          Effect.map(inquiry(Logs.callOf(id)), ({ entry }) => `${entry.action} ${entry.response}`),
        ),
      );
      const before = yield* Ref.get(domains);
      yield* Ref.set(domains, HashMap.empty());
      yield* Ref.set(trouble, World.unreachable);
      assert.deepStrictEqual(yield* look, [409, 409, 409]);
      assert.deepStrictEqual(yield* kept, [
        "find Refused: There is no such domain.",
        "get contacts Refused: There is no such domain.",
        "mail Unreachable: No answer.",
      ]);
      // Whoever reads the last call of a system must see that it answers again.
      yield* Ref.set(domains, before);
      yield* Ref.set(trouble, undefined);
      assert.deepStrictEqual(yield* look, [200, 200, 200]);
      assert.deepStrictEqual(yield* kept, ["find ", "get contacts ", "mail "]);
    }),
  );

  test.effect("does not let customers keep other systems busy", () =>
    Effect.gen(function* () {
      const { cookie, domain } = yield* served;
      const ask = statusOf(`/domains/${domain.id}/information`, cookie);
      const answers = yield* Effect.forEach(Array.range(1, 61), () => ask);
      assert.deepStrictEqual(Array.dedupe(Array.take(answers, 60)), [200]);
      assert.strictEqual(answers[60], 429);
    }),
  );

  test.effect("has staff set up, stop and end a service", () =>
    Effect.gen(function* () {
      const { domain, service } = yield* served;
      const { calls } = yield* World.Outside;
      yield* Ref.set(calls, []);
      const admin = yield* staff;
      const work = (path: string, body: Schema.Json) =>
        Effect.map(statusOf(`/staff${path}/work`, admin, "POST", body), (status) => assert.strictEqual(status, 204));
      yield* work(`/services/${service.id}`, { ...World.suspending("Spam") });
      World.isWith(yield* World.serviceNow(service.id), {
        status: "suspended",
        suspension: { _tag: "Staff", note: "Spam" },
      });
      yield* work(`/services/${service.id}`, { _tag: "Unsuspend" });
      yield* work(`/services/${service.id}`, { _tag: "Terminate" });
      assert.strictEqual((yield* World.serviceNow(service.id)).status, "terminated");
      yield* work(`/domains/${domain.id}`, { work: "sync" });
      assert.deepStrictEqual(yield* Ref.get(calls), [
        "suspend example.com",
        "unsuspend example.com",
        "terminate example.com",
      ]);
    }),
  );
});
