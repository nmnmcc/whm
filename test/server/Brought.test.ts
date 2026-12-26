/** What a plugin brings does what that does which comes with wsctl, and records name nothing that is not there. */
import { assert, layer } from "@effect/vitest";
import { Array, Cause, Context, Effect, Exit, Layer, Option, Redacted, Ref, Schema, String, Struct } from "effect";
import { SqlClient } from "effect/sql";

import { CalendarDate } from "#domain/CalendarDate";
import { FieldKey } from "#domain/CustomFields";
import { OwnAmount } from "#domain/OwnAmount";
import { HostName } from "#domain/Text";
import * as AccessPoint from "#plugin/AccessPoint";
import * as Failure from "#plugin/Failure";
import * as Gateway from "#plugin/Gateway";
import * as Panel from "#plugin/Panel";
import * as Plugin from "#plugin/Plugin";
import * as Registrar from "#plugin/Registrar";
import * as Setting from "#plugin/Setting";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Modules from "#server/Modules";
import { inquiry, operation } from "#server/Operation";
import * as Plugins from "#server/Plugins";
import { bundled } from "#server/plugins/Bundled";
import * as Enrolment from "#server/plugins/Enrolment";
import * as Provisioning from "#server/Provisioning";
import * as Servers from "#server/Servers";
import * as Store from "#server/Store";

import * as World from "../support/world.ts";

/** What the panel and the registrar were told, one after the other. */
class Told extends Context.Service<Told, Ref.Ref<ReadonlyArray<string>>>()("wsctl/test/Told") {}

const member = {
  key: FieldKey.make("member"),
  name: { en: "Membership number" },
  description: { en: "" },
  shape: { _tag: "Line", most: 20, pattern: "[0-9]+" },
  required: "always",
  isChangeable: true,
} as const satisfies Registrar.RegistryField;

const acme = (told: Ref.Ref<ReadonlyArray<string>>) => {
  const say = (line: string) => Ref.update(told, Array.append(line));
  return Plugin.make({
    name: "acme",
    texts: {
      en: {
        about: "Everything at Acme.",
        panels: {
          "acme-panel": {
            label: "Acme Panel",
            about: "The panel of Acme.",
            access: { key: { label: "Token" } },
            settings: { plan: { label: "Plan" } },
          },
        },
        registrars: {
          "acme-names": { label: "Acme Names", about: "The registrar Acme.", settings: { apiKey: { label: "Key" } } },
        },
        gateways: { "acme-pay": { label: "Acme Pay", about: "Money for Acme.", pay: "Pay at Acme", settings: {} } },
        accessPoints: { "acme-post": { label: "Acme Post", about: "The post of Acme.", settings: {} } },
      },
    },
    provides: {
      panels: {
        "acme-panel": Panel.make({
          settings: Schema.Struct({ plan: Setting.Line }),
          access: ["key"],
          port: 8443,
          usernameLength: 16,
          plan: "plan",
          options: ["plan"],
          driver: Effect.succeed({
            test: (server) => say(`test ${server.hostname}`),
            open: (_, { plan }) => ({
              create: ({ domain, username }) =>
                Effect.as(say(`create ${domain} at ${plan}`), { username, data: { number: "7" } }),
              earlier: () => Effect.succeedNone,
              suspend: ({ data }) => say(`suspend ${data["number"]}`),
              unsuspend: ({ data }) => say(`unsuspend ${data["number"]}`),
              terminate: ({ data }) => say(`terminate ${data["number"]}`),
              change: () => Effect.void,
              setPassword: () => Effect.void,
              usage: () => Failure.unsupported("Nobody counts here."),
            }),
          }),
        }),
      },
      registrars: {
        "acme-names": Registrar.make({
          settings: Schema.Struct({ apiKey: Setting.Secret }),
          abilities: [],
          fields: { ".coop": [member] },
          open: () =>
            Effect.succeed({
              isTest: true,
              check: (names) =>
                Effect.succeed(Array.map(names, (name) => ({ name, isAvailable: true, premium: null }))),
              find: (name) =>
                Effect.flatMap(Ref.get(told), (lines) =>
                  Array.some(lines, String.startsWith(`register ${name} `))
                    ? Effect.succeed({
                        status: "active" as const,
                        expiresOn: CalendarDate.make("2026-01-15"),
                        nameservers: [],
                        isLocked: true,
                      })
                    : Failure.refused("Acme has no such domain."),
                ),
              register: ({ fields, name }) =>
                Effect.as(say(`register ${name} for member ${fields[member.key]}`), "active" as const),
              transfer: ({ name }) => say(`transfer ${name}`),
              renew: ({ name }) => say(`renew ${name}`),
              setNameservers: (name) => say(`name servers of ${name}`),
              setLock: (name) => say(`lock of ${name}`),
            }),
        }),
      },
      gateways: {
        "acme-pay": Gateway.make({
          settings: Schema.Struct({}),
          means: "online",
          open: () => Failure.unsupported("Nobody pays here."),
        }),
      },
      accessPoints: {
        "acme-post": AccessPoint.make({
          settings: Schema.Struct({}),
          open: () => Failure.unsupported("Nobody writes here."),
        }),
      },
    },
  });
};

