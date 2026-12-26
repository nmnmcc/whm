import { assert, layer } from "@effect/vitest";
import { Array, Effect, Option, Redacted, Ref, Schema, Struct } from "effect";

import { GatewayView, ModuleView } from "#domain/Modules";
import { OwnAmount } from "#domain/OwnAmount";
import { Fingerprint, type ServerInput, type ServerTrial, ServerView } from "#domain/Servers";
import { type Settings as Rules } from "#domain/Settings";
import { CurrencyCode, HostName } from "#domain/Text";
import { Database } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Modules from "#server/Modules";
import { ModuleError } from "#server/modules/ModuleError";
import { inquiry, known, Office, operation } from "#server/Operation";
import * as Payments from "#server/Payments";
import * as Provisioning from "#server/Provisioning";
import { Vault } from "#server/security/Vault";
import * as Servers from "#server/Servers";
import * as Settings from "#server/Settings";

import * as World from "../support/world.ts";

/** Refuses what has more in it than its schema tells, such as a secret. */
const exact = { onExcessProperty: "error" } as const;

const server: ServerInput = {
  name: "Two",
  hostname: HostName.make("two.example.net"),
  ip: "192.0.2.2",
  port: null,
  verified: true,
  username: "root",
  nameservers: [HostName.make("ns1.example.net"), HostName.make("ns2.example.net")],
  maxAccounts: 10,
  disabled: false,
  groupName: "",
  location: "",
  monthlyCost: OwnAmount.make(4500),
  publicName: "",
  checks: [],
  statusUrl: null,
  module: "cpanel",
  secret: Redacted.make("first"),
};

const secretOfServers = Effect.gen(function* () {
  const { read } = yield* Database;
  const stored = yield* read.query.servers.findMany({ where: { name: { in: ["Two", "Three"] } } });
  return yield* Effect.forEach(stored, ({ secret }) =>
    Effect.map(
      Vault.use((vault) => vault.open("server", secret)),
      Redacted.value,
    ),
  );
});

const change = (values: Partial<Rules>) =>
  Effect.gen(function* () {
    const { settings } = yield* Office;
    yield* Settings.save({ ...settings, ...values });
  });

const lastActivity = Database.use(({ read }) => read.query.activities.findFirst({ orderBy: { id: "desc" } })).pipe(
  Effect.map((row) => row?.activity),
);

