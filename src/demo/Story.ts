/**
 * What happened before someone opens the demo: a hosting company has been in
 * business for some months. Customers came, most of them paid, and wsctl did the
 * rest. All of it went through the API or came by mail.
 */
import * as Antom from "@nmnmcc/wsctl-alipay-global/fake";
import { Array, DateTime, Duration, Effect, Option, pipe, Record, Redacted, Schema, Stream } from "effect";
import { HttpClientRequest } from "effect/http";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { Agreed } from "#domain/Discount";
import { AccountInput } from "#domain/Modules";
import { IssueSummaryInput, IssueUpdateInput, NetworkIssueInput } from "#domain/NetworkIssues";
import { Placement } from "#domain/Orders";
import { usualWay } from "#domain/Payments";
import { Cancellation } from "#domain/Services";
import { CurrencyCode, type HostName, Slug } from "#domain/Text";
import type { ChangeStart } from "#domain/Vocabulary";
import { ForwardsChange, ZoneChange } from "#domain/Zone";
import * as Inbound from "#server/Inbound";

import * as Bank from "./Bank.ts";
import { type Browser, given, open, signIn } from "./Browser.ts";
import { Channels, pay, putEarlier, scan } from "./Elsewhere.ts";
import { furnish, people, placeHosting, signUp, staffEmail } from "./Sample.ts";
import { passDay, settled, wait } from "./Time.ts";
import { World } from "./World.ts";

type Place = readonly [
  country: string,
  postcode: string,
  locality: string,
  line: string,
  area?: string,
  district?: string,
];

interface Newcomer {
  readonly name: string;
  readonly company?: string;
  readonly taxId?: string;
  readonly email: string;
  readonly language: "de" | "en" | "fr" | "ja" | "pt-BR" | "zh-Hans" | "zh-Hant";
  readonly currency: "EUR" | "JPY" | "USD";
  readonly place: Place;
  readonly product: "business" | "starter" | "vps-s";
  readonly domain: string;
  /**
   * By card, which is charged by itself from then on, by a bank transfer that
   * takes some days, by card but not any more, or for a year at once by
   * scanning a code with Alipay.
   */
  readonly pays: "card" | "once" | "transfer" | "scan";
  /** How they found the operator, if they say so. */
  readonly origin?: "event" | "recommendation" | "search";
}

/** The addresses of somebody who signs up a second time. */
const twice = { first: "priya@example.com", again: "priya.raman@example.org" };
/** The address of somebody who does not stay, and wants to be forgotten. */
const leaving = "sanne@example.com";

