import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Record, type Schema, String } from "effect";

import { HostName } from "#domain/Text";
import { namecheap } from "#server/modules/registrars/Namecheap";

import type { Reply } from "../../support/http.ts";
import { failureOf } from "../../support/panels.ts";
import { expiresOn, name, parametersOf, play, registration, transfer } from "../../support/registrars.ts";

const key = "s3cr3t-key";

const settings = { apiUser: "reseller", apiKey: key, account: "", clientIp: "192.0.2.10", sandbox: false };

const open = (answers: Readonly<Record<string, Reply>>, changed: Readonly<Record<string, Schema.Json>> = {}) =>
  play(
    {
      driver: namecheap,
      settings: { ...settings, ...changed },
      commandOf: (request) => String.replace(/^.*Command=namecheap\.domains\.([\w.]+).*$/, "$1")(request.body),
      usual: ["ApiUser", "ApiKey", "UserName", "ClientIp", "Command"],
    },
    answers,
  );

const ok = (result: string): Reply => ({
  body: `<?xml version="1.0" encoding="utf-8"?>
<ApiResponse Status="OK" xmlns="http://api.namecheap.com/xml.response">
  <Errors />
  <Warnings />
  <RequestedCommand>a command</RequestedCommand>
  <CommandResponse Type="a command">${result}</CommandResponse>
  <Server>PHX01APIEXT01</Server>
  <GMTTimeDifference>--5:00</GMTTimeDifference>
  <ExecutionTime>0.512</ExecutionTime>
</ApiResponse>`,
});

const failed = (...errors: ReadonlyArray<readonly [number: number, text: string]>): Reply => ({
  body: `<?xml version="1.0" encoding="utf-8"?>
<ApiResponse Status="ERROR" xmlns="http://api.namecheap.com/xml.response">
  <Errors>${Array.join(
    Array.map(errors, ([number, text]) => `<Error Number="${number}">${text}</Error>`),
    "\n",
  )}</Errors>
  <Warnings />
  <Server>PHX01APIEXT01</Server>
</ApiResponse>`,
});

const unknown = failed([2019166, "Domain not found"]);
const noTransfers = ok("<TransferGetListResult /><Paging><TotalItems>0</TotalItems></Paging>");
/** The account has nothing of the domain. */
const nothing = { getInfo: unknown, "transfer.getList": noTransfers };

const info = (status: string, expires = "03/01/2027") =>
  ok(`<DomainGetInfoResult Status="${status}" ID="57582" DomainName="example.co.uk" OwnerName="reseller" IsOwner="true" IsPremium="false">
  <DomainDetails><CreatedDate>03/01/2020</CreatedDate><ExpiredDate>${expires}</ExpiredDate><NumYears>0</NumYears></DomainDetails>
  <LockDetails />
  <Whoisguard Enabled="True"><ID>53536</ID><ExpiredDate>09/09/2029</ExpiredDate></Whoisguard>
  <DnsDetails ProviderType="CUSTOM" IsUsingOurDNS="false" HostCount="0">
    <Nameserver>NS1.EXAMPLE.NET</Nameserver>
    <Nameserver>ns2.example.net</Nameserver>
  </DnsDetails>
</DomainGetInfoResult>`);

const locked = ok('<DomainGetRegistrarLockResult Domain="example.co.uk" RegistrarLockStatus="true" />');
const registered = ok(
  '<DomainCreateResult Domain="example.co.uk" Registered="true" ChargedAmount="20.1600" DomainID="9007" OrderID="196074" TransactionID="380716" WhoisguardEnable="true" NonRealTimeDomain="false" />',
);
const renewed = ok(
  '<DomainRenewResult DomainName="example.co.uk" DomainID="151378" Renew="true" OrderID="23569" TransactionID="25080" ChargedAmount="30.0000"><DomainDetails><ExpiredDate>3/1/2029 1:01:07 PM</ExpiredDate><NumYears>0</NumYears></DomainDetails></DomainRenewResult>',
);
const transferred = ok(
  '<DomainTransferCreateResult Domainname="example.co.uk" Transfer="true" TransferID="15" StatusID="-1" OrderID="1234" TransactionID="5678" ChargedAmount="9.98" />',
);

