import { assert, layer } from "@effect/vitest";
import { Domain, Registrar } from "@nmnmcc/wsctl/plugin";
import { database, failureOf, Registrars, type Reply } from "@nmnmcc/wsctl/plugin/testing";
import { Array, Effect, Option, String } from "effect";

import { namesilo } from "../src/NameSilo.ts";

const {
  ada,
  dollars,
  everyRole,
  expiresOn,
  extra,
  grace,
  name,
  parametersOf,
  placed,
  play,
  registration,
  transfer,
  valuesOf,
} = Registrars;

const key = "s3cr3t-key";

const open = (answers: Readonly<Record<string, Reply>>, changed: { readonly sandbox?: boolean } = {}) =>
  play(
    {
      kind: namesilo,
      settings: { apiKey: key, sandbox: false, ...changed },
      commandOf: ({ url }) => String.replace("/api/", "")(url.pathname),
      usual: ["version", "type", "key"],
    },
    answers,
  );

const told = (code: number, detail: string, rest = ""): Reply => ({
  body: `<?xml version="1.0"?>
<namesilo>
  <request><operation>an operation</operation><ip>192.0.2.1</ip></request>
  <reply><code>${code}</code><detail>${detail}</detail>${rest}</reply>
</namesilo>`,
});

const ok = (rest = "") => told(300, "success", rest);
const notOurs = told(200, "Domain is not active, or does not belong to this user");

/** The account has nothing of the domain. */
const nothing = { getDomainInfo: notOurs, checkTransferStatus: told(266, "No transfer exists for this domain") };

const own = `<nameservers>
  <nameserver position="1">NS1.DNSOWL.COM</nameserver>
  <nameserver position="2">NS2.DNSOWL.COM</nameserver>
</nameservers>`;
const foreign = `<nameservers>
  <nameserver position="2">NS2.EXAMPLE.NET</nameserver>
  <nameserver position="1">ns1.example.net</nameserver>
</nameservers>`;

const usual = {
  expires: "2027-03-01",
  status: "Active",
  locked: "Yes",
  isRequired: "No",
  nameservers: foreign,
  registrant: "1",
  administrative: "1",
  technical: "1",
  billing: "1",
};

const info = (changed: Partial<typeof usual> = {}) => {
  const known = { ...usual, ...changed };
  return ok(`
    <created>2020-03-01</created>
    <expires>${known.expires}</expires>
    <status>${known.status}</status>
    <locked>${known.locked}</locked>
    <private>No</private>
    <auto_renew>No</auto_renew>
    <traffic_type>Custom DNS</traffic_type>
    <email_verification_required>${known.isRequired}</email_verification_required>
    <forward_url>N/A</forward_url>
    <forward_type>N/A</forward_type>
    ${known.nameservers}
    <contact_ids>
      <registrant>${known.registrant}</registrant>
      <administrative>${known.administrative}</administrative>
      <technical>${known.technical}</technical>
      <billing>${known.billing}</billing>
    </contact_ids>`);
};

/** A contact profile of Ada, who has another telephone number format there. */
const adaListed = (id: string) => `<contact>
  <contact_id>${id}</contact_id>
  <default_profile>1</default_profile>
  <nickname>Ada</nickname>
  <company>Analytical Engines Ltd</company>
  <first_name>Ada</first_name>
  <last_name>Lovelace</last_name>
  <address>12 St James&apos;s Square</address>
  <address2/>
  <city>London</city>
  <state>London</state>
  <zip>SW1Y 4JH</zip>
  <country>GB</country>
  <email>ada@example.org</email>
  <phone>+44.207-123-4567</phone>
  <fax/>
</contact>`;
const graceListed = (id: string) => `<contact>
  <contact_id>${id}</contact_id>
  <company/>
  <first_name>Grace</first_name>
  <last_name>Hopper</last_name>
  <address>12 St James&apos;s Square</address>
  <address2/>
  <city>London</city>
  <state>London</state>
  <zip>SW1Y 4JH</zip>
  <country>GB</country>
  <email>grace@example.net</email>
  <phone>+44.2071234567</phone>
</contact>`;

const addressListed = (email: string, verified: string) =>
  `<email><email_address>${email}</email_address><domains>3</domains><verified>${verified}</verified></email>`;

/** Ada in every role, which is how most people order. */
const alone = { ...registration, contacts: everyRole(ada) };
const arriving = { ...transfer, contacts: everyRole(ada) };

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

const { cp: _, ...person } = contact;
const graceAsked = { ...person, fn: "Grace", ln: "Hopper", em: "grace@example.net" };

