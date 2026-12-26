import { assert, describe, it, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, flow, Predicate, Ref } from "effect";

import type { Websites } from "#demo/Internet";
import { type Certificate, type CertificateState, type Leading, stateOf } from "#domain/Hosted";
import type { CustomerId, ProductId } from "#domain/Ids";
import type { Cell } from "#domain/Reports";
import { HostName } from "#domain/Text";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Hosted from "#server/Hosted";
import * as Logs from "#server/Logs";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Reports from "#server/Reports";

import { addAdmin, asAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

/** The server of the world, whose name leads to this address. */
const here = "203.0.113.10";
const trusted = { issuer: "Let's Encrypt", days: 60, problem: null };

const hosting = (customerId: CustomerId, productId: ProductId, domain: string) =>
  World.running(customerId, productId, {
    products: [{ ...World.cartProduct(productId), domain: HostName.make(domain) }],
  });

const elsewhere = (websites: Websites) => World.Outside.use(({ websites: all }) => Ref.set(all, websites));

/** Has the domains of all services looked at, as on each day. */
const looked = Effect.gen(function* () {
  assert.strictEqual(yield* World.dailyWork, 0);
  yield* World.work;
});

/** The first cells of a row of the report of hosted domains. */
const row = (domain: string, leading: Leading, addresses: string, state: CertificateState) => [
  domain,
  "Ada Lovelace",
  "One",
  leading,
  addresses,
  state,
];

/** What a cell holds, and of a record its name. */
const held = (cell: Cell) => {
  if (cell._tag === "Nothing") return null;
  return cell._tag === "Record" ? cell.value.name : cell.value;
};

/** The rule that refuses something, if one does. */
const ruleOf = <A, R>(effect: Effect.Effect<A, { readonly _tag: string }, R>) =>
  Effect.match(effect, {
    onFailure: (error) => (Predicate.hasProperty(error, "rule") ? error.rule : error._tag),
    onSuccess: () => "none",
  });

layer(World.layer, { buildPerTest: true })("Hosted domains", (test) => {
  test.effect("says where the name of each hosted domain leads, and what its website shows", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const stays = yield* hosting(id, product, "stays.example");
      const moved = yield* hosting(id, product, "moved.example");
      const gone = yield* hosting(id, product, "gone.example");
      yield* elsewhere({
        "moved.example": { addresses: ["198.51.100.7", "2001:db8::7"], shows: trusted },
        "gone.example": { addresses: [], shows: null },
      });
      yield* looked;
      const seen = yield* inquiry(Hosted.list({}));
      assert.deepStrictEqual(
        Array.map(seen.entries, ({ addresses, domain, leading }) => [domain, leading, Array.join(addresses, " ")]),
        [
          ["gone.example", "nowhere", ""],
          ["moved.example", "elsewhere", "198.51.100.7 2001:db8::7"],
          ["stays.example", "here", here],
        ],
      );
      const astray = yield* inquiry(Hosted.list({ show: "astray" }));
      assert.deepStrictEqual(
        Array.map(astray.entries, ({ serviceId }) => serviceId),
        [gone.id, moved.id],
      );
      const shown = yield* inquiry(ofAccount(id)(Hosted.ofService(stays.id)));
      assert.strictEqual(shown?.certificate._tag, "Shown");
      const missing = yield* inquiry(Hosted.staffOfService(gone.id));
      assert.deepStrictEqual(missing?.certificate, { _tag: "Missing", reason: "no_address", detail: null });
      const { rows } = yield* inquiry(Reports.view("hosted_domains", {}));
      assert.deepStrictEqual(Array.map(rows, flow(Array.take(6), Array.map(held))), [
        row("gone.example", "nowhere", "", "missing"),
        row("moved.example", "elsewhere", "198.51.100.7 2001:db8::7", "valid"),
        row("stays.example", "here", here, "valid"),
      ]);
    }),
  );

  test.effect("tells no customer an address of the network in which wsctl runs", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const service = yield* hosting(id, product, "inside.example");
      const addresses = ["10.0.0.5", "198.51.100.7", "fd00::5"];
      yield* elsewhere({ "inside.example": { addresses, shows: null } });
      yield* looked;
      const own = yield* inquiry(ofAccount(id)(Hosted.ofService(service.id)));
      assert.deepStrictEqual(own?.addresses, ["198.51.100.7"]);
      // Staff run that network, and see what there is.
      const seen = yield* inquiry(Hosted.staffOfService(service.id));
      assert.deepStrictEqual(seen?.addresses, addresses);
    }),
  );

  test.effect("shows staff the certificates that need care", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* hosting(id, product, "fine.example");
      yield* hosting(id, product, "soon.example");
      yield* hosting(id, product, "selfmade.example");
      yield* elsewhere({
        "soon.example": { addresses: [here], shows: { ...trusted, days: 5 } },
        "selfmade.example": {
          addresses: [here],
          shows: { issuer: "selfmade.example", days: 3650, problem: "DEPTH_ZERO_SELF_SIGNED_CERT" },
        },
      });
      yield* looked;
      const { entries } = yield* inquiry(Hosted.list({ show: "certificates" }));
      const now = yield* DateTime.now;
      assert.deepStrictEqual(
        Array.map(entries, ({ certificate, domain }) => [domain, stateOf(certificate, now)]),
        [
          ["selfmade.example", "invalid"],
          ["soon.example", "expiring"],
        ],
      );
    }),
  );

  test.effect("keeps the records of a service from other customers", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const other = yield* World.addCustomer("Grace Hopper");
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const service = yield* hosting(id, product, "own.example");
      assert.isNull(yield* inquiry(ofAccount(id)(Hosted.ofService(service.id))));
      yield* looked;
      assert.strictEqual(yield* ruleOf(inquiry(ofAccount(other.id)(Hosted.ofService(service.id)))), "NotFound");
      assert.isNotNull(yield* inquiry(ofAccount(id)(Hosted.ofService(service.id))));
    }),
  );

  test.effect("is looked at again when staff ask, once an hour", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* hosting(id, product, "one.example");
      yield* hosting(id, product, "two.example");
      const admin = yield* addAdmin("Grete");
      yield* operation(Hosted.lookAgain).pipe(asAdmin(admin));
      assert.deepStrictEqual(yield* World.waiting, ["look"]);
      assert.strictEqual(yield* ruleOf(operation(Hosted.lookAgain).pipe(asAdmin(admin))), "TooMany");
      const { entries } = yield* inquiry(Logs.activities({ adminId: admin }));
      World.isWith(entries[0]?.activity, { _tag: "HostedLooksOrdered", services: 2 });
    }),
  );

  test.effect("forgets what was seen of services that ended", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const ending = yield* hosting(id, product, "ending.example");
      yield* hosting(id, product, "staying.example");
      yield* looked;
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.services).set({ status: "terminated" }).where(eq(tables.services.id, ending.id)),
        ),
      );
      yield* looked;
      assert.deepStrictEqual(
        Array.map((yield* inquiry(Hosted.list({}))).entries, ({ domain }) => domain),
        ["staying.example"],
      );
    }),
  );

  test.effect("are looked at once, for the hosting and for the registration of a name", () =>
    Effect.gen(function* () {
      const { customer, domain } = yield* World.holding();
      const { id } = customer;
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const service = yield* hosting(id, product, domain.name);
      yield* elsewhere({
        [domain.name]: {
          addresses: ["198.51.100.7"],
          nameservers: ["ns1.example.org", "ns2.example.org"],
          shows: trusted,
        },
      });
      yield* looked;
      const all = yield* Database.use(({ read }) => read.query.looks.findMany({ columns: { name: true } }));
      assert.deepStrictEqual(all, [{ name: domain.name }]);
      const own = ofAccount(id);
      const seen = yield* inquiry(own(Hosted.ofDomain(domain.id)));
      World.isWith(seen ?? {}, {
        leading: "elsewhere",
        nameservers: ["ns1.example.org", "ns2.example.org"],
        certificateState: "valid",
      });
      World.isWith((yield* inquiry(own(Hosted.ofService(service.id)))) ?? {}, { serviceId: service.id, ...seen });
    }),
  );

  test.effect("say of a domain that has no hosting here where it leads, and not whether that is right", () =>
    Effect.gen(function* () {
      const { customer, domain } = yield* World.holding();
      const { id } = customer;
      const other = yield* World.addCustomer("Grace Hopper");
      assert.isNull(yield* inquiry(ofAccount(id)(Hosted.ofDomain(domain.id))));
      yield* looked;
      const seen = yield* inquiry(ofAccount(id)(Hosted.ofDomain(domain.id)));
      World.isWith(seen ?? {}, { leading: null, addresses: [here], certificateState: "valid" });
      assert.deepStrictEqual(yield* inquiry(Hosted.staffOfDomain(domain.id)), seen);
      assert.strictEqual(yield* ruleOf(inquiry(ofAccount(other.id)(Hosted.ofDomain(domain.id)))), "NotFound");
      assert.lengthOf((yield* inquiry(Hosted.list({}))).entries, 0);
    }),
  );

  test.effect("are looked at again when their customer asks, who sees nothing of a domain from before", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const service = yield* hosting(id, yield* World.addProduct({ prices: { monthly: 1000 } }), "moved.example");
      const seen = Effect.map(inquiry(ofAccount(id)(Hosted.ofService(service.id))), (look) => look?.leading ?? null);
      assert.isNull(yield* seen);
      yield* elsewhere({ "moved.example": { addresses: ["198.51.100.7"], shows: trusted } });
      yield* Hosted.lookFor(id, service.id);
      assert.strictEqual(yield* seen, "elsewhere");
      yield* elsewhere({});
      yield* Hosted.lookFor(id, service.id);
      assert.strictEqual(yield* seen, "here");

      const other = yield* World.addCustomer("Mallory");
      assert.strictEqual(yield* ruleOf(Hosted.lookFor(other.id, service.id)), "NotFound");
      yield* World.setRules({ lookAtDomains: false });
      assert.strictEqual(yield* ruleOf(Hosted.lookFor(id, service.id)), "module_unavailable");

      yield* operation(
        Writer.use((writer) => writer.update(tables.services).set({ domain: HostName.make("new.example") })),
      );
      assert.isNull(yield* seen);
    }),
  );

  test.effect("are not looked at while the operator does not want it", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* hosting(id, yield* World.addProduct({ prices: { monthly: 1000 } }), "stays.example");
      yield* World.setRules({ lookAtDomains: false });
      yield* looked;
      assert.lengthOf((yield* inquiry(Hosted.list({}))).entries, 0);
      yield* World.setRules({ lookAtDomains: true });
      yield* looked;
      assert.lengthOf((yield* inquiry(Hosted.list({}))).entries, 1);
    }),
  );

  test.effect("passes over services that are not running", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { order } = yield* World.order(id, { products: [World.cartProduct(product)] });
      assert.strictEqual(order.status, "pending");
      yield* looked;
      assert.lengthOf((yield* inquiry(Hosted.list({}))).entries, 0);
    }),
  );
});

describe("States of certificates", () => {
  const now = DateTime.makeUnsafe("2026-03-01T00:00:00Z");
  const shown = (days: number, problem: string | null = null): Certificate => ({
    _tag: "Shown",
    issuer: "Let's Encrypt",
    validUntil: DateTime.add(now, { days }),
    problem,
  });

  it("follow from the end of their validity and from what the library said", () => {
    assert.strictEqual(stateOf(shown(30), now), "valid");
    assert.strictEqual(stateOf(shown(13), now), "expiring");
    assert.strictEqual(stateOf(shown(0), now), "invalid");
    assert.strictEqual(stateOf(shown(30, "CERT_HAS_EXPIRED"), now), "invalid");
    assert.strictEqual(stateOf({ _tag: "Missing", reason: "failed", detail: "connect ECONNREFUSED" }, now), "missing");
  });
});