const installed = World.layer.pipe(
  Layer.provide(
    Layer.effect(
      World.Others,
      Effect.map(Told, (told) => [acme(told)]),
    ),
  ),
  Layer.provideMerge(Layer.effect(Told, Ref.make<ReadonlyArray<string>>([]))),
);

const told = Told.use(Ref.get);

const addServer = operation(
  Servers.add({
    name: "Acme",
    hostname: HostName.make("acme.example.net"),
    ip: "192.0.2.7",
    port: null,
    verified: true,
    username: "",
    nameservers: [],
    maxAccounts: null,
    disabled: false,
    groupName: "",
    location: "",
    monthlyCost: OwnAmount.make(0),
    publicName: "",
    checks: [],
    statusUrl: null,
    module: "acme-panel",
    secret: Redacted.make("token"),
  }),
);

/** A service at the panel of the plugin. */
const hosted = Effect.gen(function* () {
  yield* addServer;
  const { id } = yield* World.addCustomer();
  const product = yield* World.addProduct({
    prices: { monthly: 1000 },
    values: { module: "acme-panel", moduleSettings: { plan: "basic" } },
  });
  return yield* World.running(id, product);
});

const cooperative = HostName.make("example.coop");
const cartOf = (answers: Readonly<Record<string, Redacted.Redacted>>) => ({
  products: [],
  domains: [World.cartDomain(cooperative, { answers })],
  renewals: [],
  renewedServices: [],
  promotion: null,
});

const useRegistrar = Effect.gen(function* () {
  yield* Modules.saveRegistrar({ name: "acme-names", enabled: true, settings: { apiKey: Redacted.make("key") } });
  yield* operation(World.addExtension(".coop", { registrar: "acme-names" }));
});

/** A domain at the registrar of the plugin. */
const registered = Effect.gen(function* () {
  yield* useRegistrar;
  const { id } = yield* World.addCustomer();
  const { invoice } = yield* World.order(id, cartOf({ member: Redacted.make("4711") }));
  yield* World.pay(invoice, "domain");
  yield* World.work;
  return yield* World.onlyDomain;
});

/** Migrates as if the plugin was removed. Says why not, if it is refused. */
const without = (...forgotten: ReadonlyArray<string>) =>
  SqlClient.SqlClient.use((sql) => Effect.exit(sql.withTransaction(Enrolment.run(bundled, forgotten)))).pipe(
    Effect.map((exit) => (Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "")),
  );