const web: Registrar.ZoneRecord = { _tag: "A", host: "@", ttl: 3600, address: Registrar.Ipv4.make("192.0.2.1") };
const mail = {
  _tag: "MX",
  host: "@",
  ttl: 7200,
  target: Registrar.HostName.make("mail.example.net"),
  priority: 10,
} as const;
const text: Registrar.ZoneRecord = { _tag: "TXT", host: "note", ttl: 3600, text: "a & b" };
const blog = { _tag: "CNAME", host: "blog", ttl: 3600, target: Registrar.HostName.make("blog.example.net") } as const;

const listed = (id: string, type: string, host: string, value: string, ttl = 3600, distance = 0) =>
  `<resource_record><record_id>${id}</record_id><type>${type}</type><host>${host}</host><value>${value}</value><ttl>${ttl}</ttl><distance>${distance}</distance></resource_record>`;

const zone = ok(
  Array.join(
    [
      listed("r1", "A", name, "192.0.2.1"),
      listed("r2", "MX", name, "mail.example.net", 7200, 10),
      listed("r3", "TXT", `note.${name}`, "a &amp; b"),
      listed("r4", "CNAME", `blog.${name}`, "blog.example.net"),
      listed("r5", "SRV", `_sip._tcp.${name}`, "5:5060:sip.example.net"),
      listed("r6", "CAA", name, "0:issue:ca.example.net"),
      listed("r7", "A", "elsewhere.example.net", "192.0.2.9"),
      listed("r8", "A", `odd.${name}`, "not an address"),
    ],
    "",
  ),
);

const forward = (mailbox: string, target: string): Registrar.Forward => ({
  mailbox,
  target: Domain.Email.make(target),
});

const forwards = ok(`
  <addresses>
    <email>info@${name}</email>
    <forwards_to>ada@example.org</forwards_to>
    <forwards_to>grace@example.net</forwards_to>
    <forwards_to>not an address</forwards_to>
  </addresses>
  <addresses><email>old@${name}</email><forwards_to>ada@example.org</forwards_to></addresses>
  <addresses><email>*@${name}</email><forwards_to>ada@example.org</forwards_to></addresses>`);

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