layer(World.layer, { buildPerTest: true })("Servers", (test) => {
  test.effect("never show their secret, and keep it unless there is a new one", () =>
    Effect.gen(function* () {
      const id = yield* operation(Servers.add(server));
      const view = yield* inquiry(Servers.view(id));
      const { secret: _secret, ...shown } = server;
      assert.deepStrictEqual(yield* Schema.decodeEffect(Schema.toType(ServerView), exact)(view), {
        ...shown,
        id,
        accounts: 0,
        suspended: 0,
        pending: 0,
        fingerprint: null,
        answers: [],
        vitals: null,
        comparison: null,
      });

      const { module: _module, ...edit } = shown;
      yield* operation(Servers.edit(id, { ...edit, name: "Three" }));
      assert.deepStrictEqual(yield* secretOfServers, ["first"]);
      yield* operation(Servers.edit(id, { ...edit, secret: Redacted.make("second") }));
      assert.deepStrictEqual(yield* secretOfServers, ["second"]);
      // Whoever leads wsctl to another machine does not get the secret of this one there.
      const elsewhere = [{ hostname: HostName.make("elsewhere.example") }, { port: 8443 }];
      yield* Effect.forEach(elsewhere, (place) =>
        Effect.gen(function* () {
          const refused = yield* Effect.flip(operation(Servers.edit(id, { ...edit, ...place })));
          World.isWith(refused, { _tag: "Refused", rule: "module_settings_incomplete" });
        }),
      );

      yield* operation(Servers.remove(id));
      assert.strictEqual((yield* Effect.flip(inquiry(Servers.view(id))))._tag, "NotFound");
    }),
  );

  test.effect("trust one certificate only where it is not checked, until it has to be valid again", () =>
    Effect.gen(function* () {
      const certificate = Fingerprint.make(Array.join(Array.replicate("0A", 32), ":"));
      const id = yield* operation(Servers.add(server));
      const refused = yield* Effect.flip(operation(Servers.trust(id, certificate)));
      World.isWith(refused, { _tag: "Refused", rule: "certificate_checked" });

      const { module: _module, secret: _secret, ...edit } = server;
      yield* operation(Servers.edit(id, { ...edit, verified: false }));
      yield* operation(Servers.trust(id, certificate));
      assert.strictEqual((yield* inquiry(Servers.view(id))).fingerprint, certificate);
      assert.deepStrictEqual(yield* lastActivity, {
        _tag: "CertificateTrusted",
        name: "Two",
        fingerprint: certificate,
      });
      yield* operation(Servers.edit(id, { ...edit, verified: false, name: "Three" }));
      assert.strictEqual((yield* inquiry(Servers.view(id))).fingerprint, certificate);

      yield* operation(Servers.edit(id, edit));
      assert.isNull((yield* inquiry(Servers.view(id))).fingerprint);
    }),
  );

  test.effect("say whether wsctl gets in, and if not, whether it was refused or nobody answered", () =>
    Effect.gen(function* () {
      const { trouble } = yield* World.Outside;
      const id = yield* operation(Servers.add(server));
      assert.deepStrictEqual(yield* Provisioning.connection(id), { trouble: null });
      yield* Ref.set(trouble, new ModuleError({ reason: "Unreachable", detail: "It is away." }));
      assert.deepStrictEqual(yield* Provisioning.connection(id), {
        trouble: { reason: "Unreachable", detail: "It is away.", certificate: null },
      });
      yield* Ref.set(trouble, new ModuleError({ reason: "Refused", detail: "Wrong token." }));
      assert.deepStrictEqual(yield* Provisioning.connection(id), {
        trouble: { reason: "Refused", detail: "Wrong token.", certificate: null },
      });
      const certificate = Fingerprint.make(Array.join(Array.replicate("0B", 32), ":"));
      yield* Ref.set(trouble, new ModuleError({ reason: "Unreachable", detail: "Not trusted.", certificate }));
      assert.deepStrictEqual(yield* Provisioning.connection(id), {
        trouble: { reason: "Unreachable", detail: "Not trusted.", certificate },
      });
    }),
  );

  test.effect("are tried before they are added, and learn no secret as long as nobody trusts them", () =>
    Effect.gen(function* () {
      const { knocked, questions, trouble } = yield* World.Outside;
      const access = Struct.pick(server, ["hostname", "module", "port", "secret", "username", "verified"]);
      const tried = Provisioning.tryOut(access);
      const { validCertificate } = World;
      const found = { address: "192.0.2.2", port: 2087, took: 12, certificate: validCertificate, nameservers: [] };
      const nameservers = [HostName.make("ns1.example.net"), HostName.make("ns2.example.net")];
      assert.deepStrictEqual(yield* tried, { ...found, nameservers, trouble: null });
      yield* Ref.set(trouble, new ModuleError({ reason: "Refused", detail: "Wrong token." }));
      assert.deepStrictEqual(yield* tried, { ...found, trouble: { step: "enter", detail: "Wrong token." } });
      yield* Ref.set(trouble, undefined);

      const problem = "DEPTH_ZERO_SELF_SIGNED_CERT";
      const certificate = { ...validCertificate, issuer: "two.example.net", problem };
      yield* Ref.update(knocked, (before) => ({ ...before, certificate }));
      const untrusted: ServerTrial = { ...found, certificate, trouble: { step: "certificate", detail: problem } };
      const asked = yield* Ref.get(questions);
      assert.deepStrictEqual(yield* tried, untrusted);
      assert.deepStrictEqual(yield* Provisioning.tryOut({ ...access, verified: false }), untrusted);
      assert.deepStrictEqual(yield* Ref.get(questions), asked);
      const { fingerprint } = certificate;
      World.isWith(yield* Provisioning.tryOut({ ...access, port: 443, verified: false, fingerprint }), {
        port: 443,
        trouble: null,
      });

      const id = yield* operation(Servers.add({ ...server, verified: false, fingerprint }));
      assert.strictEqual((yield* inquiry(Servers.view(id))).fingerprint, fingerprint);
      assert.deepStrictEqual(yield* lastActivity, { _tag: "CertificateTrusted", name: "Two", fingerprint });
    }),
  );

  test.effect("are opened by a user, except where a key is enough", () =>
    Effect.gen(function* () {
      const { module: _module, secret: _secret, ...edit } = server;
      const plesk = yield* operation(Servers.add({ ...server, module: "plesk" }));
      yield* operation(Servers.edit(plesk, { ...edit, username: "" }));
      yield* operation(Servers.add({ ...server, module: "hetzner", username: "" }));
      const cpanel = yield* operation(Servers.add(server));
      const kept = yield* Effect.flip(operation(Servers.edit(cpanel, { ...edit, username: "" })));
      World.isWith(kept, { _tag: "Refused", rule: "servers_username" });
      const nameless = yield* Effect.flip(operation(Servers.add({ ...server, username: "" })));
      World.isWith(nameless, { _tag: "Refused", rule: "servers_username" });
    }),
  );

  test.effect("of a group take new services by its rule", () =>
    Effect.gen(function* () {
      const shared = { ...server, groupName: "shared" };
      const a = yield* operation(Servers.add({ ...shared, name: "A", maxAccounts: 10 }));
      const b = yield* operation(Servers.add({ ...shared, name: "B", maxAccounts: 2 }));
      const product = yield* World.addProduct({ prices: { monthly: 1000 }, values: { serverGroup: "shared" } });
      const { id: customerId } = yield* World.addCustomer();
      const placed = Effect.map(World.running(customerId, product), ({ serverId }) => serverId);
      const threeMore = Effect.forEach(Array.range(1, 3), () => placed);
      // The emptiest by the share of its limit.
      assert.deepStrictEqual(yield* threeMore, [a, b, a]);
      yield* operation(Servers.saveGroup({ name: "shared", filling: "inTurn" }));
      assert.deepStrictEqual(yield* inquiry(Servers.groups), [{ name: "shared", filling: "inTurn" }]);
      // One after the other, from the first, and B is full after its second.
      assert.deepStrictEqual(yield* threeMore, [a, b, a]);
    }),
  );

  test.effect("sign staff in to their panel where it can, and the log says so", () =>
    Effect.gen(function* () {
      const [one] = yield* inquiry(Servers.list);
      const id = yield* known(Effect.succeed(one?.id));
      assert.strictEqual((yield* Provisioning.enter(id)).href, "https://whm.example/session");
      const entered = yield* lastActivity;
      assert.deepStrictEqual(entered, { _tag: "ServerEntered", serverId: id, name: "One" });
    }),
  );

  test.effect("tell how full they are, and stay while a service is on them", () =>
    Effect.gen(function* () {
      yield* operation(Servers.add(server));
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const service = yield* World.running(id, product);
      const used = yield* known(Effect.succeed(service.serverId ?? undefined));
      const accounts = Array.map(yield* inquiry(Servers.list), (each) => [each.id === used, each.accounts]);
      assert.sameDeepMembers(accounts, [
        [true, 1],
        [false, 0],
      ]);
      World.isWith(yield* Effect.flip(operation(Servers.remove(used))), { rule: "in_use" });

      // What has ended has nothing there any more.
      yield* Provisioning.terminate(service, "asked");
      yield* operation(Servers.remove(used));
      World.isWith(yield* World.serviceNow(service.id), { status: "terminated", serverId: null });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Processors and registrars", (test) => {
  test.effect("are listed without their secrets, also those that were never set up", () =>
    Effect.gen(function* () {
      const gateways = yield* inquiry(Modules.gatewayList);
      yield* Schema.decodeEffect(Schema.toType(Schema.Array(GatewayView)), exact)(gateways);
      assert.deepStrictEqual(
        Array.map(gateways, ({ enabled, name, plugin, secrets, settings }) => ({
          name,
          plugin,
          enabled,
          settings,
          secrets,
        })),
        [
          { name: "banktransfer", plugin: "bank-transfer", enabled: false, settings: null, secrets: [] },
          {
            name: "stripe",
            plugin: "stripe",
            enabled: true,
            settings: { keepMethods: true, publishableKey: "" },
            secrets: ["secretKey", "webhookSecret"],
          },
          { name: "paypal", plugin: "paypal", enabled: false, settings: null, secrets: [] },
          { name: "gocardless", plugin: "gocardless", enabled: false, settings: null, secrets: [] },
          { name: "mollie", plugin: "mollie", enabled: false, settings: null, secrets: [] },
          { name: "authorizenet", plugin: "authorize-net", enabled: false, settings: null, secrets: [] },
          { name: "alipay", plugin: "alipay", enabled: false, settings: null, secrets: [] },
          { name: "alipay-global", plugin: "alipay-global", enabled: false, settings: null, secrets: [] },
          { name: "wechat-pay", plugin: "wechat-pay", enabled: false, settings: null, secrets: [] },
          { name: "wechat-pay-global", plugin: "wechat-pay", enabled: false, settings: null, secrets: [] },
          { name: "unionpay", plugin: "unionpay", enabled: false, settings: null, secrets: [] },
        ],
      );
      const registrars = yield* inquiry(Modules.registrarList);
      yield* Schema.decodeEffect(Schema.toType(Schema.Array(ModuleView)), exact)(registrars);
      World.isWith(registrars[1], { name: "namesilo", settings: { sandbox: false }, secrets: ["apiKey"] });
    }),
  );

  test.effect("keep the secrets that a form leaves out, and need each of them once", () =>
    Effect.gen(function* () {
      const settings = { keepMethods: false, publishableKey: "", secretKey: Redacted.make("sk_new") };
      yield* Payments.saveGateway({ name: "stripe", enabled: false, settings });
      const stored = yield* inquiry(Modules.settingsOf("gateway:stripe"));
      assert.deepStrictEqual(Option.getOrNull(stored), {
        enabled: false,
        settings: { keepMethods: false, publishableKey: "", secretKey: "sk_new", webhookSecret: "whsec" },
      });
      World.isWith(yield* Effect.flip(inquiry(Modules.gateway("stripe"))), { rule: "gateway_disabled" });

      const namecheap = {
        name: "namecheap",
        enabled: true,
        settings: { apiUser: "ada", account: "", clientIp: "192.0.2.1", sandbox: false },
      } as const;
      const refused = yield* Effect.flip(Modules.saveRegistrar(namecheap));
      World.isWith(refused, { rule: "module_settings_incomplete" });
      // A plugin names the settings that are wrong.
      const transfer = Payments.saveGateway({ name: "banktransfer", enabled: true, settings: {} });
      World.isWith(yield* Effect.flip(transfer), {
        rule: "module_settings_incomplete",
        detail: "Account holder, Account number, Bank, BIC and Further instructions",
      });
    }),
  );

  test.effect("are only saved if they work, unless nobody is to use them yet", () =>
    Effect.gen(function* () {
      const { questions, trouble } = yield* World.Outside;
      const given = { name: "stripe", settings: { keepMethods: false, publishableKey: "" } } as const;
      yield* Ref.set(trouble, new ModuleError({ reason: "Refused", detail: "Wrong key." }));
      World.isWith(yield* Effect.flip(Payments.saveGateway({ ...given, enabled: true })), { detail: "Wrong key." });
      const before = yield* inquiry(Modules.settingsOf("gateway:stripe"));
      World.isWith(Option.getOrThrow(before).settings, { keepMethods: true });

      yield* Payments.saveGateway({ ...given, enabled: false });
      const after = yield* inquiry(Modules.settingsOf("gateway:stripe"));
      World.isWith(Option.getOrThrow(after).settings, { keepMethods: false });

      yield* Ref.set(trouble, undefined);
      yield* Payments.saveGateway({ ...given, enabled: true });
      const namesilo = { name: "namesilo", enabled: true, settings: { sandbox: true } } as const;
      yield* Modules.saveRegistrar(namesilo);
      assert.deepStrictEqual(yield* Ref.get(questions), ["trial", "check"]);
    }),
  );

  test.effect("are switched on only if they take a currency that is on offer", () =>
    Effect.gen(function* () {
      const given = { name: "stripe", settings: { keepMethods: true, publishableKey: "" } };
      const inEuros = World.stripeWith({ currencies: [CurrencyCode.make("EUR"), CurrencyCode.make("GBP")] });
      World.isWith(yield* Effect.flip(inEuros(Payments.saveGateway({ ...given, enabled: true }))), {
        rule: "gateway_currencies",
        detail: "EUR, GBP",
      });
      yield* inEuros(Payments.saveGateway({ ...given, enabled: false }));
      const inYen = World.stripeWith({ currencies: [CurrencyCode.make("EUR"), CurrencyCode.make("JPY")] });
      yield* inYen(Payments.saveGateway({ ...given, enabled: true }));
      World.isWith(Option.getOrUndefined(yield* inquiry(Modules.settingsOf("gateway:stripe"))), { enabled: true });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("The rules of the operator", (test) => {
  test.effect("are saved as a whole, and the log names what is different", () =>
    Effect.gen(function* () {
      const invoiceDaysBefore = { months: 7, years: 14, domains: 14 };
      yield* operation(change({ companyName: "Example", invoiceDaysBefore, taxes: true }));
      World.isWith((yield* inquiry(Office)).settings, { companyName: "Example", invoiceDaysBefore, taxes: true });
      assert.deepStrictEqual(yield* lastActivity, {
        _tag: "RecordSaved",
        record: "settings",
        name: "Company name, Invoice renewals and Charge taxes",
      });
    }),
  );

  test.effect("leave no trace if nothing is different", () =>
    Effect.gen(function* () {
      const before = yield* Database.use(({ read }) => read.$count(tables.activities));
      yield* operation(change({}));
      assert.strictEqual(yield* Database.use(({ read }) => read.$count(tables.activities)), before);
    }),
  );
});
