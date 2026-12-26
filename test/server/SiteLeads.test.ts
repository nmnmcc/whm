import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Redacted, Schema } from "effect";

import { Amount } from "#domain/Amount";
import type { CustomerId } from "#domain/Ids";
import type { RegistrarName } from "#domain/Modules";
import { OwnDomainView } from "#domain/OwnDomains";
import type { SiteLead } from "#domain/SiteLeads";
import { HostName } from "#domain/Text";
import type { DomainExtra } from "#domain/Vocabulary";
import { Forward, shortly, valueOf, ZoneRecord } from "#domain/Zone";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Hosted from "#server/Hosted";
import * as Modules from "#server/Modules";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Orders from "#server/Orders";
import * as OwnDomains from "#server/OwnDomains";
import * as Registration from "#server/Registration";

import * as World from "../support/world.ts";

const name = HostName.make("example-shop.com");

// oxlint-disable-next-line effecttsgo/schema-sync -- What tests write here is a record.
const record = Schema.decodeSync(ZoneRecord);
// oxlint-disable-next-line effecttsgo/schema-sync -- What tests write here is a forward.
const forward = Schema.decodeSync(Forward);

/** A customer with a website at example.com, which has mail, at an operator whose registrar can send visitors on. */
const setting = (registrar: RegistrarName = "namecheap") =>
  Effect.gen(function* () {
    yield* Modules.saveRegistrar({
      name: "namecheap",
      enabled: true,
      settings: { apiUser: "ada", apiKey: Redacted.make("key"), account: "", clientIp: "192.0.2.1", sandbox: false },
    });
    yield* operation(Writer.use((writer) => writer.update(tables.tlds).set({ registrar })));
    yield* World.charge({ records: Amount.make(0), forwards: Amount.make(0) });
    const { id: customerId } = yield* World.addCustomer();
    const service = yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
    // The name of the website leads to its server, so its mail is the customer's.
    yield* Hosted.look([HostName.make("example.com")]);
    return { customerId, service };
  });

interface Wanted extends Omit<SiteLead, "serviceId"> {
  readonly extras?: ReadonlyArray<DomainExtra>;
  readonly kind?: "register" | "transfer";
  readonly called?: string;
  readonly autoRenew?: boolean;
}

const placing = (
  customerId: CustomerId,
  serviceId: SiteLead["serviceId"],
  { autoRenew, called = name, extras = ["records", "forwards"], kind = "register", mail, web }: Wanted,
) =>
  World.onAccount(
    customerId,
    Orders.place({
      cart: {
        products: [],
        domains: [World.cartDomain(called, { extras, kind, authCode: "code" })],
        renewals: [],
        renewedServices: [],
        promotion: null,
      },
      registrant: World.registrant,
      gateway: null,
      notes: "",
      referrer: null,
      leadsTo: { serviceId, web, mail },
      ...(autoRenew === undefined ? {} : { autoRenew }),
    }),
  );

/** Only the registrar itself sends anybody on, so its own name servers have to answer for the domain. */
const ofRegistrar = [HostName.make("ns1.registrar.example"), HostName.make("ns2.registrar.example")];

const told = Effect.map(World.knownAt(name), ({ forwards, nameservers, records }) => ({
  nameservers,
  records: Array.map(records, (one) => `${shortly(one)} ${valueOf(one)}`),
  forwards: Array.map(forwards, ({ mailbox, target }) => `${mailbox} ${target}`),
}));

/** Where the page of the domain says that it will go on to. */
const goingOnTo = (customerId: CustomerId) =>
  Effect.gen(function* () {
    const session = World.contactOf(customerId, ["domains", "services"]);
    const view = yield* inquiry(ofAccount(customerId)(OwnDomains.named(session, name)));
    return (yield* Schema.decodeEffect(Schema.toType(OwnDomainView), { onExcessProperty: "error" })(view)).goesOnTo;
  });

const ruleOf = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.map(Effect.flip(effect), (error) => ("rule" in error ? error.rule : error._tag));

const wishes = Database.use(({ read }) => read.query.siteLeads.findMany());