/** They come one after the other, with some days between them. */
const newcomers: ReadonlyArray<Newcomer> = [
  {
    name: "Amélie Laurent",
    company: "Atelier Laurent",
    taxId: "FR 00 123456789",
    email: "amelie.laurent@example.com",
    language: "fr",
    currency: "EUR",
    place: ["FR", "69001", "Lyon", "12 rue de la République"],
    product: "business",
    domain: "atelier-laurent.example",
    pays: "card",
    origin: "recommendation",
  },
  {
    name: "佐藤健",
    email: "ken.sato@example.com",
    language: "ja",
    currency: "JPY",
    place: ["JP", "530-0001", "", "大阪市北区梅田3-1-3", "27"],
    product: "starter",
    domain: "sato-cafe.example",
    pays: "card",
    origin: "search",
  },
  {
    name: "Thandiwe Nkosi",
    company: "Nkosi & Daughters",
    email: "thandiwe@example.com",
    language: "en",
    currency: "USD",
    place: ["ZA", "2196", "Johannesburg", "28 Rivonia Road"],
    product: "business",
    domain: "nkosi.example",
    pays: "card",
    origin: "search",
  },
  {
    name: "陳怡君",
    email: "yichun@example.com",
    language: "zh-Hant",
    currency: "USD",
    place: ["TW", "110", "信義區", "市府路45號", "TPE"],
    product: "starter",
    domain: "yichun-photo.example",
    pays: "transfer",
  },
  {
    name: "Rafael Oliveira",
    company: "Oliveira Contabilidade",
    email: "rafael@example.com",
    language: "pt-BR",
    currency: "USD",
    place: ["BR", "20040-002", "Rio de Janeiro", "Rua da Assembleia, 10", "RJ", "Centro"],
    product: "vps-s",
    domain: "oliveira.example",
    pays: "card",
    origin: "event",
  },
  {
    name: "Jonas Weber",
    email: "jonas@example.com",
    language: "de",
    currency: "EUR",
    place: ["AT", "1010", "Wien", "Graben 21"],
    product: "starter",
    domain: "jonas-weber.example",
    pays: "once",
  },
  {
    name: "李伟",
    company: "伟杰设计",
    email: "liwei@example.com",
    language: "zh-Hans",
    currency: "USD",
    place: ["CN", "200120", "上海市", "世纪大道100号", "31", "浦东新区"],
    product: "business",
    domain: "weijie.example",
    pays: "scan",
    origin: "recommendation",
  },
  {
    name: "Priya Raman",
    email: twice.first,
    language: "en",
    currency: "USD",
    place: ["IN", "560001", "Bengaluru", "14 Church Street", "KA"],
    product: "vps-s",
    domain: "raman.example",
    pays: "card",
    origin: "search",
  },
  {
    name: "中村葵",
    company: "株式会社あおぞら",
    email: "aoi@example.com",
    language: "ja",
    currency: "JPY",
    place: ["JP", "460-0008", "", "名古屋市中区栄2-10-1", "23"],
    product: "business",
    domain: "aozora.example",
    pays: "transfer",
  },
  {
    name: "Camille Dubois",
    email: "camille@example.com",
    language: "fr",
    currency: "EUR",
    place: ["BE", "1000", "Bruxelles", "Rue Neuve 45"],
    product: "starter",
    domain: "camille-cuisine.example",
    pays: "card",
  },
  {
    name: "Miguel Santos",
    email: "miguel@example.com",
    language: "en",
    currency: "EUR",
    place: ["PT", "1100-148", "Lisboa", "Rua Augusta 110"],
    product: "starter",
    domain: "santos-surf.example",
    pays: "card",
  },
  {
    name: "Greta Lindqvist",
    company: "Norrsken Books",
    taxId: "SE 123456789000",
    email: "greta@example.com",
    language: "en",
    currency: "EUR",
    place: ["SE", "111 22", "Stockholm", "Drottninggatan 5"],
    product: "business",
    domain: "norrsken.example",
    pays: "card",
  },
  {
    name: "Priya Raman",
    email: twice.again,
    language: "en",
    currency: "USD",
    place: ["IN", "560001", "Bengaluru", "14 Church Street", "KA"],
    product: "starter",
    domain: "raman-photos.example",
    pays: "card",
  },
  {
    name: "Sanne de Vries",
    email: leaving,
    language: "en",
    currency: "EUR",
    place: ["NL", "1012 LP", "Amsterdam", "Damrak 70"],
    product: "starter",
    domain: "sanne.example",
    pays: "card",
  },
];

/** Where wsctl is meanwhile. Every visitor gets an address of their own later. */
export const address = new URL("https://demo.invalid/");

/** For how many days the company has been there. */
const days = 110;
/** On one of them the websites of a server could not be reached for a while, and more was told of it at these distances. */
const badDay = 92;
const between = { found: Duration.minutes(35), mended: Duration.minutes(50), learned: Duration.hours(3) };

/** All the time that passes. */
export const length = pipe(Record.values(between), Array.reduce(Duration.days(days), Duration.sum));

/** How many days lie between two customers. */
const pause = 7;

/**
 * Connects what the sample leaves unconnected: a registrar, payments by card,
 * a tax authority, and the panel, which has accounts from before.
 */
