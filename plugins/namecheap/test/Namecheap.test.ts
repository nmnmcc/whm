import { assert, layer } from "@effect/vitest";
import { Domain, Registrar } from "@nmnmcc/wsctl/plugin";
import { database, failureOf, Registrars, type Reply } from "@nmnmcc/wsctl/plugin/testing";
import { Array, Effect, Record, type Schema, String, Struct } from "effect";

import { namecheap } from "../src/Namecheap.ts";

const { ada, dollars, expiresOn, extra, grace, name, parametersOf, play, registration, transfer, valuesOf } =
  Registrars;

const key = "s3cr3t-key";

const settings = { apiUser: "reseller", apiKey: key, account: "", clientIp: "192.0.2.10", sandbox: false };

const open = (answers: Readonly<Record<string, Reply>>, changed: Readonly<Record<string, Schema.Json>> = {}) =>
  play(
    {
      kind: namecheap,
      settings: { ...settings, ...changed },
      commandOf: (request) => String.replace(/^.*Command=namecheap\.(domains\.)?([\w.]+).*$/, "$2")(request.body),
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
/** Looks after the domain, and belongs to no organization. */
const technician = {
  ...Struct.omit(contact, ["OrganizationName"]),
  FirstName: "Grace",
  LastName: "Hopper",
  EmailAddress: "grace@example.net",
};
const inRole = (role: string, fields: Readonly<Record<string, string>>) =>
  Record.mapKeys(fields, (field) => `${role}${field}`);
const inTheirRoles = {
  ...inRole("Registrant", contact),
  ...inRole("Tech", technician),
  ...inRole("Admin", contact),
  ...inRole("AuxBilling", contact),
};

const inParts = { SLD: "example", TLD: "co.uk" };

const elsewhere = failed([2030288, "Cannot complete this command as this domain is not using proper DNS servers"]);
const delegated = (isOurs: boolean) =>
  ok(
    `<DomainDNSGetListResult Domain="example.co.uk" IsUsingOurDNS="${isOurs}"><Nameserver>dns1.example.net</Nameserver></DomainDNSGetListResult>`,
  );

/** The records of the domain, as elements. Namecheap has written them in both ways. */
const zone = (emailType: string, ...hosts: ReadonlyArray<string>) =>
  ok(
    `<DomainDNSGetHostsResult Domain="example.co.uk" ${emailType === "" ? "" : `EmailType="${emailType}"`} IsUsingOurDNS="true">${Array.join(hosts, "")}</DomainDNSGetHostsResult>`,
  );
const hosts = {
  web: '<host HostId="12" Name="@" Type="A" Address="192.0.2.1" MXPref="10" TTL="1799" AssociatedAppTitle="" IsActive="true" />',
  mail: '<Host HostId="13" Name="@" Type="MX" Address="mx.example.net." MXPref="20" TTL="1800" />',
  authority: '<host HostId="14" Name="@" Type="CAA" Address="0 issue &quot;ca.example&quot;" MXPref="10" TTL="300" />',
  nameserver: '<host HostId="15" Name="sub" Type="NS" Address="ns1.example.org." MXPref="10" TTL="1800" />',
};
const asWeb = { HostName: "@", RecordType: "A", Address: "192.0.2.1", TTL: "1799" };
const asMail = { HostName: "@", RecordType: "MX", Address: "mx.example.net.", MXPref: "20", TTL: "1800" };
const asAuthority = {
  HostName: "@",
  RecordType: "CAA",
  Address: '0 issue "ca.example"',
  MXPref: "10",
  TTL: "300",
};
const asNameserver = { HostName: "sub", RecordType: "NS", Address: "ns1.example.org.", MXPref: "10", TTL: "1800" };

const numbered = (...all: ReadonlyArray<Readonly<Record<string, string>>>) =>
  Record.fromEntries(
    Array.flatMap(all, (fields, index) =>
      Array.map(Record.toEntries(fields), ([field, value]) => [`${field}${index + 1}`, value] as const),
    ),
  );

const web = Registrar.ZoneRecord.make({ _tag: "A", host: "@", ttl: 1799, address: Registrar.Ipv4.make("192.0.2.1") });
const mail = Registrar.ZoneRecord.make({
  _tag: "MX",
  host: "@",
  ttl: 1800,
  target: Registrar.HostName.make("mx.example.net"),
  priority: 20,
});

const hostsSet = ok('<DomainDNSSetHostsResult Domain="example.co.uk" IsSuccess="true" />');
const forwardsSet = ok('<DomainDNSSetEmailForwardingResult Domain="example.co.uk" IsSuccess="true" />');
const forwarding = (...forwards: ReadonlyArray<string>) =>
  ok(
    `<DomainDNSGetEmailForwardingResult Domain="example.co.uk">${Array.join(forwards, "")}</DomainDNSGetEmailForwardingResult>`,
  );
const toldToAda = '<Forward mailboxid="106551" mailbox="info">ada@example.org</Forward>';
const toldToGrace = '<Forward mailbox="*">grace@example.net</Forward>';
const toAda = Registrar.Forward.make({ mailbox: "info", target: ada.email });
const toGrace = Registrar.Forward.make({ mailbox: "*", target: grace.email });

const told = (role: string, fields: Readonly<Record<string, string>>) =>
  `<${role} ReadOnly="false">${Array.join(
    Array.map(Record.toEntries(fields), ([field, value]) => `<${field}>${value}</${field}>`),
    "",
  )}<Address2 /><Fax /></${role}>`;
const withheld = { FirstName: "Withheld for", LastName: "Privacy Purposes", EmailAddress: "hidden@example.com" };
const contacts = ok(
  `<DomainContactsResult Domain="example.co.uk" domainnameid="3152456">
    ${told("Registrant", contact)}${told("Tech", technician)}${told("Admin", contact)}${told("AuxBilling", contact)}
    <CurrentAttributes><RegistrantNexus>C11</RegistrantNexus><RegistrantNexusCountry /></CurrentAttributes>
    <WhoisGuardContact>${told("Registrant", withheld)}${told("Tech", withheld)}</WhoisGuardContact>
  </DomainContactsResult>`,
);

const privacy = (enabled: "False" | "NotAlloted" | "True", id: string) =>
  ok(
    `<DomainGetInfoResult Status="Ok" DomainName="example.co.uk"><Whoisguard Enabled="${enabled}"><ID>${id}</ID></Whoisguard></DomainGetInfoResult>`,
  );

const nameserver = Registrar.HostName.make("ns1.example.co.uk");
const host = (...addresses: Registrar.Host["addresses"]) => ({ name: nameserver, addresses });
const hostTold = (ip: string) =>
  ok(
    `<DomainNSInfoResult Domain="example.co.uk" Nameserver="ns1.example.co.uk" IP="${ip}"><NameserverStatuses><Status>OK</Status></NameserverStatuses></DomainNSInfoResult>`,
  );

const price = (duration: number, amount: string, fee = "") =>
  `<Price Duration="${duration}" DurationType="YEAR" Price="${amount}" ${fee} RegularPrice="99.00" YourPrice="99.00" CouponPrice="" Currency="USD" />`;

const reasonOf = Effect.fnUntraced(function* (reply: Reply) {
  const { registrar } = yield* open({ setRegistrarLock: reply });
  const { detail, reason } = yield* failureOf(registrar.setLock(name, true));
  assert.notInclude(detail, key);
  return reason;
});

layer(database())("Namecheap", (it) => {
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
          `<DomainCheckResult Domain="fancy.io" Available="true" ErrorNo="0" Description="" IsPremiumName="true" PremiumRegistrationPrice="13000.1000" PremiumRenewalPrice="0" PremiumRestorePrice="65.0000" PremiumTransferPrice="13000.0000" IcannFee="0.0000" EapFee="0.0000" />
           <DomainCheckResult Domain="TAKEN.net" Available="false" ErrorNo="0" Description="" IsPremiumName="false" PremiumRegistrationPrice="0" PremiumRenewalPrice="0" EapFee="0" />
           <DomainCheckResult Domain="new.example" Available="true" ErrorNo="0" Description="" IsPremiumName="false" PremiumRegistrationPrice="0" PremiumRenewalPrice="0" EapFee="120.0000" />
           <DomainCheckResult Domain="not a name" Available="perhaps" />
           <DomainCheckResult Domain="example.com" Available="true" ErrorNo="0" Description="" IsPremiumName="false" PremiumRegistrationPrice="0" />`,
        ),
      });
      const [free, taken, fancy, early, forgotten] = [
        Registrar.HostName.make("example.com"),
        Registrar.HostName.make("taken.net"),
        Registrar.HostName.make("fancy.io"),
        Registrar.HostName.make("new.example"),
        Registrar.HostName.make("forgotten.org"),
      ];
      assert.deepStrictEqual(yield* registrar.check([free, taken, fancy, early, forgotten]), [
        { name: free, isAvailable: true, premium: null },
        { name: taken, isAvailable: false, premium: null },
        { name: fancy, isAvailable: true, premium: { register: dollars("13000.1000"), renew: null } },
        // Nothing can be ordered here in the days in which names cost a fee.
        { name: early, isAvailable: false, premium: null },
        { name: forgotten, isAvailable: false, premium: null },
      ]);
    }),
  );

  it.effect("checks no more than fifty names at once", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({ check: ok("") });
      yield* registrar.check(Array.makeBy(120, (index) => Registrar.HostName.make(`example${index}.com`)));
      assert.strictEqual((yield* calls).length, 3);
    }),
  );

  it.effect("registers a domain with a contact in each role", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({ ...nothing, create: registered });
      assert.strictEqual(yield* registrar.register(registration), "active");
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
            ...inTheirRoles,
          },
        ],
      ]);
    }),
  );

  it.effect("tells a registry what it asks beside the contacts, in the words of Namecheap", () =>
    Effect.gen(function* () {
      const toldFor = Effect.fnUntraced(function* (domain: string, values: Readonly<Record<string, string | boolean>>) {
        const { lastCall, registrar } = yield* open({ ...nothing, create: registered });
        yield* registrar.register({ ...registration, name: Registrar.HostName.make(domain), fields: valuesOf(values) });
        const [, parameters] = yield* lastCall;
        const usual = [
          "DomainName",
          "Years",
          "Nameservers",
          "AddFreeWhoisguard",
          "WGEnabled",
          ...Record.keys(inTheirRoles),
        ];
        return Record.filter(parameters, (_, parameter) => !Array.contains(usual, parameter));
      });
      assert.deepStrictEqual(
        yield* toldFor("example.us", { us_nexus: "C31", us_nexus_country: "DE", us_purpose: "P1" }),
        { RegistrantNexus: "C31", RegistrantNexusCountry: "DE", RegistrantPurpose: "P1" },
      );
      // A consent is told only where it is given, and a no is an answer where Namecheap takes one.
      assert.deepStrictEqual(yield* toldFor("example.eu", { eu_whois_policy: true, eu_delete_policy: false }), {
        EUAgreeWhoisPolicy: "YES",
        EUAgreeDeletePolicy: "NO",
      });
      assert.deepStrictEqual(
        yield* toldFor("example.ca", { ca_legal_type: "RES", ca_whois_display: "Private", ca_agreement: true }),
        { CIRALegalType: "RES", CIRAWhoisDisplay: "Private", CIRAAgreementVersion: "2.0", CIRAAgreementValue: "Y" },
      );
      // The same is asked for all kinds of British names, and told under a name for each.
      const british = { uk_legal_type: "LTD", uk_company_number: "01234567", uk_registered_for: "Engines Ltd" };
      assert.deepStrictEqual(yield* toldFor("example.org.uk", british), {
        ORGUKLegalType: "LTD",
        ORGUKCompanyID: "01234567",
        ORGUKRegisteredfor: "Engines Ltd",
      });
      assert.deepStrictEqual(yield* toldFor("example.com", british), {});
    }),
  );

  it.effect("tells of a registration that the registry finishes later", () =>
    Effect.gen(function* () {
      const later = ok(
        '<DomainCreateResult Domain="example.co.uk" Registered="true" ChargedAmount="20.1600" DomainID="9007" OrderID="196074" TransactionID="380716" WhoisguardEnable="false" NonRealTimeDomain="true" />',
      );
      const { registrar } = yield* open({ ...nothing, create: later });
      assert.strictEqual(yield* registrar.register(registration), "pending_registration");
    }),
  );

  it.effect("leaves the nameservers to Namecheap if there are none", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({ ...nothing, create: registered });
      yield* registrar.register({ ...registration, nameservers: [] });
      assert.notProperty((yield* lastCall)[1], "Nameservers");
    }),
  );

  it.effect("registers a premium name at the price that was accepted, and no other name at one", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({ ...nothing, create: registered });
      yield* registrar.register({ ...registration, premium: dollars("206.70") });
      const [, parameters] = yield* lastCall;
      assert.strictEqual(parameters["IsPremiumDomain"], "true");
      assert.strictEqual(parameters["PremiumPrice"], "206.7");
      yield* registrar.register(registration);
      assert.notProperty((yield* lastCall)[1], "PremiumPrice");
      const euros = { ...dollars("206.70"), currency: Domain.CurrencyCode.make("EUR") };
      assert.strictEqual((yield* failureOf(registrar.register({ ...registration, premium: euros }))).reason, "Refused");
    }),
  );

  it.effect("tells the language of a name", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({ ...nothing, create: registered });
      const codeOf = Effect.fnUntraced(function* (language: Registrar.NameLanguage | null) {
        yield* registrar.register({ ...registration, name: Registrar.HostName.make("xn--bcher-kva.com"), language });
        const [, parameters] = yield* lastCall;
        assert.strictEqual(parameters["DomainName"], "xn--bcher-kva.com");
        return parameters["IdnCode"];
      });
      assert.deepStrictEqual(yield* Effect.forEach(["de", "hr", "ast", null] as const, codeOf), [
        "ger",
        "scr",
        "ast",
        undefined,
      ]);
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
      yield* before.registrar.renew({ name, years: 2, expiresOn, premium: null });
      assert.deepStrictEqual(yield* before.lastCall, ["renew", { DomainName: name, Years: "2" }]);
      const after = yield* open({ getInfo: info("Ok", "02/28/2029") });
      yield* after.registrar.renew({ name, years: 2, expiresOn, premium: null });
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

  it.effect("leads a domain back to the nameservers of Namecheap", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        "dns.setDefault": ok('<DomainDNSSetDefaultResult Domain="example.co.uk" Updated="true" />'),
      });
      yield* registrar.setNameservers(name, []);
      assert.deepStrictEqual(yield* calls, [["dns.setDefault", inParts]]);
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
        ["dns.setCustom", { ...inParts, Nameservers: "ns1.example.net,ns2.example.net" }],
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

  it.effect("tells the contacts in each role, and not who stands before them", () =>
    Effect.gen(function* () {
      const { registrar } = yield* open({ getContacts: contacts });
      const { admin, billing, registrant, tech } = yield* extra(registrar.contacts).get(name);
      assert.deepStrictEqual(registrant, ada);
      assert.deepStrictEqual(tech, grace);
      assert.deepStrictEqual([admin, billing], [ada, ada]);
      const silent = yield* open({ getContacts: ok("<DomainContactsResult />") });
      assert.strictEqual((yield* failureOf(extra(silent.registrar.contacts).get(name))).reason, "Unreachable");
    }),
  );

  it.effect("changes the contacts and keeps what else the registry knows", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({
        getContacts: contacts,
        setContacts: ok('<DomainSetContactResult Domain="example.co.uk" IsSuccess="true" />'),
      });
      yield* extra(registrar.contacts).set(name, registration.contacts, {});
      assert.deepStrictEqual(yield* lastCall, [
        "setContacts",
        { DomainName: name, RegistrantNexus: "C11", ...inTheirRoles },
      ]);
      const american = Registrar.HostName.make("example.us");
      const fields = valuesOf({ us_nexus: "C12", us_purpose: "P3" });
      yield* extra(registrar.contacts).set(american, registration.contacts, fields);
      assert.deepStrictEqual(yield* lastCall, [
        "setContacts",
        { DomainName: american, RegistrantNexus: "C12", RegistrantPurpose: "P3", ...inTheirRoles },
      ]);
    }),
  );

  it.effect("tells the records, and in a line those that it does not know", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        "dns.getHosts": zone(
          "MX",
          hosts.web,
          hosts.mail,
          hosts.authority,
          '<host Name="v6" Type="AAAA" Address="2001:DB8::10" TTL="300" />',
          '<host Name="blog" Type="CNAME" Address="blog.example.net." MXPref="10" TTL="300" />',
          '<host Name="_dmarc" Type="TXT" Address="v=DMARC1; p=none" MXPref="10" TTL="300" />',
          '<host Name="old" Type="URL301" Address="https://example.org/new" MXPref="10" TTL="300" />',
          '<host Name="now" Type="URL" Address="http://example.org" MXPref="10" TTL="300" />',
          '<host Name="shop" Type="FRAME" Address="https://shop.example.org/" MXPref="10" TTL="300" />',
          '<host Name="odd" Type="A" Address="nowhere" MXPref="10" TTL="300" />',
        ),
      });
      const of = { ttl: 300 };
      assert.deepStrictEqual(yield* extra(registrar.records).get(name), {
        isServed: true,
        records: [
          web,
          mail,
          { _tag: "AAAA", host: "v6", ...of, address: Registrar.Ipv6.make("2001:db8::10") },
          { _tag: "CNAME", host: "blog", ...of, target: Registrar.HostName.make("blog.example.net") },
          { _tag: "TXT", host: "_dmarc", ...of, text: "v=DMARC1; p=none" },
          { _tag: "Redirect", host: "old", ...of, url: new URL("https://example.org/new"), isPermanent: true },
          { _tag: "Redirect", host: "now", ...of, url: new URL("http://example.org/"), isPermanent: false },
          { _tag: "Frame", host: "shop", ...of, url: new URL("https://shop.example.org/") },
        ],
        others: ['@ CAA 0 issue "ca.example"', "odd A nowhere"],
      });
      assert.deepStrictEqual(yield* calls, [["dns.getHosts", inParts]]);
    }),
  );

  it.effect("has no records or forwards of a domain that is served elsewhere", () =>
    Effect.gen(function* () {
      const nothingHere = { isServed: false, records: null, others: [] };
      const refusals = { "dns.getHosts": elsewhere, "dns.getEmailForwarding": elsewhere };
      const { registrar } = yield* open({ ...refusals, "dns.getList": delegated(false) });
      assert.deepStrictEqual(yield* extra(registrar.records).get(name), nothingHere);
      assert.deepStrictEqual(yield* extra(registrar.forwards).get(name), { isServed: false, forwards: null });
      assert.strictEqual((yield* failureOf(extra(registrar.records).set(name, [web]))).reason, "Refused");
      assert.strictEqual((yield* failureOf(extra(registrar.forwards).set(name, [toAda]))).reason, "Refused");
      // It may be refused for other reasons.
      const ours = yield* open({ ...refusals, "dns.getList": delegated(true) });
      assert.strictEqual((yield* failureOf(extra(ours.registrar.records).get(name))).reason, "Refused");
      const unknownHere = yield* open({ ...refusals, "dns.getList": unknown });
      assert.strictEqual((yield* failureOf(extra(unknownHere.registrar.forwards).get(name))).reason, "Refused");
      const answered = yield* open({
        "dns.getHosts": ok('<DomainDNSGetHostsResult Domain="example.co.uk" IsUsingOurDNS="false" />'),
      });
      assert.deepStrictEqual(yield* extra(answered.registrar.records).get(name), nothingHere);
    }),
  );

  it.effect("replaces the records and sends back those that it does not know, and where the mail goes", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        "dns.getHosts": zone("OX", hosts.web, hosts.authority, hosts.nameserver),
        "dns.setHosts": hostsSet,
      });
      yield* extra(registrar.records).set(name, [
        Registrar.ZoneRecord.make({ _tag: "CNAME", host: "www", ttl: 604_800, target: name }),
        Registrar.ZoneRecord.make({ _tag: "TXT", host: "@", ttl: 60, text: "a & b" }),
        Registrar.ZoneRecord.make({
          _tag: "Redirect",
          host: "a",
          ttl: 60,
          url: new URL("https://a.example/"),
          isPermanent: true,
        }),
        Registrar.ZoneRecord.make({
          _tag: "Redirect",
          host: "b",
          ttl: 60,
          url: new URL("https://b.example/"),
          isPermanent: false,
        }),
        Registrar.ZoneRecord.make({ _tag: "Frame", host: "c", ttl: 60, url: new URL("https://c.example/") }),
        Registrar.ZoneRecord.make({ _tag: "AAAA", host: "d", ttl: 60, address: Registrar.Ipv6.make("2001:db8::1") }),
      ]);
      assert.deepStrictEqual(yield* calls, [
        ["dns.getHosts", inParts],
        [
          "dns.setHosts",
          {
            ...inParts,
            EmailType: "OX",
            ...numbered(
              // Namecheap knows no longer time.
              { HostName: "www", RecordType: "CNAME", Address: "example.co.uk.", TTL: "60000" },
              { HostName: "@", RecordType: "TXT", Address: "a & b", TTL: "60" },
              { HostName: "a", RecordType: "URL301", Address: "https://a.example/", TTL: "60" },
              { HostName: "b", RecordType: "URL", Address: "https://b.example/", TTL: "60" },
              { HostName: "c", RecordType: "FRAME", Address: "https://c.example/", TTL: "60" },
              { HostName: "d", RecordType: "AAAA", Address: "2001:db8::1", TTL: "60" },
              asAuthority,
              asNameserver,
            ),
          },
        ],
      ]);
    }),
  );

  it.effect("leaves records alone that are there already, in any order", () =>
    Effect.gen(function* () {
      const long = { ...web, host: "www", ttl: 604_800 };
      const { calls, registrar } = yield* open({
        "dns.getHosts": zone(
          "MX",
          hosts.web,
          hosts.authority,
          hosts.mail,
          '<host Name="www" Type="A" Address="192.0.2.1" MXPref="10" TTL="60000" />',
        ),
      });
      yield* extra(registrar.records).set(name, [mail, long, web]);
      assert.deepStrictEqual(yield* calls, [["dns.getHosts", inParts]]);
    }),
  );

  it.effect("has mail go where new records for it say", () =>
    Effect.gen(function* () {
      const forwarded = yield* open({ "dns.getHosts": zone("FWD", hosts.web), "dns.setHosts": hostsSet });
      yield* extra(forwarded.registrar.records).set(name, [web, mail]);
      assert.deepStrictEqual(yield* forwarded.lastCall, [
        "dns.setHosts",
        { ...inParts, EmailType: "MX", ...numbered(asWeb, asMail) },
      ]);
      // Without them it stays as it is, also if Namecheap does not tell how that is.
      const silent = yield* open({ "dns.getHosts": zone("", hosts.web, hosts.mail), "dns.setHosts": hostsSet });
      yield* extra(silent.registrar.records).set(name, [mail]);
      assert.deepStrictEqual(yield* silent.lastCall, ["dns.setHosts", { ...inParts, ...numbered(asMail) }]);
    }),
  );

  it.effect("changes no records if it cannot read all of them, keep them, or is refused", () =>
    Effect.gen(function* () {
      const odd = yield* open({ "dns.getHosts": zone("MX", hosts.mail, '<host Name="@" Type="CAA" />') });
      assert.strictEqual((yield* failureOf(extra(odd.registrar.records).set(name, [web]))).reason, "Unreachable");
      assert.strictEqual((yield* odd.calls).length, 1);
      const service = Registrar.ZoneRecord.make({
        _tag: "SRV",
        host: "_sip._tcp",
        ttl: 300,
        target: name,
        priority: 1,
        weight: 1,
        port: 5060,
      });
      assert.strictEqual((yield* failureOf(extra(odd.registrar.records).set(name, [service]))).reason, "Unsupported");
      assert.strictEqual((yield* odd.calls).length, 1);
      const unwilling = yield* open({
        "dns.getHosts": zone("NONE"),
        "dns.setHosts": ok('<DomainDNSSetHostsResult Domain="example.co.uk" IsSuccess="false" />'),
      });
      assert.strictEqual((yield* failureOf(extra(unwilling.registrar.records).set(name, [web]))).reason, "Refused");
    }),
  );

  it.effect("tells the forwards that make sense", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        "dns.getHosts": zone("FWD"),
        "dns.getEmailForwarding": forwarding(toldToAda, toldToGrace, '<Forward mailbox="odd">nobody</Forward>'),
      });
      assert.deepStrictEqual(yield* extra(registrar.forwards).get(name), {
        isServed: true,
        forwards: [toAda, toGrace],
      });
      assert.deepStrictEqual(yield* calls, [
        ["dns.getHosts", inParts],
        ["dns.getEmailForwarding", { DomainName: name }],
      ]);
    }),
  );

  it.effect("replaces the forwards, after it has led the mail to them", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        "dns.getHosts": zone("NONE", hosts.web, hosts.authority),
        "dns.setHosts": hostsSet,
        "dns.getEmailForwarding": forwarding(toldToAda),
        "dns.setEmailForwarding": forwardsSet,
      });
      yield* extra(registrar.forwards).set(name, [toAda, toGrace]);
      assert.deepStrictEqual(yield* calls, [
        ["dns.getHosts", inParts],
        ["dns.setHosts", { ...inParts, EmailType: "FWD", ...numbered({ ...asWeb, MXPref: "10" }, asAuthority) }],
        ["dns.getEmailForwarding", { DomainName: name }],
        [
          "dns.setEmailForwarding",
          {
            DomainName: name,
            mailbox1: "info",
            ForwardTo1: "ada@example.org",
            mailbox2: "*",
            ForwardTo2: "grace@example.net",
          },
        ],
      ]);
    }),
  );

  it.effect("leaves forwards alone that are there already", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        "dns.getHosts": zone("FWD", hosts.web),
        "dns.getEmailForwarding": forwarding(toldToAda, toldToGrace),
      });
      yield* extra(registrar.forwards).set(name, [toGrace, toAda]);
      assert.deepStrictEqual(
        Array.map(yield* calls, ([command]) => command),
        ["dns.getHosts", "dns.getEmailForwarding"],
      );
    }),
  );

  it.effect("removes the last forward", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        "dns.getEmailForwarding": forwarding(toldToAda),
        "dns.setEmailForwarding": forwardsSet,
      });
      yield* extra(registrar.forwards).set(name, []);
      assert.deepStrictEqual(yield* calls, [
        ["dns.getEmailForwarding", { DomainName: name }],
        ["dns.setEmailForwarding", { DomainName: name }],
      ]);
    }),
  );

  it.effect("forwards no mail that goes elsewhere", () =>
    Effect.gen(function* () {
      for (const taken of [zone("MX", hosts.web, hosts.mail), zone("", hosts.mail), zone("GMAIL", hosts.web)]) {
        const { calls, registrar } = yield* open({ "dns.getHosts": taken });
        assert.strictEqual((yield* failureOf(extra(registrar.forwards).set(name, [toAda]))).reason, "Refused");
        assert.strictEqual((yield* calls).length, 1);
      }
    }),
  );

  it.effect("hides the registrant, and shows them", () =>
    Effect.gen(function* () {
      const enabled = ok('<WhoisguardEnableResult DomainName="example.co.uk" IsSuccess="true" />');
      const disabled = ok('<WhoisguardDisableResult DomainName="example.co.uk" IsSuccess="true" />');
      const shown = yield* open({
        getInfo: privacy("False", "53536"),
        getContacts: contacts,
        "whoisguard.enable": enabled,
      });
      yield* extra(shown.registrar.idProtection)(name, false);
      assert.strictEqual((yield* shown.calls).length, 1);
      yield* extra(shown.registrar.idProtection)(name, true);
      assert.deepStrictEqual(yield* shown.lastCall, [
        "whoisguard.enable",
        { WhoisguardID: "53536", ForwardedToEmail: "ada@example.org" },
      ]);
      const hidden = yield* open({ getInfo: privacy("True", "53536"), "whoisguard.disable": disabled });
      yield* extra(hidden.registrar.idProtection)(name, true);
      assert.strictEqual((yield* hidden.calls).length, 1);
      yield* extra(hidden.registrar.idProtection)(name, false);
      assert.deepStrictEqual(yield* hidden.lastCall, ["whoisguard.disable", { WhoisguardID: "53536" }]);
    }),
  );

  it.effect("gives a domain without privacy a free one that lasts", () =>
    Effect.gen(function* () {
      const without = { getInfo: privacy("NotAlloted", "0"), getContacts: contacts };
      const { calls, registrar } = yield* open({
        ...without,
        "whoisguard.getList": ok(`<WhoisguardGetListResult>
          <Whoisguard ID="34301" DomainName="" Created="12/18/2023" Expires="12/18/2024" Status="unused" />
          <Whoisguard ID="38495" DomainName="" Created="05/13/2024" Expires="" Status="unused" />
          <Whoisguard ID="34400" DomainName="" Created="12/26/2025" Expires="12/26/2026" Status="unused" />
        </WhoisguardGetListResult>`),
        "whoisguard.allot": ok('<WhoisguardAllotResult ID="38495" DomainName="example.co.uk" IsSuccess="true" />'),
        "whoisguard.enable": ok('<WhoisguardEnableResult DomainName="example.co.uk" IsSuccess="true" />'),
      });
      yield* extra(registrar.idProtection)(name, true);
      assert.deepStrictEqual(Array.drop(yield* calls, 2), [
        ["whoisguard.getList", { ListType: "FREE", PageSize: "100" }],
        ["whoisguard.allot", { WhoisguardID: "38495", DomainName: name }],
        ["whoisguard.enable", { WhoisguardID: "38495", ForwardedToEmail: "ada@example.org" }],
      ]);
      const none = yield* open({ ...without, "whoisguard.getList": ok("<WhoisguardGetListResult />") });
      assert.strictEqual((yield* failureOf(extra(none.registrar.idProtection)(name, true))).reason, "Refused");
    }),
  );

  it.effect("registers a name server below a domain, and changes its address once", () =>
    Effect.gen(function* () {
      const wanted = { ...inParts, Nameserver: nameserver, IP: "192.0.2.53" };
      const missing = yield* open({
        "ns.getInfo": unknown,
        "ns.create": ok(
          '<DomainNSCreateResult Domain="example.co.uk" Nameserver="ns1.example.co.uk" IP="192.0.2.53" IsSuccess="true" />',
        ),
      });
      yield* extra(missing.registrar.hosts).put(name, host(Registrar.Ipv4.make("192.0.2.53")));
      assert.deepStrictEqual(yield* missing.calls, [
        ["ns.getInfo", { ...inParts, Nameserver: nameserver }],
        ["ns.create", wanted],
      ]);
      const other = yield* open({
        "ns.getInfo": hostTold("192.0.2.1"),
        "ns.update": ok(
          '<DomainNSUpdateResult Domain="example.co.uk" Nameserver="ns1.example.co.uk" IsSuccess="true" />',
        ),
      });
      yield* extra(other.registrar.hosts).put(name, host(Registrar.Ipv4.make("192.0.2.53")));
      assert.deepStrictEqual(yield* other.lastCall, ["ns.update", { ...wanted, OldIP: "192.0.2.1" }]);
      const there = yield* open({ "ns.getInfo": hostTold("192.0.2.53") });
      yield* extra(there.registrar.hosts).put(name, host(Registrar.Ipv4.make("192.0.2.53")));
      assert.strictEqual((yield* there.calls).length, 1);
    }),
  );

  it.effect("takes one IPv4 address for a name server, and has no list of them", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({});
      const [first, second, third] = [
        Registrar.Ipv4.make("192.0.2.1"),
        Registrar.Ipv4.make("192.0.2.2"),
        Registrar.Ipv6.make("2001:db8::1"),
      ];
      for (const wanted of [host(first, second), host(first, third), host(third)]) {
        assert.strictEqual((yield* failureOf(extra(registrar.hosts).put(name, wanted))).reason, "Unsupported");
      }
      assert.isNull(yield* extra(registrar.hosts).list(name));
      assert.deepStrictEqual(yield* calls, []);
    }),
  );

  it.effect("removes a name server, and is content if there is none", () =>
    Effect.gen(function* () {
      const there = yield* open({
        "ns.delete": ok(
          '<DomainNSDeleteResult Domain="example.co.uk" Nameserver="ns1.example.co.uk" IsSuccess="true" />',
        ),
      });
      yield* extra(there.registrar.hosts).remove(name, nameserver);
      assert.deepStrictEqual(yield* there.calls, [["ns.delete", { ...inParts, Nameserver: nameserver }]]);
      const unwilling = failed([3031510, "Object association prohibits operation"]);
      const gone = yield* open({ getInfo: info("Ok"), "ns.delete": unwilling, "ns.getInfo": unwilling });
      yield* extra(gone.registrar.hosts).remove(name, nameserver);
      const used = yield* open({ getInfo: info("Ok"), "ns.delete": unwilling, "ns.getInfo": hostTold("192.0.2.1") });
      assert.strictEqual((yield* failureOf(extra(used.registrar.hosts).remove(name, nameserver))).reason, "Refused");
      const foreign = yield* open({ getInfo: unknown, "ns.delete": unknown });
      assert.strictEqual((yield* failureOf(extra(foreign.registrar.hosts).remove(name, nameserver))).reason, "Refused");
    }),
  );

  it.effect("gets a domain back once", () =>
    Effect.gen(function* () {
      const reactivate = ok(
        '<DomainReactivateResult Domain="example.co.uk" IsSuccess="true" ChargedAmount="65.0000" OrderID="23569" TransactionID="25080" />',
      );
      const expired = yield* open({ getInfo: info("Expired"), getRegistrarLock: locked, reactivate });
      yield* extra(expired.registrar.restore)(name, null);
      assert.deepStrictEqual(yield* expired.lastCall, ["reactivate", { DomainName: name }]);
      const active = yield* open({ getInfo: info("Ok"), getRegistrarLock: locked });
      yield* extra(active.registrar.restore)(name, null);
      const late = yield* open({
        getInfo: info("Expired"),
        getRegistrarLock: locked,
        reactivate: failed([2020166, "Domain does not meet the expiration date for reactivation"]),
      });
      assert.strictEqual((yield* failureOf(extra(late.registrar.restore)(name, null))).reason, "Refused");
    }),
  );

  it.effect("tells which domains the account has, and nothing of their locks, which its list does not know", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        getList: ok(`<DomainGetListResult>
            <Domain ID="1" Name="example.com" Created="03/01/2020" Expires="03/01/2027" IsExpired="false" IsLocked="true" />
            <Domain ID="2" Name="example.net" />
            <Domain ID="3" Name="" />
          </DomainGetListResult>
          <Paging><TotalItems>2</TotalItems><CurrentPage>1</CurrentPage><PageSize>100</PageSize></Paging>`),
      });
      assert.deepStrictEqual(yield* extra(registrar.inventory), [
        { name: Registrar.HostName.make("example.com"), expiresOn, isLocked: null },
        { name: Registrar.HostName.make("example.net"), expiresOn: null, isLocked: null },
      ]);
      assert.deepStrictEqual(yield* calls, [["getList", { Page: "1", PageSize: "100", SortBy: "NAME" }]]);
    }),
  );

  it.effect("tells what a year costs, with the fees", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        "users.getPricing": ok(`<UserGetPricingResult><ProductType Name="domains">
          <ProductCategory Name="register">
            <Product Name="com">${price(2, "20.00")}${price(1, "13.98", 'AdditionalCost="0.20"')}</Product>
            <Product Name="co.uk">${price(2, "11.00")}</Product>
            <Product Name="shop">${price(1, "")}</Product>
          </ProductCategory>
          <ProductCategory Name="RENEW"><Product Name="com">${price(1, "14.58")}</Product></ProductCategory>
          <ProductCategory Name="REACTIVATE"><Product Name="BIZ">${price(1, "65.00")}</Product></ProductCategory>
        </ProductType></UserGetPricingResult>`),
      });
      assert.deepStrictEqual(yield* extra(registrar.prices), [
        {
          extension: Registrar.Extension.make(".com"),
          register: dollars("14.18"),
          transfer: null,
          renew: dollars("14.58"),
          restore: null,
        },
        {
          extension: Registrar.Extension.make(".biz"),
          register: null,
          transfer: null,
          renew: null,
          restore: dollars("65.00"),
        },
      ]);
      assert.deepStrictEqual(
        Array.map(yield* calls, ([, parameters]) => parameters),
        Array.map(["REGISTER", "TRANSFER", "RENEW", "REACTIVATE"], (ActionName) => ({
          ProductType: "DOMAIN",
          ActionName,
        })),
      );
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
