import { assert, layer } from "@effect/vitest";
import { Domain, Registrar } from "@nmnmcc/wsctl/plugin";
import { database, failureOf, Registrars, type Reply } from "@nmnmcc/wsctl/plugin/testing";
import { Array, Effect, Formatter, Record, Redacted, type Schema, String, Struct } from "effect";

import { resellerclub } from "../src/ResellerClub.ts";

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

type Fields = Readonly<Record<string, Schema.Json>>;

const open = (answers: Readonly<Record<string, Reply>>, changed: Fields = {}) =>
  play(
    {
      kind: resellerclub,
      settings: { resellerId: "4242", apiKey: key, customerId: "1001", sandbox: false, ...changed },
      // Records are asked for by kinds and pages, each of which has an answer of its own.
      commandOf: ({ url }) => {
        const command = String.replace(/^\/api\/(.*)\.json$/, "$1")(url.pathname);
        return command === "dns/manage/search-records"
          ? `${url.searchParams.get("type")} ${url.searchParams.get("page-no")}`
          : command;
      },
      usual: ["auth-userid", "api-key"],
    },
    answers,
  );

const told = (body: Schema.Json, status = 200): Reply => ({
  status,
  body: Formatter.formatJson(body),
});

/** Answers one after another, of which the last stays. */
const inTurn = (...replies: Array.NonEmptyReadonlyArray<Reply>): (() => Reply) => {
  const coming = replies.values();
  return () => coming.next().value ?? Array.lastNonEmpty(replies);
};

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
const nothing = {
  "domains/details-by-name": unknown,
  "contacts/search": told({ recsonpage: "0", recsindb: "0" }),
  "contacts/add": told(58471234),
};

const lookup = ["domains/details-by-name", { "domain-name": name, options: "All" }] as const;

const searched = [
  "contacts/search",
  {
    "customer-id": "1001",
    email: "ada@example.org",
    type: "Contact",
    status: "Active",
    "no-of-records": "50",
    "page-no": "1",
  },
] as const;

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
  // The registry of the United Kingdom has no other contacts.
  "admin-contact-id": "-1",
  "tech-contact-id": "-1",
  "billing-contact-id": "-1",
  "invoice-option": "NoInvoice",
  "purchase-privacy": "true",
  "protect-privacy": "true",
  "auto-renew": "false",
  ns: Array.make("ns1.example.net", "ns2.example.net"),
};

/** Ada and Grace as the details of a domain have them. */
const adaThere = {
  contactid: "58471234",
  name: "Ada Lovelace",
  company: "Analytical Engines Ltd",
  emailaddr: "Ada@Example.org",
  address1: "12 St James's Square",
  city: "London",
  state: "London",
  country: "GB",
  zip: "SW1Y 4JH",
  telnocc: "44",
  telno: "2071234567",
};
const graceThere = {
  ...adaThere,
  contactid: "58471235",
  name: "Grace Hopper",
  company: "N/A",
  emailaddr: "grace@example.net",
};
const withPeople = details({
  registrantcontact: adaThere,
  admincontactid: "58471234",
  admincontact: adaThere,
  techcontactid: "58471235",
  techcontact: graceThere,
  billingcontactid: "58471234",
  billingcontact: adaThere,
});

const row = (host: string, type: string, value: string, more: Fields = {}) => ({
  host,
  type,
  value,
  timetolive: "14400",
  status: "Active",
  ...more,
});
const rows = (...found: ReadonlyArray<Fields>) =>
  told({
    recsonpage: `${found.length}`,
    recsindb: `${found.length}`,
    ...Record.fromEntries(Array.map(found, (one, index) => [`${index + 1}`, one])),
  });