const connect = Effect.fnUntraced(function* ({ staff: { catalog, connections, setup } }: Browser) {
  yield* putEarlier;
  yield* setup.saveSettings({ payload: { dailyHour: 0 } });
  yield* connections.saveAccount({
    params: { kind: "registrar", name: "namesilo" },
    payload: yield* given(AccountInput, {
      enabled: true,
      settings: { sandbox: true, apiKey: Redacted.make("played") },
    }),
  });
  yield* connections.saveAccount({
    params: { kind: "gateway", name: "stripe" },
    payload: yield* given(AccountInput, {
      enabled: true,
      settings: {
        keepMethods: true,
        // The demo has no form of Stripe, which would need Stripe itself.
        publishableKey: "",
        secretKey: Redacted.make("played"),
        webhookSecret: Redacted.make("played"),
      },
    }),
  });
  // Alipay and WeChat Pay take dollars, into which they convert what is owed in any other currency.
  const channels = yield* Channels;
  yield* Effect.forEach(
    [
      { name: "alipay-global", settings: { ...Antom.settings, keepAccounts: false } },
      { name: "wechat-pay-global", settings: channels["wechat-pay-global"].settings },
    ] as const,
    ({ name, settings }) =>
      Effect.gen(function* () {
        const payload = yield* Effect.orDie(Schema.decodeUnknownEffect(AccountInput)({ enabled: true, settings }));
        yield* connections.saveAccount({ params: { kind: "gateway", name }, payload });
        yield* setup.saveWay({
          params: { gateway: name },
          payload: { ...usualWay, convertsTo: CurrencyCode.make("USD") },
        });
      }),
  );
  yield* connections.saveAccount({
    params: { kind: "authority", name: "vies" },
    payload: { enabled: true, settings: {} },
  });
  yield* setup.addUnionTaxRules({ payload: { name: (yield* setup.unionTaxRules()).name, rateOf: null } });
  yield* Effect.forEach(yield* catalog.extensions({ query: {} }), ({ extension }) =>
    Effect.gen(function* () {
      const params = { extension };
      const before = yield* catalog.extension({ params });
      const fees = Array.map(before.fees, (each) => ({
        ...each,
        records: Amount.zero,
        forwards: Amount.Amount.make(100),
      }));
      yield* catalog.editExtension({ params, payload: { ...before, fees, registrar: "namesilo" } });
    }),
  );
});

/** Where a domain leads: to a website, and to the mail beside it. */
const recordsOf = (name: HostName) => {
  const all = { ttl: 14_400 };
  return [
    { _tag: "A", host: "@", ...all, address: "203.0.113.10" },
    { _tag: "CNAME", host: "www", ...all, target: name },
    { _tag: "MX", host: "@", ...all, target: `mail.${name}`, priority: 10 },
    { _tag: "A", host: "mail", ...all, address: "203.0.113.11" },
    { _tag: "TXT", host: "@", ...all, text: "v=spf1 mx -all" },
  ] as const;
};

/** The domain that Lena ordered before there was a registrar is registered now. */
const catchUp = Effect.fnUntraced(function* ({ staff: { logs, staffDomains } }: Browser) {
  const { entries } = yield* staffDomains.list({ query: {} });
  yield* Effect.forEach(
    Array.filter(entries, ({ status }) => status === "pending"),
    ({ id }) =>
      Effect.gen(function* () {
        const params = { id };
        const domain = yield* staffDomains.get({ params });
        const agreedExtras = Array.map(["records", "forwards"] as const, (extra) => ({
          extra,
          agreed: Agreed.make(0),
        }));
        yield* staffDomains.edit({ params, payload: { ...domain, agreedExtras, registrar: "namesilo" } });
        // As the to-do that wsctl wrote asks.
        yield* staffDomains.work({ params, payload: { work: "register" } });
        yield* staffDomains.changeRecords({
          params,
          payload: yield* given(ZoneChange, { removed: [], added: recordsOf(domain.name) }),
        });
        const added = [
          { mailbox: "info", target: domain.registrant.email },
          { mailbox: "*", target: domain.registrant.email },
        ];
        yield* staffDomains.changeForwards({ params, payload: yield* given(ForwardsChange, { removed: [], added }) });
      }),
  );
  const { entries: failures } = yield* logs.failures({ query: {} });
  yield* Effect.forEach(failures, ({ id }) => logs.retry({ params: { id } }));
  yield* settled;
});