layer(installed, { buildPerTest: true })("A plugin", (test) => {
  test.effect("brings a panel, on which services are set up", () =>
    Effect.gen(function* () {
      const service = yield* hosted;
      assert.deepStrictEqual(service.moduleData, { number: "7" });
      yield* Provisioning.terminate(service, "asked");
      assert.deepStrictEqual(yield* told, ["create example.com at basic", "terminate 7"]);
      const panels = yield* inquiry(Modules.panelList);
      const panel = Array.findFirst(panels, ({ name }) => name === "acme-panel");
      World.isWith(Option.getOrUndefined(panel), { plugin: "acme", options: ["plan"], lists: false, signsIn: false });
    }),
  );

  test.effect("brings a registrar, whose registries ask what it says", () =>
    Effect.gen(function* () {
      yield* useRegistrar;
      const { id } = yield* World.addCustomer();
      const quote = yield* inquiry(Store.quote(cartOf({}), { language: "en", customerId: id }));
      const asked = Array.flatMap(quote.domains, ({ fields }) => fields);
      assert.deepStrictEqual(Array.map(asked, Struct.pick(["key", "name"])), [
        { key: member.key, name: { en: "Membership number" } },
      ]);
      const wrong = World.order(id, cartOf({ member: Redacted.make("none") }));
      World.isWith(yield* Effect.flip(wrong), { rule: "field_answer", detail: "member" });

      const { invoice } = yield* World.order(id, cartOf({ member: Redacted.make("4711") }));
      yield* World.pay(invoice, "domain");
      yield* World.work;
      assert.deepStrictEqual(yield* told, ["register example.coop for member 4711"]);
      World.isWith(yield* World.onlyDomain, { status: "active", registrar: "acme-names" });
      assert.deepStrictEqual(yield* inquiry(Modules.inTestMode), ["acme-names"]);
      assert.deepStrictEqual(yield* World.failures, []);
    }),
  );

  test.effect("that is switched off sets up nothing new, and what runs at its panel goes on", () =>
    Effect.gen(function* () {
      const service = yield* hosted;
      yield* Plugins.switchTo("acme", false);
      World.isWith(yield* Effect.flip(addServer), { rule: "module_unavailable" });
      yield* Provisioning.suspend(service, { _tag: "Staff", note: "" });
      assert.deepStrictEqual(yield* told, ["create example.com at basic", "suspend 7"]);
    }),
  );
});