layer(database())("NameSilo", (it) => {
  it.effect("asks for XML with the key, over a verified connection", () =>
    Effect.gen(function* () {
      const { received, registrar } = yield* open({ domainLock: ok() });
      yield* registrar.setLock(name, true);
      const [request] = yield* received;
      assert.strictEqual(request?.method, "GET");
      assert.strictEqual(request?.url.host, "www.namesilo.com");
      assert.strictEqual(request?.url.pathname, "/api/domainLock");
      assert.isTrue(request?.isVerified);
      assert.deepStrictEqual(request && parametersOf(request), { version: "1", type: "xml", key, domain: name });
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
        checkRegisterAvailability: ok(`
          <available>
            <domain price="1500.10" premium="1" duration="1">FANCY.IO</domain>
            <domain price="300" premium="1" duration="2">years.io</domain>
            <domain price="8.99" premium="0" duration="1">example.com</domain>
            <domain price="8.99" premium="0" duration="1">not a name</domain>
          </available>
          <unavailable><domain>taken.net</domain></unavailable>
          <invalid><domain>bogus.zz</domain></invalid>`),
      });
      const [free, taken, fancy, years, bogus] = [
        Registrar.HostName.make("example.com"),
        Registrar.HostName.make("taken.net"),
        Registrar.HostName.make("fancy.io"),
        Registrar.HostName.make("years.io"),
        Registrar.HostName.make("bogus.zz"),
      ];
      assert.deepStrictEqual(yield* registrar.check([free, taken, fancy, years, bogus]), [
        { name: free, isAvailable: true, premium: null },
        { name: taken, isAvailable: false, premium: null },
        { name: fancy, isAvailable: true, premium: { register: dollars("1500.10"), renew: null } },
        { name: years, isAvailable: true, premium: { register: null, renew: null } },
        { name: bogus, isAvailable: false, premium: null },
      ]);
      assert.deepStrictEqual(yield* calls, [
        ["checkRegisterAvailability", { domains: "example.com,taken.net,fancy.io,years.io,bogus.zz" }],
      ]);
    }),
  );

  it.effect("checks no more than two hundred names at once", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({ checkRegisterAvailability: ok() });
      yield* registrar.check(Array.makeBy(401, (index) => Registrar.HostName.make(`example${index}.com`)));
      assert.strictEqual((yield* calls).length, 3);
    }),
  );

  it.effect("registers a domain", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        ...nothing,
        registerDomain: ok("<order_amount>17.58</order_amount>"),
      });
      yield* registrar.register(alone);
      assert.deepStrictEqual(yield* calls, [
        ["getDomainInfo", { domain: name }],
        ["checkTransferStatus", { domain: name }],
        ["registerDomain", { ...ordered, years: "2" }],
      ]);
    }),
  );

  it.effect("tells the registry of .us what it asks, with the contact of the registrant", () =>
    Effect.gen(function* () {
      const american = Registrar.HostName.make("example.us");
      const fields = valuesOf({ us_nexus: "C21", us_purpose: "P1" });
      const { calls, lastCall, registrar } = yield* open({
        ...nothing,
        registerDomain: ok(),
        transferDomain: ok(),
        // Ada is there twice: once as someone of whom the registry knows something else.
        contactList: ok(
          Array.join(
            [String.replace("<fax/>", "<fax/><usnc>C11</usnc><usap>P3</usap>")(adaListed("1")), graceListed("2")],
            "",
          ),
        ),
        contactAdd: ok("<contact_id>3</contact_id>"),
      });
      yield* registrar.register({ ...alone, name: american, fields });
      const expected = { ...ordered, domain: american, usnc: "C21", usap: "P1" };
      assert.deepStrictEqual(yield* lastCall, ["registerDomain", { ...expected, years: "2" }]);
      yield* registrar.transfer({ ...arriving, name: american, fields, authCode: null });
      assert.deepStrictEqual(yield* lastCall, ["transferDomain", expected]);
      yield* registrar.register({ ...registration, name: american, fields });
      const parametersIn = Effect.fnUntraced(function* (wanted: string) {
        const [, parameters] = yield* Effect.fromOption(
          Array.findLast(yield* calls, ([command]) => command === wanted),
        );
        return parameters;
      });
      const added = yield* parametersIn("contactAdd");
      assert.deepStrictEqual([added["fn"], added["usnc"], added["usap"]], ["Ada", "C21", "P1"]);
      assert.strictEqual((yield* parametersIn("registerDomain"))["contact_id"], "3");
    }),
  );

  it.effect("leaves no demanded field empty, whatever the registrant's name and address are like", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({ ...nothing, registerDomain: ok() });
      yield* registrar.register({
        ...registration,
        contacts: everyRole(
          placed({
            ...ada,
            familyName: "",
            organization: "",
            address: {
              ...ada.address,
              country: Domain.CountryCode.make("AE"),
              area: "",
              locality: "Dubai",
              postcode: "",
            },
          }),
        ),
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
      yield* nameservers.registrar.register(alone);
      const contacts = yield* open({ ...nothing, registerDomain: told(302, "registered, default contact") });
      yield* contacts.registrar.register(alone);
    }),
  );

  it.effect("transfers a domain with a code of any signs", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({ ...nothing, transferDomain: ok() });
      yield* registrar.transfer(arriving);
      assert.deepStrictEqual(yield* lastCall, ["transferDomain", { ...ordered, auth: "base64:YSZiPWMrZA==" }]);
      yield* registrar.transfer({ ...arriving, authCode: null });
      assert.deepStrictEqual(yield* lastCall, ["transferDomain", ordered]);
    }),
  );

  it.effect("orders nothing twice", () =>
    Effect.gen(function* () {
      const owned = yield* open({ getDomainInfo: info() });
      yield* owned.registrar.register(alone);
      yield* owned.registrar.transfer(arriving);
      assert.strictEqual((yield* owned.calls).length, 2);
      const coming = yield* open({
        getDomainInfo: notOurs,
        checkTransferStatus: ok("<date>2026-12-01 12:30:59</date><status>Pending at Registry</status>"),
      });
      yield* coming.registrar.transfer(arriving);
      assert.strictEqual((yield* coming.calls).length, 2);
      assert.strictEqual((yield* coming.registrar.find(name)).status, "pending_transfer");
    }),
  );

  it.effect("orders a transfer again after one that failed", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({
        getDomainInfo: notOurs,
        checkTransferStatus: ok(`
          <date>2026-12-01 12:30:59</date>
          <status>Transfer Rejected</status>
          <message>The domain is locked at its registrar.</message>`),
        transferDomain: ok(),
      });
      const { reason, status } = yield* registrar.find(name);
      assert.deepStrictEqual([status, reason], ["cancelled", "The domain is locked at its registrar."]);
      yield* registrar.transfer(arriving);
      assert.strictEqual((yield* lastCall)[0], "transferDomain");
    }),
  );

  it.effect("renews a domain once", () =>
    Effect.gen(function* () {
      const before = yield* open({ getDomainInfo: info(), renewDomain: ok("<order_amount>26.37</order_amount>") });
      yield* before.registrar.renew({ name, years: 3, expiresOn, premium: null });
      assert.deepStrictEqual(yield* before.lastCall, ["renewDomain", { domain: name, years: "3" }]);
      const after = yield* open({ getDomainInfo: info({ expires: "2030-03-01" }) });
      yield* after.registrar.renew({ name, years: 3, expiresOn, premium: null });
      assert.strictEqual((yield* after.calls).length, 1);
    }),
  );

  it.effect("restores a domain once, by renewing it for a year", () =>
    Effect.gen(function* () {
      const renewed = ok("<order_amount>86.95</order_amount>");
      const lapsed = info({ expires: "2026-11-01", status: "Expired (Redemption Period)" });
      const before = yield* open({ getDomainInfo: lapsed, renewDomain: renewed });
      assert.strictEqual((yield* before.registrar.find(name)).status, "expired");
      yield* extra(before.registrar.restore)(name, null);
      assert.deepStrictEqual(yield* before.lastCall, ["renewDomain", { domain: name, years: "1" }]);
      const after = yield* open({ getDomainInfo: info({ expires: "2027-11-01" }) });
      yield* extra(after.registrar.restore)(name, null);
      assert.deepStrictEqual(yield* after.calls, [["getDomainInfo", { domain: name }]]);
    }),
  );

  it.effect("restores a domain that it does not tell of as long as it is not active", () =>
    Effect.gen(function* () {
      const ours = yield* open({ getDomainInfo: notOurs, renewDomain: ok() });
      yield* extra(ours.registrar.restore)(name, null);
      assert.strictEqual((yield* ours.lastCall)[0], "renewDomain");
      const others = yield* open({ getDomainInfo: notOurs, renewDomain: notOurs });
      assert.strictEqual((yield* failureOf(extra(others.registrar.restore)(name, null))).reason, "Refused");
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
      yield* registrar.setNameservers(name, []);
      assert.deepStrictEqual(yield* calls, [
        ["changeNameServers", { domain: name, ns1: "ns1.example.net", ns2: "ns2.example.net" }],
        ["domainLock", { domain: name }],
        ["domainUnlock", { domain: name }],
        // Its own.
        ["changeNameServers", { domain: name, ns1: "ns1.dnsowl.com", ns2: "ns2.dnsowl.com", ns3: "ns3.dnsowl.com" }],
      ]);
    }),
  );

  it.effect("has the code for a transfer mailed", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({ retrieveAuthCode: ok() });
      assert.isNull(yield* extra(registrar.authCode)(name));
      assert.deepStrictEqual(yield* calls, [["retrieveAuthCode", { domain: name }]]);
    }),
  );

  it.effect("orders no premium name, as nobody has agreed to its price", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({});
      const failure = yield* failureOf(registrar.register({ ...alone, premium: dollars("1500") }));
      assert.strictEqual(failure.reason, "Refused");
      assert.deepStrictEqual(yield* calls, []);
    }),
  );

  it.effect("gives each role its own contact once the domain is registered", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        getDomainInfo: info(),
        contactList: ok(adaListed("1")),
        contactAdd: ok("<contact_id>2</contact_id>"),
        contactDomainAssociate: ok(),
      });
      // The domain is in the account already, as after an answer that got lost.
      yield* registrar.register(registration);
      assert.deepStrictEqual(yield* calls, [
        ["contactList", { offset: "0" }],
        ["contactAdd", graceAsked],
        ["getDomainInfo", { domain: name }],
        ["getDomainInfo", { domain: name }],
        ["contactDomainAssociate", { domain: name, technical: "2" }],
      ]);
    }),
  );

  it.effect("orders with the profile of the registrant where the roles differ", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        ...nothing,
        contactList: ok(adaListed("1") + graceListed("2")),
        registerDomain: ok(),
        transferDomain: ok(),
      });
      yield* registrar.register(registration);
      // A domain on its way has no contacts yet that could be changed, and is ordered nevertheless.
      yield* registrar.transfer(transfer);
      const orders = Array.filter(yield* calls, ([command]) => String.endsWith("Domain")(command));
      const common = {
        domain: name,
        private: "1",
        auto_renew: "0",
        ns1: "ns1.example.net",
        ns2: "ns2.example.net",
        contact_id: "1",
      };
      assert.deepStrictEqual(orders, [
        ["registerDomain", { ...common, years: "2" }],
        ["transferDomain", { ...common, auth: "base64:YSZiPWMrZA==" }],
      ]);
    }),
  );

  it.effect("orders nothing if a contact is refused", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({
        ...nothing,
        contactList: ok(adaListed("1")),
        contactAdd: told(210, "Invalid phone number"),
      });
      assert.strictEqual((yield* failureOf(registrar.register(registration))).detail, "Invalid phone number (210)");
      assert.strictEqual((yield* lastCall)[0], "contactAdd");
    }),
  );

  it.effect("tells the contact of each role", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        getDomainInfo: info({ technical: "2" }),
        contactList: ok(adaListed("1") + graceListed("2")),
      });
      const { get } = extra(registrar.contacts);
      assert.deepStrictEqual<unknown>(yield* get(name), registration.contacts);
      assert.deepStrictEqual(yield* calls, [
        ["getDomainInfo", { domain: name }],
        ["contactList", { contact_id: "1" }],
        ["contactList", { contact_id: "2" }],
      ]);
    }),
  );

  it.effect("tells a contact without what was filled in for NameSilo", () =>
    Effect.gen(function* () {
      const contactIn = Effect.fnUntraced(function* (city: string, state: string, country: string) {
        const { registrar } = yield* open({
          getDomainInfo: info(),
          contactList: ok(`<contact>
            <contact_id>1</contact_id><first_name>Ada</first_name><last_name>Ada</last_name>
            <address>1 Street</address><city>${city}</city><state>${state}</state><zip>00000</zip>
            <country>${country}</country><email>ada@example.org</email><phone>999-555-1212</phone>
          </contact>`),
        });
        return (yield* extra(registrar.contacts).get(name)).registrant;
      });
      const { address, familyName, phone } = yield* contactIn("Dubai", "Dubai", "XX");
      assert.deepStrictEqual([familyName, phone], ["", "999-555-1212"]);
      assert.deepStrictEqual(address, {
        country: "XX",
        area: "",
        locality: "Dubai",
        district: "",
        postcode: "",
        sortingCode: "",
        lines: ["1 Street"],
      });
      assert.strictEqual((yield* contactIn("Anywhere", "AZ", "US")).address.area, "AZ");
      assert.strictEqual((yield* contactIn("Anywhere", "Arizona", "US")).address.area, "AZ");
      assert.strictEqual((yield* contactIn("Anywhere", "Somewhere", "US")).address.area, "Somewhere");
    }),
  );

  it.effect("changes only the contacts that are others, and makes no profile twice", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        getDomainInfo: info(),
        contactList: ok(adaListed("1")),
        contactAdd: ok("<contact_id>2</contact_id>"),
        contactDomainAssociate: ok(),
      });
      const { set } = extra(registrar.contacts);
      yield* set(name, { registrant: ada, admin: grace, tech: grace, billing: ada }, {});
      assert.deepStrictEqual(yield* calls, [
        ["contactList", { offset: "0" }],
        ["contactAdd", graceAsked],
        ["getDomainInfo", { domain: name }],
        ["contactDomainAssociate", { domain: name, administrative: "2", technical: "2" }],
      ]);
      yield* set(name, everyRole(ada), {});
      assert.deepStrictEqual(Array.drop(yield* calls, 4), [
        ["contactList", { offset: "0" }],
        ["getDomainInfo", { domain: name }],
      ]);
    }),
  );

  it.effect("gives a domain of .us another contact when its registrant is told of differently", () =>
    Effect.gen(function* () {
      const american = Registrar.HostName.make("example.us");
      const { calls, registrar } = yield* open({
        getDomainInfo: info(),
        contactList: ok(adaListed("1")),
        contactAdd: ok("<contact_id>2</contact_id>"),
        contactDomainAssociate: ok(),
      });
      const fields = valuesOf({ us_nexus: "C12", us_purpose: "P3" });
      yield* extra(registrar.contacts).set(american, everyRole(ada), fields);
      assert.deepStrictEqual(
        Array.map(yield* calls, ([command]) => command),
        ["contactList", "contactAdd", "getDomainInfo", "contactDomainAssociate"],
      );
      const [, , , associated] = yield* calls;
      assert.deepStrictEqual(associated?.[1], { domain: american, registrant: "2" });
    }),
  );

  it.effect("looks for a profile in all pages of the list", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* play(
        {
          kind: namesilo,
          settings: { apiKey: key, sandbox: false },
          commandOf: ({ url }) => `${String.replace("/api/", "")(url.pathname)}${url.searchParams.get("offset") ?? ""}`,
          usual: ["version", "type", "key"],
        },
        {
          contactList0: ok(
            Array.join(
              Array.makeBy(1000, (index) => graceListed(`${index + 10}`)),
              "",
            ),
          ),
          contactList1000: ok(adaListed("1")),
          getDomainInfo: info(),
        },
      );
      yield* extra(registrar.contacts).set(name, everyRole(ada), {});
      assert.deepStrictEqual(
        Array.map(yield* calls, ([command]) => command),
        ["contactList0", "contactList1000", "getDomainInfo"],
      );
    }),
  );

  it.effect("tells whether the registrant has confirmed the address", () =>
    Effect.gen(function* () {
      const statusOf = Effect.fnUntraced(function* (isRequired: string, verified: string) {
        const { calls, registrar } = yield* open({
          getDomainInfo: info({ isRequired }),
          contactList: ok(adaListed("1")),
          registrantVerificationStatus: ok(verified),
        });
        const { isChanging, isVerified } = yield* extra(registrar.verification).get(name);
        assert.isFalse(isChanging);
        return { isVerified, last: Array.last(yield* calls) };
      });
      assert.isFalse((yield* statusOf("Yes", "")).isVerified);
      const confirmed = yield* statusOf(
        "No",
        addressListed("other@example.org", "No") + addressListed("Ada@example.org", "Yes"),
      );
      assert.isTrue(confirmed.isVerified);
      assert.deepStrictEqual(
        confirmed.last,
        Option.some(["registrantVerificationStatus", { email: "ada@example.org" }] as const),
      );
      // A domain whose registrant is hidden needs no confirmation.
      assert.isNull((yield* statusOf("No", addressListed("ada@example.org", "No"))).isVerified);
      assert.isNull((yield* statusOf("No", addressListed("other@example.org", "Yes"))).isVerified);
    }),
  );

  it.effect("has the registrant asked once more", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({
        getDomainInfo: info(),
        contactList: ok(adaListed("1")),
        emailVerification: ok("<message>The verification email has been sent</message>"),
      });
      yield* extra(registrar.verification).resend(name);
      assert.deepStrictEqual(yield* lastCall, ["emailVerification", { email: "ada@example.org" }]);
    }),
  );

  it.effect("tells the records, and keeps those apart that it does not know", () =>
    Effect.gen(function* () {
      const { registrar } = yield* open({ getDomainInfo: info({ nameservers: own }), dnsListRecords: zone });
      const { isServed, others, records } = yield* extra(registrar.records).get(name);
      assert.isTrue(isServed);
      assert.deepStrictEqual(records, [web, mail, text, blog]);
      assert.deepStrictEqual(others, [
        "_sip._tcp.example.co.uk SRV 5:5060:sip.example.net",
        "example.co.uk CAA 0:issue:ca.example.net",
        "elsewhere.example.net A 192.0.2.9",
        "odd.example.co.uk A not an address",
      ]);
      const elsewhere = yield* open({ getDomainInfo: info(), dnsListRecords: ok() });
      assert.deepStrictEqual(yield* extra(elsewhere.registrar.records).get(name), {
        isServed: false,
        records: [],
        others: [],
      });
    }),
  );

  it.effect("changes only the records that differ, and adds before it deletes", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        dnsListRecords: zone,
        dnsAddRecord: ok("<record_id>new</record_id>"),
        dnsUpdateRecord: ok("<record_id>new</record_id>"),
        dnsDeleteRecord: ok(),
      });
      const { set } = extra(registrar.records);
      yield* set(name, [web, mail, text, blog]);
      assert.strictEqual((yield* calls).length, 1);
      yield* set(name, [
        { ...web, address: Registrar.Ipv4.make("192.0.2.2") },
        { ...mail, priority: 20 },
        { ...blog, target: Registrar.HostName.make("other.example.net") },
        { _tag: "AAAA", host: "www", ttl: 3600, address: Registrar.Ipv6.make("2001:db8::1") },
      ]);
      assert.deepStrictEqual(Array.drop(yield* calls, 2), [
        [
          "dnsUpdateRecord",
          { domain: name, rrid: "r2", rrhost: "", rrvalue: "mail.example.net", rrdistance: "20", rrttl: "7200" },
        ],
        ["dnsUpdateRecord", { domain: name, rrid: "r4", rrhost: "blog", rrvalue: "other.example.net", rrttl: "3600" }],
        ["dnsAddRecord", { domain: name, rrtype: "A", rrhost: "", rrvalue: "192.0.2.2", rrttl: "3600" }],
        ["dnsAddRecord", { domain: name, rrtype: "AAAA", rrhost: "www", rrvalue: "2001:db8::1", rrttl: "3600" }],
        ["dnsDeleteRecord", { domain: name, rrid: "r1" }],
        ["dnsDeleteRecord", { domain: name, rrid: "r3" }],
      ]);
    }),
  );

  it.effect("makes room for an alias, and for what comes instead of one", () =>
    Effect.gen(function* () {
      const answers = { dnsListRecords: zone, dnsAddRecord: ok(), dnsDeleteRecord: ok() };
      const commandsOf = Effect.fnUntraced(function* (records: ReadonlyArray<Registrar.ZoneRecord>) {
        const { calls, registrar } = yield* open(answers);
        yield* extra(registrar.records).set(name, records);
        return Array.map(yield* calls, ([command, { rrhost, rrid }]) => [command, rrid ?? rrhost]);
      });
      const address = { _tag: "A", host: "blog", ttl: 3600, address: Registrar.Ipv4.make("192.0.2.1") } as const;
      assert.deepStrictEqual(yield* commandsOf([web, mail, text, address]), [
        ["dnsListRecords", undefined],
        ["dnsDeleteRecord", "r4"],
        ["dnsAddRecord", "blog"],
      ]);
      const alias = { ...blog, host: "note" };
      assert.deepStrictEqual(yield* commandsOf([web, mail, alias]), [
        ["dnsListRecords", undefined],
        ["dnsDeleteRecord", "r3"],
        ["dnsAddRecord", "note"],
        ["dnsDeleteRecord", "r4"],
      ]);
    }),
  );

  it.effect("changes nothing if it cannot be told of one of the records", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({});
      const call = {
        _tag: "SRV",
        host: "_sip._tcp",
        ttl: 3600,
        target: Registrar.HostName.make("sip.example.net"),
      } as const;
      const failure = yield* failureOf(
        extra(registrar.records).set(name, [web, { ...call, priority: 10, weight: 5, port: 5060 }]),
      );
      assert.strictEqual(failure.reason, "Refused");
      assert.include(failure.detail, "SRV");
      assert.deepStrictEqual(yield* calls, []);
    }),
  );

  it.effect("tells every target of a mailbox", () =>
    Effect.gen(function* () {
      const { registrar } = yield* open({ getDomainInfo: info({ nameservers: own }), listEmailForwards: forwards });
      const { forwards: known, isServed } = yield* extra(registrar.forwards).get(name);
      assert.isTrue(isServed);
      assert.deepStrictEqual(known, [
        forward("info", "ada@example.org"),
        forward("info", "grace@example.net"),
        forward("old", "ada@example.org"),
        forward("*", "ada@example.org"),
      ]);
    }),
  );

  it.effect("changes only the mailboxes that differ", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        listEmailForwards: forwards,
        configureEmailForward: ok(),
        deleteEmailForward: ok(),
      });
      const { set } = extra(registrar.forwards);
      const same = [forward("info", "grace@example.net"), forward("info", "ada@example.org")];
      yield* set(name, [...same, forward("old", "ada@example.org"), forward("*", "ada@example.org")]);
      assert.deepStrictEqual(yield* calls, [["listEmailForwards", { domain: name }]]);
      yield* set(name, [
        ...same,
        forward("sales", "ada@example.org"),
        forward("sales", "grace@example.net"),
        forward("*", "grace@example.net"),
      ]);
      assert.deepStrictEqual(Array.drop(yield* calls, 2), [
        [
          "configureEmailForward",
          { domain: name, email: "sales", forward1: "ada@example.org", forward2: "grace@example.net" },
        ],
        ["configureEmailForward", { domain: name, email: "*", forward1: "grace@example.net" }],
        ["deleteEmailForward", { domain: name, email: "old" }],
      ]);
    }),
  );

  it.effect("forwards a mailbox to five addresses at most", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({});
      const many = Array.makeBy(6, (index) => forward("info", `person${index}@example.org`));
      const { detail, reason } = yield* failureOf(extra(registrar.forwards).set(name, many));
      assert.strictEqual(reason, "Refused");
      assert.include(detail, "info");
      assert.deepStrictEqual(yield* calls, []);
    }),
  );

  it.effect("hides the registrant and shows it, which may be so already", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        addPrivacy: told(255, "Domain is already Private - No update made."),
        removePrivacy: told(256, "Domain is already Not Private - No update made."),
      });
      const hide = extra(registrar.idProtection);
      yield* hide(name, true);
      yield* hide(name, false);
      assert.deepStrictEqual(yield* calls, [
        ["addPrivacy", { domain: name }],
        ["removePrivacy", { domain: name }],
      ]);
    }),
  );

  it.effect("registers name servers below the domain, changes them and removes them", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        listRegisteredNameServers: ok(`
          <hosts><host>ns1</host><ip>192.0.2.1</ip><ip>2001:db8::1</ip></hosts>
          <hosts><host>ns2</host><ip>nowhere</ip></hosts>`),
        addRegisteredNameServer: ok(),
        modifyRegisteredNameServer: ok(),
        deleteRegisteredNameServer: ok(),
      });
      const { list, put, remove } = extra(registrar.hosts);
      const first = {
        name: Registrar.HostName.make(`ns1.${name}`),
        addresses: [Registrar.Ipv6.make("2001:db8::1"), Registrar.Ipv4.make("192.0.2.1")],
      };
      assert.deepStrictEqual(yield* list(name), [{ ...first, addresses: Array.reverse(first.addresses) }]);
      // As it is already, and not there.
      yield* put(name, first);
      yield* remove(name, Registrar.HostName.make(`ns3.${name}`));
      const address = [Registrar.Ipv4.make("192.0.2.7")];
      yield* put(name, { ...first, addresses: address });
      yield* put(name, { name: Registrar.HostName.make(`ns3.${name}`), addresses: address });
      yield* remove(name, first.name);
      assert.deepStrictEqual(
        Array.filter(yield* calls, ([command]) => command !== "listRegisteredNameServers"),
        [
          ["modifyRegisteredNameServer", { domain: name, current_host: "ns1", new_host: "ns1", ip1: "192.0.2.7" }],
          ["addRegisteredNameServer", { domain: name, new_host: "ns3", ip1: "192.0.2.7" }],
          ["deleteRegisteredNameServer", { domain: name, current_host: "ns1" }],
        ],
      );
    }),
  );

  it.effect("has the registry know the keys of a domain, and forget them", () =>
    Effect.gen(function* () {
      const digest = "3A7F91C40E5BD28644AF17E9B0C358D16E02B7D9F4138CA5570B2E61C98D4AF3";
      const { calls, registrar } = yield* open({
        dnsSecListRecords: ok(`
          <ds_record>
            <digest>${String.toLowerCase(digest)}</digest><digest_type>2</digest_type>
            <algorithm>13</algorithm><key_tag>41702</key_tag>
          </ds_record>`),
        dnsSecAddRecord: ok(),
        dnsSecDeleteRecord: ok(),
      });
      const { add, list, remove } = extra(registrar.signing);
      const held = { keyTag: 41_702, algorithm: 13, digestType: 2, digest };
      assert.deepStrictEqual(yield* list(name), [held]);
      yield* add(name, held);
      yield* remove(name, held);
      const named = { domain: name, digest, keyTag: "41702", digestType: "2", alg: "13" };
      assert.deepStrictEqual(Array.drop(yield* calls, 1), [
        ["dnsSecAddRecord", named],
        ["dnsSecDeleteRecord", named],
      ]);
    }),
  );

  it.effect("does not take a domain for one without keys whose keys nobody can read", () =>
    Effect.gen(function* () {
      const { registrar } = yield* open({
        dnsSecListRecords: ok("<ds_record><digest>none</digest><key_tag>41702</key_tag></ds_record>"),
      });
      const { reason } = yield* Effect.flip(extra(registrar.signing).list(name));
      assert.strictEqual(reason, "Unreachable");
    }),
  );

  it.effect("tells what each extension costs, in US dollars", () =>
    Effect.gen(function* () {
      const { registrar } = yield* open({
        getPrices: ok(`
          <com><registration>10.00</registration><transfer>10.40</transfer><renew>11.95</renew></com>
          <co.uk><registration>6.15</registration><transfer/><renew>much</renew></co.uk>
          <zz><registration/></zz>`),
      });
      assert.deepStrictEqual(yield* extra(registrar.prices), [
        {
          extension: Registrar.Extension.make(".com"),
          register: dollars("10.00"),
          transfer: dollars("10.40"),
          renew: dollars("11.95"),
          restore: null,
        },
        {
          extension: Registrar.Extension.make(".co.uk"),
          register: dollars("6.15"),
          transfer: null,
          renew: null,
          restore: null,
        },
      ]);
    }),
  );

  it.effect("tells which domains the account has, and when they end", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        listDomains: ok(`
          <domains>
            <domain created="2020-03-01" expires="2027-03-01">example.com</domain>
            <domain created="2020-03-01">example.net</domain>
            <domain>no name</domain>
          </domains>
          <pager><total>2</total><pageSize>500</pageSize><page>1</page></pager>`),
      });
      assert.deepStrictEqual(yield* extra(registrar.inventory), [
        { name: Registrar.HostName.make("example.com"), expiresOn, isLocked: null },
        { name: Registrar.HostName.make("example.net"), expiresOn: null, isLocked: null },
      ]);
      assert.deepStrictEqual(yield* calls, [["listDomains", { page: "1", pageSize: "500" }]]);
    }),
  );

  it.effect("tells errors that may pass from those that stay", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* reasonOf(told(201, "Internal system error")), "Unreachable");
      assert.strictEqual(yield* reasonOf({ status: 502, body: "<html>bad gateway</html>" }), "Unreachable");
      assert.strictEqual(yield* reasonOf(told(110, "Invalid API Key")), "Refused");
      assert.strictEqual(yield* reasonOf(told(261, "Domain is not available to register")), "Refused");
    }),
  );
});