/** A domain that uses the DNS service, with one record of each kind and some that wsctl does not know. */
const zone = {
  "domains/details-by-name": details({ ns1: "ns1.dns.example", ns2: "ns2.dns.example" }),
  "NS 1": rows(
    row("example.co.uk", "NS", "ns1.dns.example."),
    row("@", "NS", "ns2.dns.example"),
    row("lab", "NS", "ns.lab.example"),
  ),
  "A 1": rows(row("@", "A", "192.0.2.1"), row("www", "A", "not an address")),
  "AAAA 1": rows(row("@", "AAAA", "2001:0db8:0:0:0:0:0:1")),
  "CNAME 1": rows(row("shop", "CNAME", "shops.example.net.")),
  "MX 1": rows(row("", "MX", "mail.example.net", { priority: "10" })),
  "TXT 1": rows(row("@", "TXT", "v=spf1 -all")),
  "SRV 1": rows(row("_sip._tcp.example.co.uk", "SRV", "sip.example.net", { priority: "5", weight: "1", port: "5060" })),
};
const kept = {
  a: { _tag: "A", host: "@", ttl: 14_400, address: Registrar.Ipv4.make("192.0.2.1") },
  aaaa: { _tag: "AAAA", host: "@", ttl: 14_400, address: Registrar.Ipv6.make("2001:db8::1") },
  cname: { _tag: "CNAME", host: "shop", ttl: 14_400, target: Registrar.HostName.make("shops.example.net") },
  mx: { _tag: "MX", host: "@", ttl: 14_400, target: Registrar.HostName.make("mail.example.net"), priority: 10 },
  txt: { _tag: "TXT", host: "@", ttl: 14_400, text: "v=spf1 -all" },
  srv: {
    _tag: "SRV",
    host: "_sip._tcp",
    ttl: 14_400,
    target: Registrar.HostName.make("sip.example.net"),
    priority: 5,
    weight: 1,
    port: 5060,
  },
} satisfies Record<string, Registrar.ZoneRecord>;
const recordDone = told({ status: "Success", msg: "Record added successfully" });
const changing = {
  ...zone,
  ...Record.fromEntries(
    Array.flatMap(["add", "update", "delete"], (change) =>
      Array.map(["ipv4", "ipv6", "cname", "mx", "txt", "srv"], (kind) => [
        `dns/manage/${change}-${kind}-record`,
        recordDone,
      ]),
    ),
  ),
};
/** What was asked of the DNS service apart from what is there. */
const changesIn = <A extends readonly [command: string, parameters: unknown]>(calls: ReadonlyArray<A>) =>
  Array.filter(calls, ([command]) => String.startsWith("dns/")(command));

const reasonOf = Effect.fnUntraced(function* (reply: Reply) {
  const { registrar } = yield* open({ "domains/details-by-name": reply });
  const { detail, reason } = yield* failureOf(registrar.find(name));
  assert.notInclude(detail, key);
  return reason;
});

/** An order as a search tells of it. */
const listed = (description: string, status: string, rest: Readonly<Record<string, string>> = {}) => ({
  "entity.description": description,
  "entity.currentstatus": status,
  ...rest,
});