const canceled = "Canceled - Domain is locked";
/** The transfers to the account, the latest first, as their domain and status. */
const transfers = (
  ...all: ReadonlyArray<readonly [domain: string, status: "CANCELLED" | "COMPLETED" | "INPROGRESS"]>
) =>
  ok(
    `<TransferGetListResult>${Array.join(
      Array.map(
        all,
        ([domain, status], index) =>
          `<Transfer ID="${99 - index}" Domainname="${domain}" User="reseller" TransferDate="05/21/2026" OrderID="9002" StatusID="5" Status="${status}" StatusDate="05/22/2026" StatusDescription="${status === "CANCELLED" ? canceled : "Submitted"}" />`,
      ),
      "",
    )}</TransferGetListResult>`,
  );
const underWay = transfers(["my-example.co.uk", "CANCELLED"], [name, "INPROGRESS"]);

const contact = {
  FirstName: "Ada",
  LastName: "Lovelace",
  OrganizationName: "Analytical Engines Ltd",
  Address1: "12 St James's Square",
  City: "London",
  StateProvince: "London",
  PostalCode: "SW1Y 4JH",
  Country: "GB",
  Phone: "+44.2071234567",
  EmailAddress: "ada@example.org",
};
const inEveryRole = Record.fromEntries(
  Array.flatMap(["Registrant", "Tech", "Admin", "AuxBilling"], (role) =>
    Array.map(Record.toEntries(contact), ([field, value]) => [`${role}${field}`, value] as const),
  ),
);

const reasonOf = Effect.fnUntraced(function* (reply: Reply) {
  const { registrar } = yield* open({ setRegistrarLock: reply });
  const { detail, reason } = yield* failureOf(registrar.setLock(name, true));
  assert.notInclude(detail, key);
  return reason;
});

