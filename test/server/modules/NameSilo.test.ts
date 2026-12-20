import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Formatter, type Schema, String } from "effect";

import { CountryCode, HostName } from "#domain/Text";
import { namesilo } from "#server/modules/registrars/NameSilo";

import type { Reply } from "../../support/http.ts";
import { failureOf } from "../../support/panels.ts";
import { ada, expiresOn, name, parametersOf, play, registration, transfer } from "../../support/registrars.ts";

const key = "s3cr3t-key";

type Fields = Readonly<Record<string, Schema.Json>>;

const open = (answers: Readonly<Record<string, Reply>>, changed: Fields = {}) =>
  play(
    {
      driver: namesilo,
      settings: { apiKey: key, sandbox: false, ...changed },
      commandOf: ({ url }) => String.replace("/api/", "")(url.pathname),
      usual: ["version", "type", "key"],
    },
    answers,
  );

const told = (code: number | string, detail: string, rest: Fields = {}): Reply => ({
  body: Formatter.formatJson({
    request: { operation: "an operation", ip: "192.0.2.1" },
    reply: { code, detail, ...rest },
  }),
});

const ok = (rest: Fields = {}) => told(300, "success", rest);
const notOurs = told(200, "Domain is not active, or does not belong to this user");

/** The account has nothing of the domain. */
const nothing = { getDomainInfo: notOurs, checkTransferStatus: told(266, "No transfer exists for this domain") };

const info = (changed: Fields = {}) =>
  ok({
    created: "2020-03-01",
    expires: "2027-03-01",
    status: "Active",
    locked: "Yes",
    private: "No",
    auto_renew: "No",
    nameservers: [
      { nameserver: "NS2.EXAMPLE.NET", position: "2" },
      { nameserver: "ns1.example.net", position: "1" },
    ],
    contact_ids: { registrant: "1", administrative: "1", technical: "1", billing: "1" },
    ...changed,
  });

const contact = {
  fn: "Ada",
  ln: "Lovelace",
  cp: "Analytical Engines Ltd",
  ad: "12 St James's Square",
  cy: "London",
  st: "London",
  zp: "SW1Y 4JH",
  ct: "GB",
  em: "ada@example.org",
  ph: "+44.2071234567",
};

const ordered = {
  domain: name,
  private: "1",
  auto_renew: "0",
  ns1: "ns1.example.net",
  ns2: "ns2.example.net",
  ...contact,
};

const reasonOf = Effect.fnUntraced(function* (reply: Reply) {
  const { registrar } = yield* open({ domainLock: reply });
  const { detail, reason } = yield* failureOf(registrar.setLock(name, true));
  assert.notInclude(detail, key);
  return reason;
});