layer(database())("ResellerClub", (it) => {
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
        { "domains/details-by-name": details({ ns2: "ns3.example.net" }), "domains/modify-ns": done },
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
          "other.io": {
            classkey: "dotio",
            status: "available",
            costHash: { create: "1500.00", sellingCurrencySymbol: "USD" },
          },
          "odd.com": "busy",
        }),
        "domains/premium-check": told({
          premium: "true",
          costHash: { create: "1500.00", renew: "1500.00", sellingCurrencySymbol: "USD" },
          resellerCostPriceHash: { create: "1200.50", renew: "1100", sellingCurrencySymbol: "USD" },
        }),
      });
      const [com, uk, io, net] = [
        Registrar.HostName.make("example.com"),
        Registrar.HostName.make("example.co.uk"),
        Registrar.HostName.make("other.io"),
        Registrar.HostName.make("example.net"),
      ];
      assert.deepStrictEqual(yield* registrar.check([com, uk, io, net, com]), [
        { name: com, isAvailable: true, premium: null },
        { name: uk, isAvailable: false, premium: null },
        {
          name: io,
          isAvailable: true,
          premium: { register: dollars("1200.50"), renew: dollars("1100") },
        },
        { name: net, isAvailable: false, premium: null },
        { name: com, isAvailable: true, premium: null },
      ]);
      assert.deepStrictEqual(yield* calls, [
        ["domains/available", { "domain-name": "example", tlds: ["com", "co.uk", "net"] }],
        ["domains/available", { "domain-name": "other", tlds: "io" }],
        ["domains/premium-check", { "domain-name": "other.io" }],
      ]);
    }),
  );

  it.effect("asks for few extensions at once, and offers no name at a price that nobody tells", () =>
    Effect.gen(function* () {
      const names = Array.map(["com", "net", "org", "info", "biz", "club"], (extension) =>
        Registrar.HostName.make(`example.${extension}`),
      );
      const { calls, registrar } = yield* open({
        "domains/available": told({
          "example.com": { status: "available", costHash: { create: "99" } },
          "example.club": { status: "available", costHash: { early_access_fee: { "1": "500" } } },
        }),
        "domains/premium-check": told({ status: "ERROR", message: "Try later" }),
      });
      const checked = yield* registrar.check(names);
      assert.deepStrictEqual(checked[0], {
        name: Registrar.HostName.make("example.com"),
        isAvailable: true,
        premium: { register: null, renew: null },
      });
      assert.strictEqual(checked[5]?.isAvailable, false);
      const asked = Array.filter(yield* calls, ([command]) => command === "domains/available");
      assert.deepStrictEqual(
        Array.map(asked, ([, { tlds }]) => tlds),
        [["com", "net", "org", "info", "biz"], "club"],
      );
    }),
  );

  it.effect("registers a domain with a contact of its own", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({ ...nothing, "domains/register": done });
      yield* registrar.register(registration);
      assert.deepStrictEqual(yield* calls, [
        lookup,
        searched,
        ["contacts/add", contact],
        ["domains/register", { ...ordered, years: "2" }],
      ]);
    }),
  );

  it.effect("takes contacts that are there already, and one for the same person in many roles", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        ...nothing,
        "contacts/search": told({
          recsonpage: "2",
          recsindb: "2",
          "1": { "entity.entityid": "7", "contact.name": "Ada Lovelace", "contact.emailaddr": "ada@example.org" },
          "2": {
            "entity.entityid": "58470000",
            "entity.currentstatus": "Active",
            ...Record.fromEntries(
              Array.map(Record.toEntries(Struct.omit(adaThere, ["contactid"])), ([field, value]) => [
                `contact.${field}`,
                value,
              ]),
            ),
          },
        }),
        "domains/register": done,
      });
      yield* registrar.register({ ...registration, name: Registrar.HostName.make("example.com") });
      const all = yield* calls;
      assert.deepStrictEqual(
        Array.map(all, ([command]) => command),
        ["domains/details-by-name", "contacts/search", "contacts/search", "contacts/add", "domains/register"],
      );
      assert.deepInclude(all[4]?.[1], {
        "reg-contact-id": "58470000",
        "admin-contact-id": "58470000",
        "tech-contact-id": "58471234",
        "billing-contact-id": "58470000",
      });
    }),
  );

  it.effect("tells the registry of .us what it asks, with a contact that nobody has yet", () =>
    Effect.gen(function* () {
      const american = Registrar.HostName.make("example.us");
      const fields = valuesOf({ us_nexus: "C21", us_purpose: "P1" });
      const attributes = {
        "attr-name1": "category",
        "attr-value1": "C21",
        "attr-name2": "purpose",
        "attr-value2": "P1",
      };
      const { calls, registrar } = yield* open({ ...nothing, "domains/register": done });
      yield* registrar.register({ ...registration, contacts: everyRole(ada), name: american, fields });
      const [, added, registering] = yield* calls;
      assert.deepStrictEqual(added, ["contacts/add", { ...contact, ...attributes }]);
      assert.strictEqual(registering?.[1]["reg-contact-id"], "58471234");
      const running = yield* open({
        "domains/details-by-name": withPeople,
        "contacts/add": told(58471299),
        "domains/modify-contact": done,
      });
      // The contact that is there may be known to the registry for something else, which ResellerClub does not tell.
      yield* extra(running.registrar.contacts).set(american, everyRole(ada), fields);
      const [, another, modified] = yield* running.calls;
      assert.deepStrictEqual(another, ["contacts/add", { ...contact, ...attributes }]);
      assert.strictEqual(modified?.[1]["reg-contact-id"], "58471299");
    }),
  );

  it.effect("tells the registry of .au what it asks with the registration, and nothing with a transfer", () =>
    Effect.gen(function* () {
      const australian = Registrar.HostName.make("example.com.au");
      const fields = valuesOf({
        au_id_type: "TM",
        au_id: "1234567",
        au_eligibility_type: "Trademark Owner",
        au_eligibility_name: "Analytical Engines Ltd",
        au_registrant_name: "Ada Lovelace",
        au_policy_reason: "1",
        au_warranty: true,
      });
      const { lastCall, registrar } = yield* open({
        ...nothing,
        "domains/register": done,
        "domains/transfer": done,
      });
      const contacts = everyRole(ada);
      yield* registrar.register({ ...registration, contacts, name: australian, fields });
      const [, parameters] = yield* lastCall;
      const attributes = Array.map(Array.range(1, 7), (index) => [
        parameters[`attr-name${index}`],
        parameters[`attr-value${index}`],
      ]);
      assert.sameDeepMembers(attributes, [
        ["id-type", "TM"],
        ["id", "1234567"],
        ["eligibilityType", "Trademark Owner"],
        ["eligibilityName", "Analytical Engines Ltd"],
        ["registrantName", "Ada Lovelace"],
        ["policyReason", "1"],
        ["isAUWarranty", "true"],
      ]);
      yield* registrar.transfer({ ...transfer, contacts, name: australian, fields });
      assert.notProperty((yield* lastCall)[1], "attr-name1");
    }),
  );

  it.effect("tells the language of a name as its registry calls it", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({ ...nothing, "domains/register": done });
      const languageOf = Effect.fnUntraced(function* (domain: string, language: Registrar.NameLanguage) {
        yield* registrar.register({ ...registration, name: Registrar.HostName.make(domain), language });
        const [, { "attr-name1": attribute, "attr-value1": value }] = yield* lastCall;
        assert.strictEqual(attribute, "idnLanguageCode");
        return value;
      });
      assert.strictEqual(yield* languageOf("xn--bcher-kva.com", "de"), "ger");
      assert.strictEqual(yield* languageOf("xn--bcher-kva.de", "de"), "de");
      assert.strictEqual(yield* languageOf("xn--bcher-kva.biz", "ja"), "jp");
      assert.strictEqual(yield* languageOf("xn--bcher-kva.org", "zh"), "zh-cn");
      assert.strictEqual(yield* languageOf("xn--bcher-kva.us.com", "ru"), "cyr");
      assert.strictEqual(yield* languageOf("xn--bcher-kva.us.com", "de"), "lat");
      assert.strictEqual(yield* languageOf("xn--bcher-kva.eu", "fr"), "latin");
    }),
  );

  it.effect("buys a premium name for no more than was accepted", () =>
    Effect.gen(function* () {
      const { calls, lastCall, registrar } = yield* open({
        ...nothing,
        "domains/premium-check": told({ premium: "true", resellerCostPriceHash: { create: "1200.50", renew: "90" } }),
        "resellers/details": told({ resellerid: "4242", parentsellingcurrencysymbol: "USD" }),
        "domains/register": done,
      });
      const buy = (amount: string) => registrar.register({ ...registration, premium: dollars(amount), language: "en" });
      assert.strictEqual((yield* failureOf(buy("1200.49"))).reason, "Refused");
      assert.notInclude(
        Array.map(yield* calls, ([command]) => command),
        "contacts/add",
      );
      yield* buy("1200.50");
      assert.deepInclude((yield* lastCall)[1], {
        "attr-name1": "idnLanguageCode",
        "attr-value1": "en",
        "attr-name2": "premium",
        "attr-value2": "true",
      });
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
        contacts: everyRole(
          placed({
            ...ada,
            givenName: "太郎",
            familyName: "山田",
            organization: "",
            address: { ...ada.address, country: Domain.CountryCode.make("JP"), area: "13", locality: "", postcode: "" },
          }),
        ),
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

  it.effect("orders no domain twice, and tells of one that the registry has not given yet", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        "domains/details-by-name": told({ orderid: 1, currentstatus: "InActive", actiontype: "AddNewDomain" }),
      });
      yield* registrar.register(registration);
      assert.deepStrictEqual(yield* calls, [lookup]);
      assert.deepStrictEqual(yield* registrar.find(name), {
        status: "pending_registration",
        expiresOn: null,
        nameservers: [],
        isLocked: null,
      });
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
      const renewal = { name, years: 3, expiresOn, premium: null };
      yield* before.registrar.renew(renewal);
      assert.deepStrictEqual(yield* before.lastCall, [
        "domains/renew",
        {
          "order-id": "62000001",
          years: "3",
          "exp-date": "1803895200",
          "invoice-option": "NoInvoice",
          "purchase-privacy": "false",
          "auto-renew": "false",
        },
      ]);
      const after = yield* open({ "domains/details-by-name": details({ endtime: 1898589600 }) });
      yield* after.registrar.renew(renewal);
      assert.deepStrictEqual(yield* after.calls, [lookup]);
    }),
  );

  it.effect("renews a premium name for no more than was accepted, and what hides its registrant", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({
        "domains/details-by-name": details({ isprivacyprotected: "true" }),
        "domains/premium-check": told({
          premium: "true",
          resellerCostPriceHash: { create: "1200.50", renew: "90", sellingCurrencySymbol: "USD" },
        }),
        "domains/renew": done,
      });
      const renew = (amount: string) => registrar.renew({ name, years: 1, expiresOn, premium: dollars(amount) });
      assert.strictEqual((yield* failureOf(renew("89.99"))).reason, "Refused");
      yield* renew("90");
      assert.deepInclude((yield* lastCall)[1], {
        "purchase-privacy": "true",
        "attr-name1": "premium",
        "attr-value1": "true",
      });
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
        nameservers: [Registrar.HostName.make("ns1.example.net")],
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
      const code = yield* extra(known.registrar.authCode)(name);
      assert.strictEqual(code && Redacted.value(code), "Xy9&k#2");
      const secretive = yield* open({ "domains/details-by-name": told({ orderid: "1", currentstatus: "Active" }) });
      assert.strictEqual((yield* failureOf(extra(secretive.registrar.authCode)(name))).reason, "Refused");
    }),
  );

  it.effect("leads a domain back to the name servers of the customer, and nowhere twice", () =>
    Effect.gen(function* () {
      const known = yield* open({
        "domains/details-by-name": details(),
        "domains/customer-default-ns": told(["ns1.parked.example", "ns2.parked.example"]),
        "domains/modify-ns": done,
      });
      yield* known.registrar.setNameservers(name, Array.reverse(registration.nameservers));
      assert.deepStrictEqual(yield* known.calls, [lookup]);
      yield* known.registrar.setNameservers(name, []);
      assert.deepStrictEqual(Array.drop(yield* known.calls, 2), [
        ["domains/customer-default-ns", { "customer-id": "1001" }],
        ["domains/modify-ns", { "order-id": "62000001", ns: ["ns1.parked.example", "ns2.parked.example"] }],
      ]);
      const none = yield* open({ "domains/details-by-name": details(), "domains/customer-default-ns": told([]) });
      assert.strictEqual((yield* failureOf(none.registrar.setNameservers(name, []))).reason, "Refused");
    }),
  );

  it.effect("tells the contacts in the form of wsctl, and changes them once", () =>
    Effect.gen(function* () {
      const { calls, lastCall, registrar } = yield* open({
        ...nothing,
        "domains/details-by-name": withPeople,
        "contacts/add": told(58471299),
        "domains/modify-contact": done,
      });
      const contacts = extra(registrar.contacts);
      const recorded = yield* contacts.get(name);
      assert.deepStrictEqual(recorded.registrant, { ...ada, email: "Ada@Example.org" });
      assert.deepStrictEqual(recorded.tech, { ...grace });
      assert.deepStrictEqual(recorded.billing, recorded.registrant);
      yield* contacts.set(name, registration.contacts, {});
      assert.deepStrictEqual(yield* calls, [lookup, lookup]);
      yield* contacts.set(name, { ...registration.contacts, tech: { ...grace, familyName: "Murray" } }, {});
      assert.deepStrictEqual(yield* lastCall, [
        "domains/modify-contact",
        {
          "order-id": "62000001",
          "reg-contact-id": "58471234",
          "admin-contact-id": "58471234",
          "tech-contact-id": "58471299",
          "billing-contact-id": "58471234",
        },
      ]);
    }),
  );

  it.effect("leaves the roles empty that a registry does not have", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({
        ...nothing,
        "domains/details-by-name": details({ registrantcontact: adaThere, admincontactid: "-1" }),
        "contacts/add": told(58471299),
        "domains/modify-contact": done,
      });
      const contacts = extra(registrar.contacts);
      const recorded = yield* contacts.get(name);
      assert.deepStrictEqual(recorded.admin, recorded.registrant);
      yield* contacts.set(name, everyRole(grace), {});
      assert.deepStrictEqual((yield* lastCall)[1], {
        "order-id": "62000001",
        "reg-contact-id": "58471299",
        "admin-contact-id": "-1",
        "tech-contact-id": "-1",
        "billing-contact-id": "-1",
      });
    }),
  );

  it.effect("tells whether the registrant is verified, and asks once more", () =>
    Effect.gen(function* () {
      const verificationOf = Effect.fnUntraced(function* (status: string, change: Reply) {
        const { registrar } = yield* open({
          "domains/details-by-name": details({ raaVerificationStatus: status }),
          "domains/irtp/verification/details": change,
        });
        return yield* extra(registrar.verification).get(name);
      });
      const none = told({ status: "ERROR", message: "No verification found" });
      assert.deepStrictEqual(yield* verificationOf("Verified", none), { isVerified: true, isChanging: false });
      assert.deepStrictEqual(yield* verificationOf("Suspended", none), { isVerified: false, isChanging: false });
      assert.deepStrictEqual(yield* verificationOf("NA", told({ "task-status": "APPROVED" })), {
        isVerified: null,
        isChanging: false,
      });
      assert.deepStrictEqual(yield* verificationOf("Pending", told({ "task-status": "PENDING" })), {
        isVerified: false,
        isChanging: true,
      });
      const sent = yield* open({
        "domains/details-by-name": details(),
        "domains/raa/resend-verification": told(true),
      });
      yield* extra(sent.registrar.verification).resend(name);
      assert.deepStrictEqual(yield* sent.lastCall, ["domains/raa/resend-verification", { "order-id": "62000001" }]);
      const not = yield* open({
        "domains/details-by-name": details(),
        "domains/raa/resend-verification": told(false),
      });
      assert.strictEqual((yield* failureOf(extra(not.registrar.verification).resend(name))).reason, "Refused");
    }),
  );

  it.effect("tells the records of a domain, with those that it does not know among the others", () =>
    Effect.gen(function* () {
      const { registrar } = yield* open(zone);
      assert.deepStrictEqual(yield* extra(registrar.records).get(name), {
        isServed: true,
        records: [kept.a, kept.aaaa, kept.cname, kept.mx, kept.txt, kept.srv],
        others: ["@ NS ns1.dns.example.", "@ NS ns2.dns.example", "lab NS ns.lab.example", "www A not an address"],
      });
      const elsewhere = yield* open({ ...zone, "domains/details-by-name": details() });
      assert.isFalse((yield* extra(elsewhere.registrar.records).get(name)).isServed);
      const bare = yield* open({
        ...zone,
        "NS 1": rows(),
        "domains/customer-default-ns": told(["ns1.dns.example", "ns2.dns.example"]),
      });
      assert.isTrue((yield* extra(bare.registrar.records).get(name)).isServed);
    }),
  );

  it.effect("reads all pages of the records", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        ...zone,
        "TXT 1": told({ recsonpage: "1", recsindb: "51", "1": row("@", "TXT", "one") }),
        "TXT 2": told({ recsonpage: "1", recsindb: "51", "51": row("@", "TXT", "two") }),
      });
      const { records } = yield* extra(registrar.records).get(name);
      assert.deepStrictEqual(
        Array.flatMap(records ?? [], (record) => (record._tag === "TXT" ? [record.text] : [])),
        ["one", "two"],
      );
      assert.notInclude(
        Array.map(yield* calls, ([command]) => command),
        "TXT 3",
      );
    }),
  );

  it.effect("activates the DNS service when it does not know the domain", () =>
    Effect.gen(function* () {
      const authorities = inTurn(told({ error: "You are not allowed to perform this action" }), zone["NS 1"]);
      const { calls, registrar } = yield* open({
        ...zone,
        "dns/activate": told({ status: "Success" }),
        get "NS 1"() {
          return authorities();
        },
      });
      assert.lengthOf((yield* extra(registrar.records).get(name)).records ?? [], 6);
      assert.deepStrictEqual(changesIn(yield* calls), [["dns/activate", { "order-id": "62000001" }]]);
    }),
  );

  it.effect("changes only the records that differ, and deletes last", () =>
    Effect.gen(function* () {
      const same = yield* open(changing);
      const all = [kept.a, kept.aaaa, kept.cname, kept.mx, kept.txt, kept.srv];
      yield* extra(same.registrar.records).set(name, all);
      assert.deepStrictEqual(changesIn(yield* same.calls), []);

      const { calls, registrar } = yield* open(changing);
      yield* extra(registrar.records).set(name, [
        { ...kept.a, address: Registrar.Ipv4.make("192.0.2.2"), ttl: 60 },
        kept.aaaa,
        { ...kept.cname, target: Registrar.HostName.make("new.example.net") },
        { ...kept.mx, priority: 20 },
        kept.txt,
        { ...kept.srv, port: 5061 },
      ]);
      const domain = { "domain-name": name };
      const service = { ...domain, host: "_sip._tcp.example.co.uk", value: "sip.example.net", weight: "1" };
      assert.deepStrictEqual(changesIn(yield* calls), [
        [
          "dns/manage/update-cname-record",
          {
            ...domain,
            host: "shop",
            "current-value": "shops.example.net.",
            "new-value": "new.example.net",
            ttl: "14400",
          },
        ],
        [
          "dns/manage/update-mx-record",
          {
            ...domain,
            host: "@",
            "current-value": "mail.example.net",
            "new-value": "mail.example.net",
            ttl: "14400",
            priority: "20",
          },
        ],
        // No time below two hours is possible.
        ["dns/manage/add-ipv4-record", { ...domain, host: "@", value: "192.0.2.2", ttl: "7200" }],
        ["dns/manage/add-srv-record", { ...service, port: "5061", ttl: "14400", priority: "5" }],
        ["dns/manage/delete-ipv4-record", { ...domain, host: "@", value: "192.0.2.1" }],
        ["dns/manage/delete-srv-record", { ...service, port: "5060" }],
      ]);
    }),
  );

  it.effect("makes room for an alias before it adds it", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        ...changing,
        "A 1": rows(row("www", "A", "192.0.2.1"), row("old", "A", "192.0.2.1")),
      });
      yield* extra(registrar.records).set(name, [
        { ...kept.cname, host: "www" },
        kept.aaaa,
        kept.cname,
        kept.mx,
        kept.txt,
        kept.srv,
      ]);
      assert.deepStrictEqual(
        Array.map(changesIn(yield* calls), ([command]) => command),
        ["dns/manage/delete-ipv4-record", "dns/manage/add-cname-record", "dns/manage/delete-ipv4-record"],
      );
    }),
  );

  it.effect("changes no records if it cannot keep one of them, and says why one was refused", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open(changing);
      const redirect: Registrar.ZoneRecord = {
        _tag: "Redirect",
        host: "@",
        ttl: 14_400,
        url: new URL("https://example.org/"),
        isPermanent: true,
      };
      assert.strictEqual((yield* failureOf(extra(registrar.records).set(name, [redirect]))).reason, "Unsupported");
      assert.deepStrictEqual(yield* calls, []);
      const strict = yield* open({
        ...changing,
        "dns/manage/add-ipv4-record": told({ status: "Failed", msg: "Invalid IP" }),
      });
      const another = { ...kept.a, host: "www" };
      assert.deepStrictEqual(yield* failureOf(extra(strict.registrar.records).set(name, [another])), {
        reason: "Refused",
        detail: "Invalid IP",
      });
      assert.notInclude(
        Array.map(yield* strict.calls, ([command]) => command),
        "dns/manage/delete-ipv4-record",
      );
    }),
  );

  it.effect("hides the registrant, and buys what is needed for it", () =>
    Effect.gen(function* () {
      const shown = yield* open({
        "domains/details-by-name": details(),
        "domains/modify-privacy-protection": done,
      });
      const hide = extra(shown.registrar.idProtection);
      yield* hide(name, false);
      assert.deepStrictEqual(yield* shown.calls, [lookup]);
      yield* hide(name, true);
      assert.deepStrictEqual(yield* shown.lastCall, [
        "domains/modify-privacy-protection",
        { "order-id": "62000001", "protect-privacy": "true", reason: "The registrant wants to be hidden." },
      ]);
      const modified = inTurn(told({ status: "ERROR", message: "Privacy Protection is not purchased" }), done);
      const bare = yield* open({
        "domains/details-by-name": details(),
        "domains/purchase-privacy": done,
        get "domains/modify-privacy-protection"() {
          return modified();
        },
      });
      yield* extra(bare.registrar.idProtection)(name, true);
      assert.deepStrictEqual(
        Array.map(yield* bare.calls, ([command]) => command),
        [
          "domains/details-by-name",
          "domains/modify-privacy-protection",
          "domains/purchase-privacy",
          "domains/details-by-name",
          "domains/modify-privacy-protection",
        ],
      );
    }),
  );

  it.effect("keeps the name servers below a domain, changing only what differs", () =>
    Effect.gen(function* () {
      const ns1 = Registrar.HostName.make("ns1.example.co.uk");
      const { calls, registrar } = yield* open({
        "domains/details-by-name": details({
          cns: { "ns1.example.co.uk": ["192.0.2.1", "192.0.2.2"], "ns2.example.co.uk": [], "not a name": ["x"] },
        }),
        "domains/add-cns": done,
        "domains/modify-cns-ip": done,
        "domains/delete-cns-ip": done,
      });
      const hosts = extra(registrar.hosts);
      const [one, two, three, four] = [
        Registrar.Ipv4.make("192.0.2.1"),
        Registrar.Ipv4.make("192.0.2.2"),
        Registrar.Ipv4.make("192.0.2.3"),
        Registrar.Ipv6.make("2001:db8::4"),
      ];
      assert.deepStrictEqual(yield* hosts.list(name), [{ name: ns1, addresses: [one, two] }]);
      yield* hosts.put(name, { name: ns1, addresses: [two, one] });
      yield* hosts.put(name, { name: ns1, addresses: [one, three, four] });
      yield* hosts.put(name, { name: ns1, addresses: [two] });
      yield* hosts.remove(name, ns1);
      yield* hosts.remove(name, Registrar.HostName.make("ns2.example.co.uk"));
      const host = { "order-id": "62000001", cns: ns1 };
      assert.deepStrictEqual(
        Array.filter(yield* calls, ([command]) => command !== "domains/details-by-name"),
        [
          ["domains/modify-cns-ip", { ...host, "old-ip": two, "new-ip": three }],
          ["domains/add-cns", { ...host, ip: four }],
          ["domains/delete-cns-ip", { ...host, ip: one }],
          ["domains/delete-cns-ip", { ...host, ip: [one, two] }],
        ],
      );
    }),
  );

  it.effect("releases a domain to the tag of another registrar", () =>
    Effect.gen(function* () {
      const { lastCall, registrar } = yield* open({
        "domains/details-by-name": details(),
        "domains/uk/release": done,
      });
      const release = extra(registrar.release);
      yield* release(name, "EXAMPLE");
      assert.deepStrictEqual(yield* lastCall, ["domains/uk/release", { "order-id": "62000001", "new-tag": "EXAMPLE" }]);
      yield* release(name, "AB");
      assert.strictEqual((yield* lastCall)[1]["new-tag"], "#AB");
    }),
  );

  it.effect("gives a domain up and gets it back, each once", () =>
    Effect.gen(function* () {
      const active = yield* open({ "domains/details-by-name": details(), "domains/delete": done });
      yield* extra(active.registrar.restore)(name, null);
      yield* extra(active.registrar.removal)(name);
      assert.deepStrictEqual(yield* active.calls, [lookup, lookup, ["domains/delete", { "order-id": "62000001" }]]);
      const gone = yield* open({
        "domains/details-by-name": details({ currentstatus: "Pending Delete Restorable" }),
        "domains/restore": done,
      });
      yield* extra(gone.registrar.removal)(name);
      const failure = yield* failureOf(extra(gone.registrar.restore)(name, dollars("80")));
      assert.strictEqual(failure.reason, "Unsupported");
      yield* extra(gone.registrar.restore)(name, null);
      assert.deepStrictEqual(yield* gone.calls, [
        lookup,
        lookup,
        lookup,
        ["domains/restore", { "order-id": "62000001", "invoice-option": "NoInvoice" }],
      ]);
    }),
  );

  it.effect("tells the prices of the extensions that it knows by their products", () =>
    Effect.gen(function* () {
      const { registrar } = yield* open({
        "resellers/details": told({ resellerid: "4242", parentsellingcurrencysymbol: "USD", pin: "1234" }),
        "products/reseller-cost-price": told({
          domcno: {
            addnewdomain: { "1": "9.1", "2": "18.2" },
            addtransferdomain: { "1": "9.05" },
            renewdomain: { "1": 10 },
            restoredomain: { "1": "0.0" },
          },
          thirdleveldotnz: { addnewdomain: { "1": "20" } },
          dotclub: "free",
          webhosting: { "1": "3" },
        }),
      });
      const newZealand = { register: dollars("20"), transfer: null, renew: null, restore: null };
      assert.deepStrictEqual(yield* extra(registrar.prices), [
        {
          extension: Registrar.Extension.make(".com"),
          register: dollars("9.1"),
          transfer: dollars("9.05"),
          renew: dollars("10"),
          restore: null,
        },
        { extension: Registrar.Extension.make(".co.nz"), ...newZealand },
        { extension: Registrar.Extension.make(".net.nz"), ...newZealand },
        { extension: Registrar.Extension.make(".org.nz"), ...newZealand },
      ]);
    }),
  );

  it.effect("tells which domains the account has, without those that are deleted", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        "domains/search": told({
          recsonpage: "3",
          recsindb: "3",
          "1": listed("example.com", "Active", { "orders.endtime": "1803895200", "orders.transferlock": "true" }),
          "2": listed("example.net", "InActive"),
          "3": listed("example.org", "Deleted", { "orders.endtime": "1803895200" }),
        }),
      });
      assert.deepStrictEqual(yield* extra(registrar.inventory), [
        { name: Registrar.HostName.make("example.com"), expiresOn, isLocked: true },
        { name: Registrar.HostName.make("example.net"), expiresOn: null, isLocked: null },
      ]);
      assert.deepStrictEqual(yield* calls, [["domains/search", { "no-of-records": "500", "page-no": "1" }]]);
    }),
  );

  it.effect("suggests names that are free", () =>
    Effect.gen(function* () {
      const { calls, registrar } = yield* open({
        "domains/v5/suggest-names": told({
          "blue-cafe.com": { status: "available" },
          "bluecafe.com": { status: "regthroughothers" },
          "bluecafe.org": { status: "available" },
          "not a name": { status: "available" },
          "mybluecafe.com": { status: "available" },
          "bluecafes.net": { status: "available" },
        }),
      });
      const suggest = extra(registrar.suggestions);
      const extensions = [Registrar.Extension.make(".com"), Registrar.Extension.make(".net")];
      assert.deepStrictEqual(yield* suggest("  Blue & Café!", extensions, 2), [
        Registrar.HostName.make("blue-cafe.com"),
        Registrar.HostName.make("mybluecafe.com"),
      ]);
      const asked = [
        "domains/v5/suggest-names",
        { keyword: "Blue Cafe", "tld-only": Array.make("com", "net"), "exact-match": "false", adult: "false" },
      ] as const;
      assert.deepStrictEqual(yield* calls, [asked]);
      assert.deepStrictEqual(yield* suggest("カフェ", extensions, 2), []);
      assert.deepStrictEqual(yield* suggest("cafe", [], 2), []);
      assert.deepStrictEqual(yield* calls, [asked]);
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