layer(World.layer, { buildPerTest: true })("A domain that is ordered for a website", (test) => {
  test.effect("goes on to it as soon as it is registered, with the mail to each name that the website has", () =>
    Effect.gen(function* () {
      const { customerId, service } = yield* setting();
      const { invoice } = yield* placing(customerId, service.id, { web: "permanent", mail: true });
      assert.deepStrictEqual(yield* goingOnTo(customerId), {
        site: HostName.make("example.com"),
        web: "permanent",
        mail: true,
      });

      yield* World.pay(invoice, "domain");
      yield* World.work;
      assert.deepStrictEqual(yield* told, {
        nameservers: ofRegistrar,
        records: ["URL @ https://example.com/", "URL www https://example.com/"],
        forwards: ["info info@example.com"],
      });
      assert.lengthOf(yield* wishes, 0);
      assert.isNull(yield* goingOnTo(customerId));
    }),
  );

  test.effect("leaves the name servers that it had before a transfer, and what they said of its website and mail", () =>
    Effect.gen(function* () {
      const { customerId, service } = yield* setting();
      const { invoice } = yield* placing(customerId, service.id, { kind: "transfer", web: "temporary", mail: true });
      yield* World.pay(invoice, "domain");
      yield* World.work;
      yield* World.atRegistrar(name, {
        status: "active",
        nameservers: [HostName.make("ns1.elsewhere.example"), HostName.make("ns2.elsewhere.example")],
        records: [
          record({ _tag: "A", host: "@", ttl: 3600, address: "203.0.113.1" }),
          record({ _tag: "A", host: "vpn", ttl: 3600, address: "203.0.113.2" }),
        ],
        forwards: [forward({ mailbox: "info", target: "old@elsewhere.example" })],
      });
      yield* Registration.sync(yield* World.onlyDomain);
      yield* World.work;
      assert.deepStrictEqual(yield* told, {
        nameservers: ofRegistrar,
        records: ["A vpn 203.0.113.2", "URL @ https://example.com/", "URL www https://example.com/"],
        forwards: ["info info@example.com"],
      });
    }),
  );

  test.effect("stays as it is if the website has ended before the domain is there", () =>
    Effect.gen(function* () {
      const { customerId, service } = yield* setting();
      const { invoice } = yield* placing(customerId, service.id, { web: "permanent", mail: true });
      const { services } = tables;
      yield* operation(
        Writer.use((writer) =>
          writer.update(services).set({ status: "terminated" }).where(eq(services.id, service.id)),
        ),
      );
      assert.isNull(yield* goingOnTo(customerId));
      yield* World.pay(invoice, "domain");
      yield* World.work;
      const { forwards, records } = yield* told;
      assert.deepStrictEqual([forwards, records], [[], []]);
      assert.lengthOf(yield* wishes, 0);
    }),
  );

  test.effect("is refused where it could not get there, and is not ordered then", () =>
    Effect.gen(function* () {
      const { customerId, service } = yield* setting();
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      const both = { web: "permanent", mail: true } as const;
      const refusals = yield* Effect.forEach(
        [
          placing(customerId, service.id, { ...both, called: "example.com" }),
          placing(customerId, service.id, { ...both, extras: ["forwards"] }),
          placing(customerId, service.id, { ...both, extras: ["records"] }),
          // Nobody learns whether a website of somebody else is there.
          placing(other, service.id, both),
        ],
        ruleOf,
      );
      assert.deepStrictEqual(refusals, [
        "domain_of_website",
        "domain_extra_missing",
        "domain_extra_missing",
        "service_not_active",
      ]);
      assert.lengthOf(yield* Database.use(({ read }) => read.query.domains.findMany()), 0);
    }),
  );

  test.effect("sends nobody on at a registrar that cannot do that, but passes mail on", () =>
    Effect.gen(function* () {
      const { customerId, service } = yield* setting("namesilo");
      const refused = placing(customerId, service.id, { web: "permanent", mail: true });
      assert.strictEqual(yield* ruleOf(refused), "module_unavailable");
      const { invoice } = yield* placing(customerId, service.id, { web: null, mail: true, extras: ["forwards"] });
      yield* World.pay(invoice, "domain");
      yield* World.work;
      assert.deepStrictEqual((yield* told).forwards, ["info info@example.com"]);
    }),
  );

  test.effect("is only renewed by itself if that was not declined", () =>
    Effect.gen(function* () {
      const { customerId, service } = yield* setting();
      yield* placing(customerId, service.id, { web: "permanent", mail: false, autoRenew: false });
      assert.isFalse((yield* World.onlyDomain).autoRenew);
    }),
  );
});