/** How each newcomer pays. */
const ways = { card: "stripe", once: "stripe", transfer: "banktransfer", scan: "alipay-global" } as const;

/**
 * Someone becomes a customer and orders hosting. Who has a card pays at once,
 * on the page of the processor, and who scans pays at once with Alipay.
 */
const arrive = Effect.fnUntraced(function* (newcomer: Newcomer) {
  const { domain, origin, pays, place, product, ...person } = newcomer;
  const [country, postcode, locality, line, area = "", district = ""] = place;
  const { customer } = yield* signUp(address.href, {
    company: "",
    taxId: "",
    ...person,
    phone: null,
    timeZone: null,
    marketing: "all",
    answers: origin === undefined ? {} : { origin: Redacted.make(origin) },
    address: { country, area, locality, district, postcode, sortingCode: "", lines: [line] },
  });
  const offer = yield* customer.store.product({
    params: { slug: Slug.make(product) },
    query: { language: person.language },
  });
  const gateway = ways[pays];
  const { invoice } = yield* customer.orders.place({
    payload: yield* given(Placement, {
      cart: {
        products: [
          {
            productId: offer.id,
            parentId: null,
            quantity: 1,
            cycle: pays === "scan" ? "annually" : "monthly",
            domain,
            choices: [],
            addons: [],
          },
        ],
        domains: [],
        renewals: [],
        renewedServices: [],
        promotion: null,
      },
      registrant: null,
      gateway,
      notes: "",
      referrer: null,
    }),
  });
  const { client } = yield* World;
  if (gateway === "stripe") {
    yield* customer.billing.checkOut({ params: { id: invoice.id }, payload: { gateway } });
    const back = yield* Effect.orDie(Effect.flatMap(pay(invoice.id), Effect.fromOption));
    yield* client.execute(HttpClientRequest.get(back));
  }
  if (gateway === "alipay-global") {
    yield* customer.billing.checkOut({ params: { id: invoice.id }, payload: { gateway } });
    const shown = yield* Effect.flatMap((yield* Channels)[gateway].waiting, (all) =>
      Effect.fromOption(Array.head(all)),
    );
    yield* scan(client, gateway, shown.trade);
  }
  if (pays === "once") {
    const methods = yield* customer.billing.payMethods();
    yield* Effect.forEach(methods, ({ id }) => customer.billing.removePayMethod({ params: { id } }));
  }
});

/** Who sends their money by themselves. The bank tells of it, and as they write which invoice they pay, it is booked then. */
const transferring = [
  people[0].name,
  ...Array.flatMap(newcomers, ({ name, pays }) => (pays === "transfer" ? [name] : [])),
];

/** Reads in what the bank tells of the transfers for what is due. */
const bookTransfers = Effect.fnUntraced(function* (office: Browser) {
  const on = yield* DateTime.withCurrentZoneOffset(CalendarDate.today, 0);
  const { entries } = yield* office.staff.staffBilling.invoices({ query: { status: "unpaid", lateBy: 0 } });
  const paid = Array.groupBy(
    Array.filter(entries, ({ customer }) => Array.contains(transferring, customer.name)),
    ({ balance }) => balance.currency.code,
  );
  yield* Effect.forEach(Record.toEntries(paid), ([currency, invoices]) =>
    Bank.readIn(
      office,
      Array.map(invoices, ({ balance, customer, number }) => ({
        on,
        name: customer.name,
        text: number ?? "",
        reference: `SEPA ${number ?? ""}`,
        amount: Amount.format(balance.amount, balance.currency.decimals),
      })),
      currency,
    ),
  );
});

