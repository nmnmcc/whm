import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Formatter, Redacted, type Schema, String } from "effect";

import { CountryCode, HostName } from "#domain/Text";
import { resellerclub } from "#server/modules/registrars/ResellerClub";

import type { Reply } from "../../support/http.ts";
import { failureOf } from "../../support/panels.ts";
import { ada, expiresOn, name, parametersOf, play, registration, transfer } from "../../support/registrars.ts";

const key = "s3cr3t-key";

type Fields = Readonly<Record<string, Schema.Json>>;

const open = (answers: Readonly<Record<string, Reply>>, changed: Fields = {}) =>
  play(
    {
      driver: resellerclub,
      settings: { resellerId: "4242", apiKey: key, customerId: "1001", sandbox: false, ...changed },
      commandOf: ({ url }) => String.replace(/^\/api\/(.*)\.json$/, "$1")(url.pathname),
      usual: ["auth-userid", "api-key"],
    },
    answers,
  );

const told = (body: Schema.Json, status = 200): Reply => ({
  status,
  body: Formatter.formatJson(body),
});

const unknown = told({ status: "ERROR", message: "Website doesn't exist for example.co.uk" }, 500);

const order = {
  orderid: "62000001",
  description: name,
  domainname: name,
  currentstatus: "Active",
  orderstatus: ["transferlock"],
  domainstatus: [],
  creationtime: "1583020800",
  endtime: "1803895200",
  ns1: "NS1.EXAMPLE.NET",
  ns2: "ns2.example.net",
  noOfNameServers: "2",
  domsecret: "Xy9&k#2",
  isprivacyprotected: "false",
  customerid: "1001",
  registrantcontactid: "58471234",
  registrantcontact: { name: "Ada Lovelace", emailaddr: "ada@example.org" },
};

const details = (changed: Fields = {}) => told({ ...order, ...changed });

const action = (status: string, actionstatusdesc: string) =>
  told({
    actiontypedesc: "Registration of example.co.uk for 2 years",
    entityid: "62000001",
    actionstatus: status,
    status,
    eaqid: "472148562",
    description: name,
    actiontype: "AddNewDomain",
    actionstatusdesc,
  });

const done = action("Success", "Completed Successfully");

/** The account has nothing of the domain, and takes contacts. */
const nothing = { "domains/details-by-name": unknown, "contacts/add": told(58471234) };

const lookup = ["domains/details-by-name", { "domain-name": name, options: "All" }] as const;

const contact = {
  "customer-id": "1001",
  type: "Contact",
  name: "Ada Lovelace",
  company: "Analytical Engines Ltd",
  email: "ada@example.org",
  "address-line-1": "12 St James's Square",
  city: "London",
  state: "London",
  country: "GB",
  zipcode: "SW1Y 4JH",
  "phone-cc": "44",
  phone: "2071234567",
};

const ordered = {
  "domain-name": name,
  "customer-id": "1001",
  "reg-contact-id": "58471234",
  "admin-contact-id": "58471234",
  "tech-contact-id": "58471234",
  "billing-contact-id": "58471234",
  "invoice-option": "NoInvoice",
  "purchase-privacy": "true",
  "protect-privacy": "true",
  "auto-renew": "false",
  ns: Array.make("ns1.example.net", "ns2.example.net"),
};

const reasonOf = Effect.fnUntraced(function* (reply: Reply) {
  const { registrar } = yield* open({ "domains/details-by-name": reply });
  const { detail, reason } = yield* failureOf(registrar.find(name));
  assert.notInclude(detail, key);
  return reason;
});