describe("NameSilo", () => {
  it.effect("asks for JSON with the key, over a verified connection", () =>
    Effect.gen(function* () {
      const { received, registrar } = yield* open({ domainLock: ok() });
      yield* registrar.setLock(name, true);
      const [request] = yield* received;
      assert.strictEqual(request?.method, "GET");
      assert.strictEqual(request?.url.host, "www.namesilo.com");
      assert.strictEqual(request?.url.pathname, "/api/domainLock");
      assert.isTrue(request?.isVerified);
      assert.deepStrictEqual(request && parametersOf(request), { version: "1", type: "json", key, domain: name });
    }),
  );

  it.effect("goes to the sandbox if it is told to", () =>
    Effect.gen(function* () {
      const { received, registrar } = yield* open({ domainLock: ok() }, { sandbox: true });
      yield* registrar.setLock(name, true);
      const [request] = yield* received;
      assert.strictEqual(request?.url.host, "ote.namesilo.com");
    }),
  );

  it.effect("checks names and answers in their order", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        checkRegisterAvailability: ok({
          available: [
            { domain: "FANCY.IO", price: 1500, renew: 35, premium: 1, duration: 1 },
            { domain: "example.com", price: "8.99", renew: "8.99", premium: "0", duration: "1" },
          ],
          unavailable: { domain: "taken.net" },
          invalid: { domain: "bogus.zz" },
        }),
      });
      const [free, taken, fancy, bogus] = [
        HostName.make("example.com"),
        HostName.make("taken.net"),
        HostName.make("fancy.io"),
        HostName.make("bogus.zz"),
      ];
      assert.deepStrictEqual(yield* registrar.check([free, taken, fancy, bogus]), [
        { name: free, isAvailable: true, isPremium: false },
        { name: taken, isAvailable: false, isPremium: false },
        { name: fancy, isAvailable: true, isPremium: true },
        { name: bogus, isAvailable: false, isPremium: false },
      ]);
      assert.deepStrictEqual(yield* calls, [
        ["checkRegisterAvailability", { domains: "example.com,taken.net,fancy.io,bogus.zz" }],
      ]);
    }),
  );

  it.effect("understands an answer with one available name or with none", () =>
    Effect.gen(function* () {
      const one = yield* open({ checkRegisterAvailability: ok({ available: { domain: name, premium: 0 } }) });
      assert.deepStrictEqual(yield* one.registrar.check([name]), [{ name, isAvailable: true, isPremium: false }]);
      const none = yield* open({ checkRegisterAvailability: ok({ unavailable: { domain: name } }) });
      assert.deepStrictEqual(yield* none.registrar.check([name]), [{ name, isAvailable: false, isPremium: false }]);
    }),
  );

  it.effect("checks no more than two hundred names at once", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({ checkRegisterAvailability: ok() });
      yield* registrar.check(Array.makeBy(401, (index) => HostName.make(`example${index}.com`)));
      assert.strictEqual((yield* calls).length, 3);
    }),
  );

  it.effect("registers a domain", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({ ...nothing, registerDomain: ok({ order_amount: 17.58 }) });
      yield* registrar.register(registration);
      assert.deepStrictEqual(yield* calls, [
        ["getDomainInfo", { domain: name }],
        ["checkTransferStatus", { domain: name }],
        ["registerDomain", { ...ordered, years: "2" }],
      ]);
    }),
  );

  it.effect("leaves no demanded field empty, whatever the registrant's name and address are like", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({ ...nothing, registerDomain: ok() });
      yield* registrar.register({
        ...registration,
        registrant: {
          ...ada,
          familyName: "",
          organization: "",
          address: { ...ada.address, country: CountryCode.make("AE"), area: "", locality: "Dubai", postcode: "" },
        },
      });
      const [, parameters] = yield* lastCall;
      assert.strictEqual(parameters["fn"], "Ada");
      assert.strictEqual(parameters["ln"], "Ada");
      assert.strictEqual(parameters["cy"], "Dubai");
      assert.strictEqual(parameters["st"], "Dubai");
      assert.strictEqual(parameters["zp"], "00000");
      assert.notProperty(parameters, "cp");
      assert.notProperty(parameters, "ad2");
    }),
  );

  it.effect("takes a registration with the nameservers or the contact of the account for done", () =>
    Effect.gen(function* () {
      const nameservers = yield* open({ ...nothing, registerDomain: told(301, "registered, default nameservers") });
      yield* nameservers.registrar.register(registration);
      const contacts = yield* open({ ...nothing, registerDomain: told("302", "registered, default contact") });
      yield* contacts.registrar.register(registration);
    }),
  );

  it.effect("transfers a domain with a code of any signs", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({ ...nothing, transferDomain: ok() });
      yield* registrar.transfer(transfer);
      assert.deepStrictEqual(yield* lastCall, ["transferDomain", { ...ordered, auth: "base64:YSZiPWMrZA==" }]);
      yield* registrar.transfer({ ...transfer, authCode: null });
      assert.deepStrictEqual(yield* lastCall, ["transferDomain", ordered]);
    }),
  );

  it.effect("orders nothing twice", () =>
    Effect.gen(function* () {
      const owned = yield* open({ getDomainInfo: info() });
      yield* owned.registrar.register(registration);
      yield* owned.registrar.transfer(transfer);
      assert.strictEqual((yield* owned.calls).length, 2);
      const coming = yield* open({
        getDomainInfo: notOurs,
        checkTransferStatus: ok({ date: "2026-12-01", status: "Pending at Registry" }),
      });
      yield* coming.registrar.transfer(transfer);
      assert.strictEqual((yield* coming.calls).length, 2);
      assert.strictEqual((yield* coming.registrar.find(name)).status, "pending_transfer");
    }),
  );

  it.effect("orders a transfer again after one that failed", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({
        getDomainInfo: notOurs,
        checkTransferStatus: ok({
          date: "2026-12-01",
          status: "Transfer Rejected",
          message: "The domain is locked at its registrar.",
        }),
        transferDomain: ok(),
      });
      const { reason, status } = yield* registrar.find(name);
      assert.deepStrictEqual([status, reason], ["cancelled", "The domain is locked at its registrar."]);
      yield* registrar.transfer(transfer);
      assert.strictEqual((yield* lastCall)[0], "transferDomain");
    }),
  );

  it.effect("renews a domain once", () =>
    Effect.gen(function* () {
      const before = yield* open({ getDomainInfo: info(), renewDomain: ok({ order_amount: 26.37 }) });
      yield* before.registrar.renew(name, 3, expiresOn);
      assert.deepStrictEqual(yield* before.lastCall, ["renewDomain", { domain: name, years: "3" }]);
      const after = yield* open({ getDomainInfo: info({ expires: "2030-03-01" }) });
      yield* after.registrar.renew(name, 3, expiresOn);
      assert.strictEqual((yield* after.calls).length, 1);
    }),
  );

  it.effect("tells what it knows of a domain", () =>
    Effect.gen(function* () {
      const known = { expiresOn, nameservers: registration.nameservers };
      const active = yield* open({ getDomainInfo: info() });
      assert.deepStrictEqual(yield* active.registrar.find(name), { ...known, status: "active", isLocked: true });
      const expired = yield* open({ getDomainInfo: info({ status: "Expired (grace period)", locked: "No" }) });
      assert.deepStrictEqual(yield* expired.registrar.find(name), { ...known, status: "expired", isLocked: false });
    }),
  );

  it.effect("does not know the domains of others", () =>
    Effect.gen(function* () {
      const { registrar } = yield* open(nothing);
      assert.deepStrictEqual(yield* failureOf(registrar.find(name)), {
        reason: "Refused",
        detail: "Domain is not active, or does not belong to this user (200)",
      });
    }),
  );

  it.effect("changes nameservers and the lock, which may be as wanted already", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        changeNameServers: ok(),
        domainLock: told(252, "Domain is already set to Locked"),
        domainUnlock: told(253, "Domain is already set to Unlocked"),
      });
      yield* registrar.setNameservers(name, registration.nameservers);
      yield* registrar.setLock(name, true);
      yield* registrar.setLock(name, false);
      assert.deepStrictEqual(yield* calls, [
        ["changeNameServers", { domain: name, ns1: "ns1.example.net", ns2: "ns2.example.net" }],
        ["domainLock", { domain: name }],
        ["domainUnlock", { domain: name }],
      ]);
    }),
  );

  it.effect("has the code for a transfer mailed", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({ retrieveAuthCode: ok() });
      assert.isNull(yield* registrar.authCode(name));
      assert.deepStrictEqual(yield* calls, [["retrieveAuthCode", { domain: name }]]);
    }),
  );

  it.effect("tells errors that may pass from those that stay", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* reasonOf(told(201, "Internal system error")), "Unreachable");
      assert.strictEqual(yield* reasonOf({ status: 502, body: "<html>bad gateway</html>" }), "Unreachable");
      assert.strictEqual(yield* reasonOf(told(110, "Invalid API Key")), "Refused");
      assert.strictEqual(yield* reasonOf(told("261", "Domain is not available to register")), "Refused");
    }),
  );
});