/** Makes one account of two that are the same person's, and erases that of who left. The books keep what was paid. */
const tidyUp = Effect.fnUntraced(function* ({ staff: { customers, staffServices } }: Browser) {
  const accountOf = (email: string) =>
    Effect.flatMap(customers.list({ query: { search: email } }), ({ entries: [found] }) =>
      Effect.orDie(Effect.fromNullishOr(found)),
    );
  const [first, again, left] = yield* Effect.all([accountOf(twice.first), accountOf(twice.again), accountOf(leaving)]);
  yield* customers.merge({
    params: { id: first.id },
    payload: { otherId: again.id, remains: "this", facts: {}, answers: {} },
  });
  const today = yield* DateTime.withCurrentZoneOffset(CalendarDate.today, 0);
  const { entries: running } = yield* staffServices.list({ query: { customerId: left.id } });
  yield* Effect.forEach(running, ({ id }) =>
    staffServices.cancel({
      params: { id },
      payload: { endsOn: today, cause: "wish", reason: "", isRefunded: false, stopDomain: true, isMailed: true },
    }),
  );
  // An account closes at once only when its services are gone from their servers.
  yield* settled;
  yield* customers.close({
    params: { id: left.id },
    payload: { closesOn: today, erasesOn: null, cause: "wish", isMailed: false },
  });
  yield* customers.erase({ params: { id: left.id }, payload: { name: left.name, withUsers: true } });
  yield* settled;
});

/** Has trouble with the server for an evening, says how it goes on, and at the end what was learned from it. */
const struggle = Effect.fnUntraced(function* ({ staff: { setup, staffContent } }: Browser) {
  const now = yield* DateTime.now;
  const [server] = yield* setup.servers();
  const id = yield* staffContent.addNetworkIssue({
    payload: yield* given(NetworkIssueInput, {
      title: { en: "Websites on Tokyo 1 cannot be reached", de: "Websites auf Tokyo 1 nicht erreichbar" },
      kind: "outage",
      serverId: server?.id ?? null,
      parts: ["web"],
      priority: "high",
      startsAt: DateTime.subtract(now, { minutes: 6 }),
      update: {
        status: "investigating",
        body: { en: "The web server does not answer. Mails and files are not affected. We are looking for the cause." },
        endsAt: null,
        nextAt: DateTime.add(now, { minutes: 45 }),
        isMailed: true,
      },
    }),
  });
  yield* wait(between.found);
  yield* staffContent.tellOfNetworkIssue({
    params: { id },
    payload: yield* given(IssueUpdateInput, {
      status: "identified",
      body: { en: "The disk with the logs is full, so the web server cannot start. We are moving old logs away." },
      endsAt: DateTime.add(yield* DateTime.now, { hours: 1 }),
      nextAt: null,
      isMailed: true,
    }),
  });
  yield* wait(between.mended);
  yield* staffContent.tellOfNetworkIssue({
    params: { id },
    payload: yield* given(IssueUpdateInput, {
      status: "resolved",
      body: { en: "All websites can be reached again. Nothing was lost." },
      endsAt: null,
      nextAt: null,
      isMailed: true,
    }),
  });
  yield* wait(between.learned);
  const today = yield* DateTime.withCurrentZoneOffset(CalendarDate.today, 0);
  yield* staffContent.summarizeNetworkIssue({
    params: { id },
    payload: yield* given(IssueSummaryInput, {
      body: {
        en: "The logs of the web server grew ten times as fast as usual, as one website was asked for by many programs at once. When the disk was full, the web server stopped and could not start again.\n\nNobody was told beforehand that the disk filled up, as only the disk with the websites was watched.",
      },
      measures: [
        { name: { en: "Old logs are deleted when they need too much room" }, day: today, isDone: true },
        { name: { en: "The disk with the logs is watched too" }, day: CalendarDate.addDays(today, 14), isDone: true },
        { name: { en: "One website cannot take all the room" }, day: CalendarDate.addDays(today, 40), isDone: false },
      ],
      isPublished: true,
    }),
  });
});