describe("ResellerClub", () => {
  it.effect("asks with the key, over a verified connection", () =>
    Effect.gen(function* () {
      const { received, registrar } = yield* open({ "domains/details-by-name": details() });
      yield* registrar.find(name);
      const [request] = yield* received;
      assert.strictEqual(request?.method, "GET");
      assert.strictEqual(request?.url.host, "httpapi.com");
      assert.isTrue(request?.isVerified);
      assert.deepStrictEqual(request && parametersOf(request), {
        "auth-userid": "4242",
        "api-key": key,
        "domain-name": name,
        options: "All",
      });
    }),
  );

  it.effect("posts what changes something, with nothing in the address, and goes to the sandbox if told to", () =>
    Effect.gen(function* () {
      const { received, registrar } = yield* open(
        { "domains/details-by-name": details(), "domains/modify-ns": done },
        { sandbox: true },
      );
      yield* registrar.setNameservers(name, registration.nameservers);
      const [, request] = yield* received;
      assert.strictEqual(request?.method, "POST");
      assert.strictEqual(request?.url.href, "https://test.httpapi.com/api/domains/modify-ns.json");
      assert.deepStrictEqual(request && parametersOf(request), {
        "auth-userid": "4242",
        "api-key": key,
        "order-id": "62000001",
        ns: ["ns1.example.net", "ns2.example.net"],
      });
    }),
  );

  it.effect("checks the extensions of a label at once and answers in the order of the names", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        "domains/available": told({
          "example.com": { classkey: "domcno", status: "available" },
          "example.co.uk": { classkey: "thirdleveldotuk", status: "regthroughothers" },
          "example.net": { classkey: "dotnet", status: "unknown" },
          "other.io": { classkey: "dotio", status: "available", costHash: { create: "1500.00" } },
        }),
      });
      const [com, uk, io, net] = [
        HostName.make("example.com"),
        HostName.make("example.co.uk"),
        HostName.make("other.io"),
        HostName.make("example.net"),
      ];
      assert.deepStrictEqual(yield* registrar.check([com, uk, io, net, com]), [
        { name: com, isAvailable: true, isPremium: false },
        { name: uk, isAvailable: false, isPremium: false },
        { name: io, isAvailable: true, isPremium: true },
        { name: net, isAvailable: false, isPremium: false },
        { name: com, isAvailable: true, isPremium: false },
      ]);
      assert.deepStrictEqual(yield* calls, [
        ["domains/available", { "domain-name": "example", tlds: ["com", "co.uk", "net"] }],
        ["domains/available", { "domain-name": "other", tlds: "io" }],
      ]);
    }),
  );

  it.effect("registers a domain with a contact of its own", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({ ...nothing, "domains/register": done });
      yield* registrar.register(registration);
      assert.deepStrictEqual(yield* calls, [
        lookup,
        ["contacts/add", contact],
        ["domains/register", { ...ordered, years: "2" }],
      ]);
    }),
  );

  it.effect("takes the nameservers of the customer if there are none", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({
        ...nothing,
        "domains/customer-default-ns": told(["ns1.parked.example", "ns2.parked.example"]),
        "domains/register": done,
      });
      yield* registrar.register({ ...registration, nameservers: [] });
      assert.deepStrictEqual((yield* lastCall)[1]["ns"], ["ns1.parked.example", "ns2.parked.example"]);
    }),
  );

  it.effect("writes names as their owners do, and fills what an address lacks", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({ ...nothing, "domains/register": done });
      yield* registrar.register({
        ...registration,
        registrant: {
          ...ada,
          givenName: "太郎",
          familyName: "山田",
          organization: "",
          address: { ...ada.address, country: CountryCode.make("JP"), area: "13", locality: "", postcode: "" },
        },
      });
      const added = Array.filter(yield* calls, ([command]) => command === "contacts/add");
      const fields = Array.map(added, ([, { name: called, company, state, city, zipcode }]) => ({
        called,
        company,
        state,
        city,
        zipcode,
      }));
      assert.deepStrictEqual(fields, [
        { called: "山田太郎", company: "N/A", state: "Tokyo", city: "Tokyo", zipcode: "00000" },
      ]);
    }),
  );

  it.effect("transfers a domain, with a code or without", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({
        ...nothing,
        "domains/transfer": action("PendingExecution", "Transfer request sent"),
      });
      yield* registrar.transfer(transfer);
      assert.deepStrictEqual(yield* lastCall, ["domains/transfer", { ...ordered, "auth-code": "a&b=c+d" }]);
      yield* registrar.transfer({ ...transfer, authCode: null });
      assert.deepStrictEqual(yield* lastCall, ["domains/transfer", ordered]);
    }),
  );

  it.effect("orders nothing twice and adds no contacts in vain", () =>
    Effect.gen(function* () {
      const owned = yield* open({ "domains/details-by-name": details() });
      yield* owned.registrar.register(registration);
      yield* owned.registrar.transfer(transfer);
      assert.deepStrictEqual(yield* owned.calls, [lookup, lookup]);
      const coming = yield* open({
        "domains/details-by-name": told({
          orderid: 62000001,
          currentstatus: "InActive",
          actiontype: "AddTransferDomain",
          orderstatus: [],
        }),
      });
      yield* coming.registrar.transfer(transfer);
      assert.deepStrictEqual(yield* coming.calls, [lookup]);
      assert.deepStrictEqual(yield* coming.registrar.find(name), {
        status: "pending_transfer",
        expiresOn: null,
        nameservers: [],
        isLocked: null,
      });
    }),
  );

  it.effect("waits for a registration that is not finished", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        "domains/details-by-name": told({ orderid: 1, currentstatus: "InActive", actiontype: "AddNewDomain" }),
      });
      assert.strictEqual((yield* failureOf(registrar.register(registration))).reason, "Unreachable");
      assert.deepStrictEqual(yield* calls, [lookup]);
    }),
  );

  it.effect("says why a domain was not registered", () =>
    Effect.gen(function* () {
      const taken = yield* open({
        ...nothing,
        "domains/register": action("Failed", "Domain is not available for registration"),
      });
      assert.deepStrictEqual(yield* failureOf(taken.registrar.register(registration)), {
        reason: "Refused",
        detail: "Domain is not available for registration",
      });
      const odd = yield* open({
        ...nothing,
        "contacts/add": told({ status: "ERROR", message: "Invalid zipcode" }, 500),
      });
      assert.deepStrictEqual(yield* failureOf(odd.registrar.register(registration)), {
        reason: "Refused",
        detail: "Invalid zipcode",
      });
    }),
  );

  it.effect("renews a domain once", () =>
    Effect.gen(function* () {
      const before = yield* open({ "domains/details-by-name": details(), "domains/renew": done });
      yield* before.registrar.renew(name, 3, expiresOn);
      assert.deepStrictEqual(yield* before.lastCall, [
        "domains/renew",
        {
          "order-id": "62000001",
          years: "3",
          "exp-date": "1803895200",
          "invoice-option": "NoInvoice",
          "auto-renew": "false",
        },
      ]);
      const after = yield* open({ "domains/details-by-name": details({ endtime: 1898589600 }) });
      yield* after.registrar.renew(name, 3, expiresOn);
      assert.deepStrictEqual(yield* after.calls, [lookup]);
    }),
  );

  it.effect("tells what it knows of a domain", () =>
    Effect.gen(function* () {
      const active = yield* open({ "domains/details-by-name": details() });
      assert.deepStrictEqual(yield* active.registrar.find(name), {
        status: "active",
        expiresOn,
        nameservers: registration.nameservers,
        isLocked: true,
      });
      const expired = yield* open({
        "domains/details-by-name": details({
          orderid: 62000001,
          endtime: 1803895200,
          currentstatus: "Pending Delete Restorable",
          orderstatus: [],
          ns2: "",
        }),
      });
      assert.deepStrictEqual(yield* expired.registrar.find(name), {
        status: "expired",
        expiresOn,
        nameservers: [HostName.make("ns1.example.net")],
        isLocked: false,
      });
      const deleted = yield* open({ "domains/details-by-name": details({ currentstatus: "Deleted" }) });
      assert.strictEqual((yield* deleted.registrar.find(name)).status, "cancelled");
    }),
  );

  it.effect("changes the lock only if it is not as wanted", () =>
    Effect.gen(function* () {
      const locked = yield* open({
        "domains/details-by-name": details({ orderstatus: "transferlock" }),
        "domains/disable-theft-protection": done,
      });
      yield* locked.registrar.setLock(name, true);
      assert.deepStrictEqual(yield* locked.calls, [lookup]);
      yield* locked.registrar.setLock(name, false);
      assert.deepStrictEqual(yield* locked.lastCall, ["domains/disable-theft-protection", { "order-id": "62000001" }]);
      const unlocked = yield* open({
        "domains/details-by-name": details({ orderstatus: [] }),
        "domains/enable-theft-protection": done,
      });
      yield* unlocked.registrar.setLock(name, true);
      assert.deepStrictEqual(yield* unlocked.lastCall, ["domains/enable-theft-protection", { "order-id": "62000001" }]);
    }),
  );

  it.effect("tells the code for a transfer to another registrar", () =>
    Effect.gen(function* () {
      const known = yield* open({ "domains/details-by-name": details() });
      const code = yield* known.registrar.authCode(name);
      assert.strictEqual(code && Redacted.value(code), "Xy9&k#2");
      const secretive = yield* open({ "domains/details-by-name": told({ orderid: "1", currentstatus: "Active" }) });
      assert.strictEqual((yield* failureOf(secretive.registrar.authCode(name))).reason, "Refused");
    }),
  );

  it.effect("tells errors that may pass from those that stay", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* reasonOf({ status: 502, body: "<html>Bad Gateway</html>" }), "Unreachable");
      assert.strictEqual(yield* reasonOf(told("abc")), "Unreachable");
      assert.strictEqual(yield* reasonOf(unknown), "Refused");
      assert.strictEqual(
        yield* reasonOf(told({ status: "error", error: "Invalid auth-userid or api-key" })),
        "Refused",
      );
    }),
  );
});