describe("Namecheap", () => {
  it.effect("posts the key to an address without it, over a verified connection", () =>
    Effect.gen(function* () {
      const { received, registrar } = yield* open({ check: ok("") });
      yield* registrar.check([name]);
      const [request] = yield* received;
      assert.strictEqual(request?.method, "POST");
      assert.strictEqual(request?.url.href, "https://api.namecheap.com/xml.response");
      assert.isTrue(request?.isVerified);
      assert.deepStrictEqual(request && parametersOf(request), {
        ApiUser: "reseller",
        ApiKey: key,
        UserName: "reseller",
        ClientIp: "192.0.2.10",
        Command: "namecheap.domains.check",
        DomainList: "example.co.uk",
      });
    }),
  );

  it.effect("acts on another account and in the sandbox if it is told to", () =>
    Effect.gen(function* () {
      const { received, registrar } = yield* open({ check: ok("") }, { account: "customer", sandbox: true });
      yield* registrar.check([name]);
      const [request] = yield* received;
      assert.strictEqual(request?.url.host, "api.sandbox.namecheap.com");
      assert.strictEqual(request && parametersOf(request)["UserName"], "customer");
    }),
  );

  it.effect("checks names and answers in their order", () =>
    Effect.gen(function* () {
      const { registrar } = yield* open({
        check: ok(
          `<DomainCheckResult Domain="fancy.io" Available="true" ErrorNo="0" Description="" IsPremiumName="true" PremiumRegistrationPrice="1500.0000" />
           <DomainCheckResult Domain="TAKEN.net" Available="false" ErrorNo="0" Description="" IsPremiumName="false" PremiumRegistrationPrice="0" />
           <DomainCheckResult Domain="example.com" Available="true" ErrorNo="0" Description="" IsPremiumName="false" PremiumRegistrationPrice="0" />`,
        ),
      });
      const [free, taken, fancy, forgotten] = [
        HostName.make("example.com"),
        HostName.make("taken.net"),
        HostName.make("fancy.io"),
        HostName.make("forgotten.org"),
      ];
      assert.deepStrictEqual(yield* registrar.check([free, taken, fancy, forgotten]), [
        { name: free, isAvailable: true, isPremium: false },
        { name: taken, isAvailable: false, isPremium: false },
        { name: fancy, isAvailable: true, isPremium: true },
        { name: forgotten, isAvailable: false, isPremium: false },
      ]);
    }),
  );

  it.effect("checks no more than fifty names at once", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({ check: ok("") });
      yield* registrar.check(Array.makeBy(120, (index) => HostName.make(`example${index}.com`)));
      assert.strictEqual((yield* calls).length, 3);
    }),
  );

  it.effect("registers a domain with the registrant in every role", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({ ...nothing, create: registered });
      yield* registrar.register(registration);
      assert.deepStrictEqual(yield* calls, [
        ["getInfo", { DomainName: name }],
        ["transfer.getList", { ListType: "ALL", SearchTerm: name, SortBy: "TRANSFERDATE_DESC", PageSize: "100" }],
        [
          "create",
          {
            DomainName: name,
            Years: "2",
            Nameservers: "ns1.example.net,ns2.example.net",
            AddFreeWhoisguard: "yes",
            WGEnabled: "yes",
            ...inEveryRole,
          },
        ],
      ]);
    }),
  );

  it.effect("leaves the nameservers to Namecheap if there are none", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({ ...nothing, create: registered });
      yield* registrar.register({ ...registration, nameservers: [] });
      assert.notProperty((yield* lastCall)[1], "Nameservers");
    }),
  );

  it.effect("registers nothing twice", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({ getInfo: info("Ok"), getRegistrarLock: locked });
      yield* registrar.register(registration);
      yield* registrar.transfer(transfer);
      assert.notIncludeMembers(
        Array.map(yield* calls, ([command]) => command),
        ["create", "transfer.create"],
      );
    }),
  );

  it.effect("says why a domain was not registered", () =>
    Effect.gen(function* () {
      const taken = yield* open({
        ...nothing,
        create: failed([2033409, "Possible error with the order"], [2528166, " Order creation failed "]),
      });
      assert.deepStrictEqual(yield* failureOf(taken.registrar.register(registration)), {
        reason: "Refused",
        detail: "Possible error with the order (2033409); Order creation failed (2528166)",
      });
      const silent = yield* open({
        ...nothing,
        create: ok('<DomainCreateResult Domain="example.co.uk" Registered="false" />'),
      });
      assert.strictEqual((yield* failureOf(silent.registrar.register(registration))).reason, "Refused");
    }),
  );

  it.effect("transfers a domain for one year", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({ ...nothing, "transfer.create": transferred });
      yield* registrar.transfer(transfer);
      assert.deepStrictEqual(yield* lastCall, [
        "transfer.create",
        { DomainName: name, Years: "1", EPPCode: "a&b=c+d", AddFreeWhoisguard: "yes", WGenable: "yes" },
      ]);
    }),
  );

  it.effect("transfers a domain without a code if the registry does without", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({ ...nothing, "transfer.create": transferred });
      yield* registrar.transfer({ ...transfer, authCode: null });
      assert.notProperty((yield* lastCall)[1], "EPPCode");
    }),
  );

  it.effect("orders no transfer that is on its way", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({ getInfo: unknown, "transfer.getList": underWay });
      yield* registrar.transfer(transfer);
      assert.strictEqual((yield* calls).length, 2);
      assert.deepStrictEqual(yield* registrar.find(name), {
        status: "pending_transfer",
        expiresOn: null,
        nameservers: [],
        isLocked: null,
      });
    }),
  );

  it.effect("knows why a transfer came to nothing, unless a later one is on its way, and orders it again", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        getInfo: unknown,
        "transfer.getList": transfers([name, "CANCELLED"], [name, "INPROGRESS"]),
        "transfer.create": transferred,
      });
      const { reason, status } = yield* registrar.find(name);
      assert.deepStrictEqual([status, reason], ["cancelled", canceled]);
      yield* registrar.transfer(transfer);
      assert.strictEqual(Array.length(yield* calls), 5);

      const again = yield* open({
        getInfo: unknown,
        "transfer.getList": transfers([name, "INPROGRESS"], [name, "CANCELLED"]),
      });
      assert.strictEqual((yield* again.registrar.find(name)).status, "pending_transfer");
      const over = yield* open({ getInfo: unknown, "transfer.getList": transfers([name, "COMPLETED"]) });
      assert.strictEqual((yield* failureOf(over.registrar.find(name))).reason, "Refused");
    }),
  );

  it.effect("says why a domain was not transferred", () =>
    Effect.gen(function* () {
      const { registrar } = yield* open({
        ...nothing,
        "transfer.create": ok(
          '<DomainTransferCreateResult DomainName="example.co.uk" Transfer="false" StatusDescription="Domain is locked" />',
        ),
      });
      assert.deepStrictEqual(yield* failureOf(registrar.transfer(transfer)), {
        reason: "Refused",
        detail: "Domain is locked",
      });
    }),
  );

  it.effect("renews a domain once", () =>
    Effect.gen(function* () {
      const before = yield* open({ getInfo: info("Ok"), renew: renewed });
      yield* before.registrar.renew(name, 2, expiresOn);
      assert.deepStrictEqual(yield* before.lastCall, ["renew", { DomainName: name, Years: "2" }]);
      const after = yield* open({ getInfo: info("Ok", "02/28/2029") });
      yield* after.registrar.renew(name, 2, expiresOn);
      assert.strictEqual((yield* after.calls).length, 1);
    }),
  );

  it.effect("tells what it knows of a domain", () =>
    Effect.gen(function* () {
      const known = { expiresOn, nameservers: registration.nameservers };
      const active = yield* open({ getInfo: info("Ok"), getRegistrarLock: locked });
      assert.deepStrictEqual(yield* active.registrar.find(name), { ...known, status: "active", isLocked: true });
      const expired = yield* open({ getInfo: info("Expired"), getRegistrarLock: unknown });
      assert.deepStrictEqual(yield* expired.registrar.find(name), { ...known, status: "expired", isLocked: null });
    }),
  );

  it.effect("does not know the domains of others", () =>
    Effect.gen(function* () {
      const { registrar } = yield* open(nothing);
      assert.deepStrictEqual(yield* failureOf(registrar.find(name)), {
        reason: "Refused",
        detail: "Domain not found (2019166)",
      });
    }),
  );

  it.effect("changes nameservers and the lock", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        "dns.setCustom": ok('<DomainDNSSetCustomResult Domain="example.co.uk" Updated="true" />'),
        setRegistrarLock: ok('<DomainSetRegistrarLockResult Domain="example.co.uk" IsSuccess="True" />'),
      });
      yield* registrar.setNameservers(name, registration.nameservers);
      yield* registrar.setLock(name, true);
      yield* registrar.setLock(name, false);
      assert.deepStrictEqual(yield* calls, [
        ["dns.setCustom", { SLD: "example", TLD: "co.uk", Nameservers: "ns1.example.net,ns2.example.net" }],
        ["setRegistrarLock", { DomainName: name, LockAction: "LOCK" }],
        ["setRegistrarLock", { DomainName: name, LockAction: "UNLOCK" }],
      ]);
    }),
  );

  it.effect("does not take a missing confirmation for success", () =>
    Effect.gen(function* () {
      const { registrar } = yield* open({
        setRegistrarLock: ok('<DomainSetRegistrarLockResult Domain="example.co.uk" IsSuccess="false" />'),
        "dns.setCustom": ok(""),
      });
      assert.strictEqual((yield* failureOf(registrar.setLock(name, true))).reason, "Refused");
      assert.strictEqual(
        (yield* failureOf(registrar.setNameservers(name, registration.nameservers))).reason,
        "Unreachable",
      );
    }),
  );

  it.effect("gives no code for a transfer to another registrar", () =>
    Effect.gen(function* () {
      const { registrar } = yield* open({});
      assert.strictEqual((yield* failureOf(registrar.authCode(name))).reason, "Unsupported");
    }),
  );

  it.effect("tells errors that may pass from those that stay", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* reasonOf(failed([5050900, "Unhandled exceptions"])), "Unreachable");
      assert.strictEqual(yield* reasonOf({ status: 405, body: "<html>Too many requests</html>" }), "Unreachable");
      assert.strictEqual(yield* reasonOf({ status: 503, body: "Service Unavailable" }), "Unreachable");
      assert.strictEqual(yield* reasonOf(failed([1011102, "API Key is invalid"])), "Refused");
    }),
  );

  it.effect("refuses settings that are incomplete", () =>
    Effect.gen(function* () {
      const { detail, reason } = yield* failureOf(open({}, { clientIp: "" }));
      assert.strictEqual(reason, "Refused");
      assert.notInclude(detail, key);
    }),
  );
});