/** Tells of work on the server in the coming days, which concerns whoever has a service there. */
const announce = Effect.fnUntraced(function* ({ staff: { setup, staffContent } }: Browser) {
  // Two in the morning in Tokyo.
  const night = DateTime.add(DateTime.startOf(yield* DateTime.now, "day"), { hours: 17 });
  const [server] = yield* setup.servers();
  yield* staffContent.addNetworkIssue({
    payload: yield* given(NetworkIssueInput, {
      title: { en: "A faster network for Tokyo 1", de: "Ein schnelleres Netz für Tokyo 1" },
      kind: "maintenance",
      serverId: server?.id ?? null,
      parts: ["web", "mail", "ftp", "panel"],
      priority: "medium",
      startsAt: DateTime.add(night, { days: 3 }),
      update: {
        status: "scheduled",
        body: { en: "The server is moved to another switch, and cannot be reached for some minutes." },
        endsAt: DateTime.add(night, { days: 3, hours: 1 }),
        nextAt: null,
        isMailed: true,
      },
    }),
  });
});

/**
 * Some customers want more or less than they have, or leave, so that something of each kind is still to come. The next
 * period of none of them is billed yet, as nothing could be changed then.
 */
const reconsider = Effect.fnUntraced(function* ({ staff: { catalog, staffServices } }: Browser) {
  const [{ entries: services }, products] = yield* Effect.all([
    staffServices.list({ query: { status: "active" } }),
    catalog.products(),
  ]);
  const serviceAt = (domain: string) => Effect.fromOption(Array.findFirst(services, (one) => one.domain === domain));
  const change = Effect.fnUntraced(function* (
    domain: string,
    slug: string,
    cycle: "annually" | "monthly",
    starts: ChangeStart,
  ) {
    const { id, quantity } = yield* serviceAt(domain);
    const { id: productId } = yield* Effect.fromOption(Array.findFirst(products, (one) => one.place?.slug === slug));
    yield* staffServices.change({
      params: { id },
      payload: { productId, cycle, quantity, choices: [], starts },
    });
  }, Effect.orDie);
  yield* change("sato-cafe.example", "business", "monthly", "now");
  yield* change("atelier-laurent.example", "business", "annually", "renewal");
  yield* change("santos-surf.example", "business", "monthly", "paid");

  const camille = yield* open(address.href);
  yield* signIn(camille, "customer", "camille@example.com");
  const { id } = yield* Effect.orDie(serviceAt("camille-cuisine.example"));
  yield* camille.customer.services.cancel({
    params: { id },
    payload: yield* given(Cancellation, {
      kind: "end_of_period",
      reason: "Je ferme mon blog de cuisine à la fin du mois.",
      stopDomain: false,
    }),
  });
  yield* settled;
});

/** Lives through the months. It begins on the day that the clock shows, and ends `days` later. */
export const live = Effect.gen(function* () {
  const letters = yield* furnish(address.href);
  const encoder = new TextEncoder();
  yield* Effect.forEach(letters, (letter) => Inbound.receive(Stream.succeed(encoder.encode(letter))));
  const office = yield* open(address.href);
  yield* signIn(office, "staff", staffEmail);
  yield* connect(office);
  yield* placeHosting(office);
  yield* catchUp(office);
  yield* Effect.forEach(Array.range(1, days), (day) =>
    Effect.gen(function* () {
      yield* passDay;
      // Nobody stays signed in over night.
      yield* signIn(office, "staff", staffEmail);
      const newcomer = day % pause === 0 ? Array.get(newcomers, day / pause - 1) : Option.none();
      if (Option.isSome(newcomer)) yield* arrive(newcomer.value);
      yield* bookTransfers(office);
      if (day === badDay) yield* struggle(office);
      yield* settled;
    }),
  );
  yield* tidyUp(office);
  yield* reconsider(office);
  yield* announce(office);
  yield* Bank.puzzle(office);
});