layer(installed, { buildPerTest: true })("The database", (test) => {
  test.effect("holds nothing that names a driver which is not there", () =>
    Effect.gen(function* () {
      const nobody = { registrar: "nobody" };
      const refused = yield* Effect.flip(operation(World.addExtension(".nobody", nobody)));
      World.isWith(refused, { rule: "reference_missing" });
      const sql = yield* SqlClient.SqlClient;
      assert.isTrue(Exit.isFailure(yield* Effect.exit(sql`UPDATE servers SET module = 'nobody'`)));
    }),
  );

  test.effect("keeps the drivers of a plugin that is gone until nothing needs them", () =>
    Effect.gen(function* () {
      const service = yield* hosted;
      const domain = yield* registered;
      assert.deepStrictEqual(yield* Enrolment.pending(bundled), [
        "acme/acme-panel",
        "acme/acme-names",
        "acme/acme-pay",
        "acme/acme-post",
      ]);
      const refusal = yield* without();
      assert.include(refusal, "the panel acme-panel of acme (servers that need it: 1, products that need it: 1)");
      assert.include(
        refusal,
        "the registrar acme-names of acme (it is switched on, extensions that need it: 1, domains that need it: 1)",
      );

      yield* Provisioning.terminate(service, "asked");
      if (service.serverId !== null) yield* operation(Servers.remove(service.serverId));
      yield* operation(
        Writer.use((writer) =>
          Effect.all([
            writer.update(tables.products).set({ module: null, moduleSettings: {} }),
            writer.update(tables.tlds).set({ registrar: null }),
            writer.update(tables.domains).set({ status: "transferred_away" }),
          ]),
        ),
      );
      yield* Modules.saveRegistrar({ name: "acme-names", enabled: false, settings: {} });
      assert.include(yield* without(), "the registrar acme-names of acme (domains that it has or had: 1)");
      World.isWith(yield* World.domainNow(domain.id), { registrar: "acme-names", status: "transferred_away" });
      assert.strictEqual(yield* without("acme-names"), "");
      assert.deepStrictEqual(yield* Enrolment.pending(bundled), []);
      World.isWith(yield* World.domainNow(domain.id), { registrar: null, status: "transferred_away" });
    }),
  );

  test.effect("keeps what customers have at a provider that is gone until somebody has it forgotten", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { invoice } = yield* World.order(customerId, {
        products: [World.cartProduct(yield* World.addProduct({ prices: { monthly: 1000 } }))],
        domains: [World.cartDomain(HostName.make("example.com"), {})],
      });
      yield* World.pay(invoice, "before");
      yield* World.addPayMethod(customerId, "mandate", "acme-pay");
      yield* operation(
        Writer.use((writer) =>
          Effect.all([
            writer.insert(tables.ways).values({ gateway: "acme-pay", name: { en: "Acme" }, position: 1 }),
            writer.update(tables.customers).set({ gateway: "acme-pay" }),
            writer.update(tables.services).set({ gateway: "acme-pay" }),
            writer.update(tables.domains).set({ gateway: "acme-pay" }),
            writer.update(tables.invoices).set({ gateway: "acme-pay" }),
            writer
              .insert(tables.deliveries)
              .values({ invoiceId: invoice.id, state: "delivered", accessPoint: "acme-post", reference: "1" }),
          ]),
        ),
      );
      const kept = Database.use(({ read }) =>
        Effect.all({
          payMethods: read.query.payMethods.findMany({ columns: { gateway: true, label: true } }),
          ways: read.query.ways.findMany({ columns: { gateway: true, name: true } }),
          customers: read.query.customers.findMany({ columns: { gateway: true } }),
          services: read.query.services.findMany({ columns: { gateway: true } }),
          domains: read.query.domains.findMany({ columns: { gateway: true } }),
          invoices: read.query.invoices.findMany({ columns: { gateway: true } }),
          deliveries: read.query.deliveries.findMany({ columns: { accessPoint: true, reference: true } }),
        }),
      );
      const before = yield* kept;

      const refusal = yield* without();
      const atProvider = [
        "payment methods that customers keep: 1",
        "settings of how customers see it: 1",
        "customers who chose it: 1",
        "services that are paid with it: 1",
        "domains that are paid with it: 1",
        "invoices that are paid with it: 1",
      ];
      assert.include(refusal, `the payment provider acme-pay of acme (${Array.join(atProvider, ", ")})`);
      assert.include(refusal, "the access point acme-post of acme (documents that were handed to it: 1)");
      assert.include(refusal, "wsctl migrate --forget acme-pay --forget acme-post");
      assert.notInclude(yield* without("acme-pay"), "acme-pay");
      assert.include(yield* without("acme-pay", "acme-post", "stripe"), "stripe");
      assert.deepStrictEqual(yield* kept, before);

      assert.strictEqual(yield* without("acme-pay", "acme-post"), "");
      const nobody = [{ gateway: null }];
      assert.deepStrictEqual(yield* kept, {
        payMethods: [],
        ways: [],
        customers: nobody,
        services: nobody,
        domains: nobody,
        invoices: nobody,
        deliveries: [{ accessPoint: null, reference: "1" }],
      });
    }),
  );

  test.effect("lets no driver go that a record names, whoever forgets to look", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.addPayMethod(id, "mandate", "acme-pay");
      const sql = yield* SqlClient.SqlClient;
      assert.isTrue(Exit.isFailure(yield* Effect.exit(sql`DELETE FROM gateways WHERE name = 'acme-pay'`)));
    }),
  );
});
