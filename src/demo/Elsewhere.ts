/**
 * The other systems that wsctl speaks to, as the demo plays them: a panel, a
 * registrar, a payment processor, mailboxes, tax authorities, an access point
 * to Peppol, and programs that are told of events. They remember what they
 * were told in the same database, so that a world that was put away comes
 * back as a whole. They stand in for what the plugins that come with wsctl
 * speak to, which are there as an installation has them. Alipay and WeChat
 * Pay are the fakes of their plugins, which remember only while the world is
 * open: what waits to be scanned then is gone.
 */
import * as Antom from "@nmnmcc/wsctl-alipay-global/fake";
import * as WeChatPay from "@nmnmcc/wsctl-wechat-pay/fake";
import {
  Array,
  Context,
  DateTime,
  Effect,
  Hash,
  HashMap,
  Layer,
  Option,
  Predicate,
  Record,
  Redacted,
  Schema,
  String,
  Struct,
} from "effect";
import type { SecureRandom } from "effect/crypto";
import { HttpClient, HttpClientError, HttpClientRequest, HttpClientResponse } from "effect/http";
import { KeyValueStore } from "effect/persistence";
import { SqlClient } from "effect/sql";

import { Amount } from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { PayableId } from "#domain/Ids";
import { Money } from "#domain/Money";
import { Rate } from "#domain/Rate";
import { Fingerprint } from "#domain/Servers";
import { addressIn } from "#domain/Site";
import { CountryCode, CurrencyCode, Email, HostName } from "#domain/Text";
import type { Received } from "#plugin/Testing";
import { Mailboxes } from "#server/mail/Mailboxes";
import type { AccessPoint } from "#server/modules/AccessPoint";
import * as Authority from "#server/modules/Authority";
import { ExchangeRates } from "#server/modules/ExchangeRates";
import type * as Gateway from "#server/modules/Gateway";
import { Http } from "#server/modules/Http";
import { type ModuleError, refused } from "#server/modules/ModuleError";
import type * as Panel from "#server/modules/Panel";
import { Probe } from "#server/modules/Probe";
import { Registries } from "#server/modules/Registries";
import { StandardRates } from "#server/modules/StandardRates";
import { bundled } from "#server/plugins/Bundled";
import * as Loader from "#server/plugins/Loader";
import { Reach } from "#server/security/Reach";
import { panelPassword } from "#server/security/Tokens";
import { Site } from "#server/Site";

import { dollars, play, priceList, RegisteredDomain, registrarsOf, registriesOf, today } from "./Registry.ts";

/** A hosting account at the panel. Those that were there before wsctl tell who has them, and since when. */
const PanelAccount = Schema.Struct({
  plan: Schema.String,
  isSuspended: Schema.Boolean,
  /** Machines can be off. */
  isOff: Schema.optionalKey(Schema.Boolean),
  domain: Schema.NullOr(HostName),
  email: Schema.optionalKey(Email),
  since: Schema.optionalKey(CalendarDate.CalendarDate),
});

/** Accounts that were made at the panel by hand. */
const earlier: ReadonlyArray<readonly [username: string, account: typeof PanelAccount.Type]> = [
  ["toechter", { plan: "starter", isSuspended: false, domain: HostName.make("toechter.example") }],
  [
    "kissaten",
    {
      plan: "starter",
      isSuspended: false,
      domain: HostName.make("kissaten-hoshi.example"),
      email: Email.make("hoshi@kissaten-hoshi.example"),
      since: CalendarDate.CalendarDate.make("2019-04-02"),
    },
  ],
  [
    "lumen",
    {
      plan: "business",
      isSuspended: false,
      domain: HostName.make("studio-lumen.example"),
      email: Email.make("lena@example.com"),
      since: CalendarDate.CalendarDate.make("2021-09-15"),
    },
  ],
  [
    "nordverl",
    {
      plan: "legacy",
      isSuspended: true,
      domain: HostName.make("verlag-nord.example"),
      since: CalendarDate.CalendarDate.make("2016-11-30"),
    },
  ],
];

/** Puts the accounts on the panel that wsctl did not make. */
export const putEarlier = Effect.gen(function* () {
  const { accounts } = yield* Elsewhere;
  yield* Effect.forEach(earlier, ([username, account]) => Effect.orDie(accounts.set(username, account)));
});

/** What a customer is to pay on the page of the processor, or has paid there. */
const Bill = Schema.Struct({
  payableId: PayableId,
  number: Schema.String,
  amount: Money,
  returnUrl: Schema.URLFromString,
  cancelUrl: Schema.URLFromString,
  isPaid: Schema.Boolean,
});

const Names = Schema.Array(Schema.Struct({ name: HostName }));

const make = Effect.gen(function* () {
  const all = yield* KeyValueStore.KeyValueStore;
  const sql = yield* SqlClient.SqlClient;
  const named = <S extends Schema.Constraint>(name: string, schema: S) =>
    KeyValueStore.toSchemaStore(KeyValueStore.prefix(all, `${name}:`), schema);
  return {
    accounts: named("account", PanelAccount),
    domains: named("domain", RegisteredDomain),
    // The store finds what is asked for by its name, and cannot say which names it has.
    domainNames: sql`SELECT split_part(id, ':', 2) AS name FROM elsewhere WHERE id LIKE 'domain:%' ORDER BY id`.pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(Names)),
      Effect.map(Array.map(({ name }) => name)),
      Effect.orDie,
    ),
    bills: named("bill", Bill),
  };
});

/** What the other systems know. */
export class Elsewhere extends Context.Service<Elsewhere, Effect.Success<typeof make>>()("wsctl/demo/Elsewhere") {
  static readonly layer = Layer.effect(this, make).pipe(Layer.provide(KeyValueStore.layerSql({ table: "elsewhere" })));
}

/** Pays a bill, as someone does on the page of the processor. Answers where they go from there. */
export const pay = Effect.fnUntraced(function* (payableId: string) {
  const { bills } = yield* Elsewhere;
  const bill = yield* Effect.orDie(bills.modify(payableId, (before) => ({ ...before, isPaid: true })));
  return Option.map(bill, ({ returnUrl }) => returnUrl);
});

/** The pages of the other systems, which belong to the demo and not to wsctl. */
export const path = {
  panel: (username: string) => `/elsewhere/panel/${username}` as const,
  bill: (id: string) => `/elsewhere/bill/${id}` as const,
};

const known = <A, E, R>(found: Effect.Effect<Option.Option<A>, E, R>): Effect.Effect<A, ModuleError, R> =>
  Effect.flatMap(
    Effect.orDie(found),
    Option.match({ onNone: () => refused("There is no such thing here."), onSome: Effect.succeed }),
  );

const panel = Effect.map(
  Effect.all([Elsewhere, Site, Effect.context<SecureRandom.SecureRandom>()]),
  ([{ accounts }, { url }, random]) => {
    const change = (username: string, values: Partial<typeof PanelAccount.Type>) =>
      Effect.flatMap(known(accounts.get(username)), (account) =>
        Effect.orDie(accounts.set(username, { ...account, ...values })),
      );
    const exists = ({ username }: Panel.Account) => Effect.asVoid(known(accounts.get(username)));
    const panelOf = (plan: string): Panel.Panel => ({
      create: ({ domain, options, username }) =>
        accounts
          .set(username, { plan: options["package"] ?? plan, isSuspended: false, domain })
          .pipe(Effect.orDie, Effect.as({ username, data: {} })),
      earlier: ({ username }) => Effect.map(Effect.orDie(accounts.get(username)), Option.as({ username, data: {} })),
      suspend: ({ username }) => change(username, { isSuspended: true }),
      unsuspend: ({ username }) => change(username, { isSuspended: false }),
      terminate: ({ username }) => Effect.orDie(accounts.remove(username)),
      change: ({ options, username }) => change(username, { plan: options["package"] ?? plan }),
      setPassword: ({ username }) => Effect.asVoid(known(accounts.get(username))),
      usage: ({ username }) =>
        Effect.succeed({
          // It differs between accounts, and stays the same for each.
          diskMegabytes: 400 + (Math.abs(Hash.string(username)) % 4000),
          diskLimit: 10_240,
          trafficMegabytes: null,
          trafficLimit: null,
        }),
      login: ({ username }) => Effect.succeed(new URL(addressIn({ url: url.href }, path.panel(username)))),
    });
    const newPasswords = (taking: Panel.Panel) => ({
      ...Struct.omit(taking, ["setPassword"]),
      newPassword: (account: Panel.Account) =>
        Effect.andThen(exists(account), Effect.provideContext(panelPassword(16, false), random)),
    });
    /** A machine does a little of everything, which differs between machines and changes with the hour. */
    const machine = ({ username }: Panel.Held) =>
      Effect.gen(function* () {
        const { isOff = false } = yield* known(accounts.get(username));
        const { hour } = DateTime.toPartsUtc(yield* DateTime.now);
        const some = (most: number, what: string) => Math.abs(Hash.string(`${what} ${username}`)) % most;
        const last = 20 + some(200, "address");
        return {
          isRunning: !isOff,
          cores: 2,
          load: isOff ? null : (2 + some(20, `hour ${hour}`)) / 100,
          memoryMegabytes: isOff ? null : 700 + some(1800, "memory"),
          memoryLimit: 4096,
          diskMegabytes: 2100 + some(9000, "disk"),
          diskLimit: 40_960,
          addresses: [
            { address: `203.0.113.${last}`, reverse: null },
            { address: `2001:db8::${last}`, reverse: null },
          ],
        };
      });
    const turnedOff =
      (isOff: boolean) =>
      ({ username }: Panel.Account) =>
        change(username, { isOff });
    const acts = { start: turnedOff(false), shutdown: turnedOff(true), reboot: turnedOff(false), reinstall: exists };
    const lists = {
      accounts: () =>
        Effect.gen(function* () {
          const usernames = yield* Effect.orDie(accounts.keys);
          return yield* Effect.forEach(usernames, (username) =>
            Effect.map(known(accounts.get(username)), ({ domain, email, isSuspended, plan, since }): Panel.Listed => ({
              id: username,
              username,
              domain,
              name: "",
              company: "",
              email: email ?? null,
              plan,
              ip: "",
              suspended: isSuspended,
              since: since ?? null,
              reseller: null,
              data: {},
            })),
          );
        }),
    };
    const entrance = { signIn: () => Effect.succeed(new URL(addressIn({ url: url.href }, path.panel("admin")))) };
    // Its mail is not kept: each account has one mailbox, and the demo shows only that something is asked for.
    const mailing: Pick<Panel.Panel, "mail"> = {
      mail: {
        mailboxes: ({ domain, username }) =>
          Effect.succeed([
            {
              address: `info@${domain ?? `${username}.example`}`,
              usedMegabytes: 40 + (Math.abs(Hash.string(username)) % 400),
              quotaMegabytes: 1024,
              suspended: false,
            },
          ]),
        forwards: () => Effect.succeed([{ mailbox: "hello", target: Email.make("lena@example.com") }]),
        unmatched: () => Effect.succeed({ _tag: "Refused" }),
        addMailbox: () => Effect.void,
        editMailbox: () => Effect.void,
        removeMailbox: () => Effect.void,
        changeForwards: () => Effect.void,
        setUnmatched: () => Effect.void,
      },
    };
    /** Any panel, with as much of it as its plugin says that it can do. */
    return ({ driver, fields, name, nature }: Panel.PanelModule): Panel.PanelDriver => ({
      test: () => Effect.void,
      ...(driver.accounts !== undefined && lists),
      ...(driver.signIn !== undefined && entrance),
      open: (_, settings) => {
        // A panel without plans has what it is told first instead, such as the kind of a machine.
        const plan = nature.plan ?? fields[0]?.name ?? "";
        const played = panelOf(Predicate.hasProperty(settings, plan) ? globalThis.String(settings[plan]) : "");
        return Effect.succeed({
          ...(Array.contains(choosing, name) ? newPasswords(played) : played),
          ...(name === "cpanel" && mailing),
          ...(Array.isReadonlyArrayNonEmpty(nature.actions) && {
            ...(Array.contains(watching, name) && { machine }),
            act: Struct.pick(acts, nature.actions),
          }),
        });
      },
    });
  },
);

/** The panels that choose passwords themselves, a new one each time. */
const choosing = ["hetzner", "solusvm2"];
/** Those that tell what a machine does at the moment. */
const watching = ["hetzner", "proxmox"];

/** For how many days a domain is on its way from another registrar. */
const journey = 5;
/** Names as short as this were all taken long ago. */
const longestTaken = 4;

/** Every thirty days the registrar asks more or less for one extension, so that there are changes to see. */
const costs = Effect.map(today, (day) =>
  Math.floor(CalendarDate.daysUntil(CalendarDate.CalendarDate.make("2026-01-01"), day) / 30) % 2 === 0
    ? priceList
    : Array.map(priceList, (one) =>
        one.extension === ".org" ? { ...one, transfer: dollars("12.40"), renew: dollars("12.40") } : one,
      ),
);

const registry = Effect.map(Elsewhere, ({ domainNames, domains }) => ({
  held: domainNames,
  get: (name: HostName) => Effect.orDie(domains.get(name)),
  put: (name: HostName, domain: RegisteredDomain) => Effect.orDie(domains.set(name, domain)),
  heard: () => Effect.void,
  journey,
  isTaken: (name: HostName) => String.split(".")(name)[0].length <= longestTaken,
  costs,
}));

/** What the payment provider of the demo holds in a currency of the sample. */
const held = (amount: number, code: string): Money => ({
  amount: Amount.make(amount),
  currency: { code: CurrencyCode.make(code), decimals: 2 },
});

/** What the processor keeps of a payment: one and a half percent. */
const feeOf = ({ amount, currency }: Money): Money => ({ currency, amount: Amount.make(Math.round(amount * 0.015)) });

/** The providers whose plugins have no fake of their channel yet are played here, below their driver. */
const processors = ["stripe", "paypal", "gocardless", "mollie", "authorizenet"] as const;

const processor = Effect.map(Effect.all([Elsewhere, Site]), ([{ bills }, { url }]) => {
  const gateway: Gateway.Gateway = {
    checkout: (payable) =>
      bills
        .set(payable.payableId, {
          ...Struct.pick(payable, ["payableId", "number", "amount", "returnUrl", "cancelUrl"]),
          isPaid: false,
        })
        .pipe(
          Effect.orDie,
          Effect.as({ _tag: "Redirect", url: new URL(addressIn({ url: url.href }, path.bill(payable.payableId))) }),
        ),
    returned: ({ holder, payableId }) =>
      Effect.flatMap(
        Effect.all([known(bills.get(payableId)), DateTime.now]),
        ([{ amount, isPaid }, now]): Effect.Effect<ReadonlyArray<Gateway.Event>, ModuleError> =>
          isPaid
            ? Effect.succeed([
                {
                  _tag: "Paid",
                  payableId,
                  reference: `pay_${payableId}`,
                  amount,
                  fee: feeOf(amount),
                  kept:
                    holder === null
                      ? null
                      : {
                          token: Redacted.make(`card_${holder.id}`),
                          label: "Visa •••• 4242",
                          expires: String.slice(0, 7)(DateTime.formatIso(DateTime.add(now, { years: 4 }))),
                        },
                },
              ])
            : refused("The payment was not made."),
      ),
    charge: ({ amount, payableId }) =>
      Effect.succeed([
        { _tag: "Paid", payableId, reference: `charge_${payableId}`, amount, fee: feeOf(amount), kept: null },
      ]),
    refund: (payment, amount, key) =>
      Effect.succeed([{ _tag: "Refunded", payment, reference: `refund_${key}`, amount }]),
    forget: () => Effect.void,
    // The processor of the demo takes any card at once, and the customer comes straight back.
    keep: ({ returnUrl }) => Effect.succeed({ _tag: "Redirect", url: returnUrl }),
    kept: (customer) =>
      Effect.map(DateTime.now, (now) => [
        {
          _tag: "Kept",
          customerId: customer.id,
          kept: {
            token: Redacted.make(`card_${customer.id}_${DateTime.toEpochMillis(now)}`),
            label: "Mastercard •••• 4444",
            expires: String.slice(0, 7)(DateTime.formatIso(DateTime.add(now, { years: 3 }))),
          },
        },
      ]),
    change: () => Effect.void,
    balance: Effect.gen(function* () {
      const payout = { _tag: "On" as const, day: CalendarDate.addDays(yield* today, 2) };
      const balanceOf = (available: number, inTransit: number, currency: "EUR" | "USD") => ({
        available: held(available, currency),
        inTransit: held(inTransit, currency),
        held: held(0, currency),
        total: held(available + inTransit, currency),
        payout,
      });
      return { balances: [balanceOf(184_250, 19_725, "EUR"), balanceOf(41_200, 0, "USD")], movements: [] };
    }),
  };
  return gateway;
});

/** The servers of the demo always work, and have a little more to do at some hours than at others. */
const probe = Probe.of({
  isAnswering: () => Effect.succeed(true),
  knock: () =>
    Effect.map(DateTime.now, (now) => ({
      address: "192.0.2.20",
      took: 38,
      certificate: {
        issuer: "Let’s Encrypt",
        validFrom: DateTime.subtract(now, { days: 30 }),
        validUntil: DateTime.add(now, { days: 60 }),
        fingerprint: Fingerprint.make(Array.join(Array.replicate("4F", 32), ":")),
        problem: null,
      },
      trouble: null,
    })),
  vitals: ({ hostname }) =>
    Effect.map(DateTime.now, (now) => {
      const hour = Math.floor(DateTime.toEpochMillis(now) / 3_600_000);
      return {
        load: (Math.abs(Hash.string(`${hostname}${hour}`)) % 250) / 100,
        startedAt: DateTime.startOf(DateTime.subtract(now, { days: 1 }), "month"),
        storage: { used: 1_000_000 + (Math.abs(Hash.string(hostname)) % 2_500_000), size: 4_000_000 },
      };
    }),
});

/** The authorities of the demo know every number but those that end with two zeros. */
const authority: Authority.Authority = {
  check: ({ text }, asker) =>
    Effect.succeed(
      String.endsWith("00")(text)
        ? Authority.notFound
        : { isValid: true, name: "", address: "", reference: asker === null ? "" : `DEMO-${text}` },
    ),
};

/** An access point through which every document arrives at once. */
const accessPoint: AccessPoint = {
  trial: Effect.void,
  upload: (ubl) => Effect.succeed(`DEMO-${Hash.string(ubl)}`),
  send: () => Effect.void,
  progress: () => Effect.succeed({ state: "delivered" }),
};

/** The plugins that come with wsctl, with the systems below most of them played. */
const bundledPlayed = Loader.playing(
  Effect.succeed(bundled),
  Effect.map(Effect.all({ panel, processor, registry }), (played) => ({
    gateway: Record.fromEntries(Array.map(processors, (name) => [name, played.processor])),
    authority: { vies: authority, hmrc: authority },
    panel: played.panel,
    registrar: registrarsOf(play(played.registry)),
    accessPoint: { einvoicebe: accessPoint },
  })),
);

/** The usual rates of the European Union, as if no state ever changed its own. */
const percentages = {
  AT: 20,
  BE: 21,
  BG: 20,
  CY: 19,
  CZ: 21,
  DE: 19,
  DK: 25,
  EE: 24,
  ES: 21,
  FI: 25.5,
  FR: 20,
  GR: 24,
  HR: 25,
  HU: 27,
  IE: 23,
  IT: 22,
  LT: 21,
  LU: 17,
  LV: 21,
  MT: 18,
  NL: 21,
  PL: 23,
  PT: 23,
  RO: 21,
  SE: 25,
  SI: 22,
  SK: 23,
};
const rates = HashMap.fromIterable(
  Array.map(Record.toEntries(percentages), ([country, percent]) => [
    CountryCode.make(country),
    Rate.make(percent * 1000),
  ]),
);

/** What one euro is worth in the currencies of the sample, as the central bank might publish it on any day. */
const exchangeRates = ExchangeRates.of({
  latest: Effect.map(DateTime.now, (now) => ({
    day: CalendarDate.CalendarDate.make(DateTime.formatIsoDate(now)),
    rates: HashMap.make(
      [CurrencyCode.make("EUR"), 1],
      [CurrencyCode.make("USD"), 1.1],
      [CurrencyCode.make("JPY"), 160],
    ),
  })),
});

/** Nobody writes to the demo. */
const mailboxes = Mailboxes.of({
  open: () =>
    Effect.succeed({
      validity: 1n,
      besides: () => Effect.succeed({ mails: [], isMore: false, gone: [] }),
      read: () => Effect.succeedNone,
      isOpen: Effect.succeed(true),
      remove: () => Effect.void,
    }),
});

const channels = Effect.all({ "alipay-global": Antom.make, "wechat-pay-global": WeChatPay.makeGlobal });

/** The channels of Alipay and WeChat Pay, by the providers that reach them, which customers pay by scanning. */
export class Channels extends Context.Service<Channels, Effect.Success<typeof channels>>()("wsctl/demo/Channels") {
  static readonly layer = Layer.effect(this, channels);
}
export type Channel = keyof Effect.Success<typeof channels>;

/**
 * Pays what a code asks for, as the customer would in the app of the channel,
 * which then tells wsctl through `client`. That wsctl refuses is a mistake of
 * the demo.
 */
export const scan = Effect.fnUntraced(function* (client: HttpClient.HttpClient, channel: Channel, trade: string) {
  const { body, headers, url } = yield* (yield* Channels)[channel].pay(trade);
  yield* HttpClient.filterStatusOk(client).execute(
    HttpClientRequest.post(url).pipe(
      HttpClientRequest.setHeaders(headers),
      HttpClientRequest.bodyText(body, headers["content-type"]),
    ),
  );
}, Effect.orDie);

/** Where the channels are, as the settings of their fakes lead there. */
const hosts: ReadonlyMap<string, Channel> = new Map([
  ["open-sea-global.alipay.com", "alipay-global"],
  ["apihk.mch.weixin.qq.com", "wechat-pay-global"],
] as const);

const bodyOf = ({ body }: HttpClientRequest.HttpClientRequest): string =>
  body._tag === "Uint8Array" ? new TextDecoder().decode(body.body) : "";

/** Programs and chats, which take everything that they are told. */
const listening = HttpClient.make((request) => Effect.succeed(HttpClientResponse.fromWeb(request, new Response("ok"))));

/**
 * The channels are reached as their plugins reach them, programs and chats
 * take what they are told, and whatever else is not played here is out of reach.
 */
const http = Layer.effect(
  Http,
  Effect.map(Channels, (played) => {
    const clientOf = (isVerified: boolean, pinned: string | null) =>
      HttpClient.make((request, url) =>
        Option.match(Option.fromNullishOr(hosts.get(url.host)), {
          onNone: () =>
            Effect.fail(
              new HttpClientError.HttpClientError({ reason: new HttpClientError.TransportError({ request }) }),
            ),
          onSome: (channel) => {
            const received: Received = {
              method: request.method,
              url,
              headers: request.headers,
              body: bodyOf(request),
              isVerified,
              isGuarded: false,
              pinned,
            };
            return Effect.map(played[channel].answer(received), ({ body, headers = {}, status = 200 }) =>
              HttpClientResponse.fromWeb(request, new Response(body, { status, headers })),
            );
          },
        }),
      );
    return Http.of({
      verifying: clientOf(true, null),
      pinned: (certificate) => clientOf(false, certificate),
      outward: listening,
    });
  }),
);

/** Every system that wsctl knows how to speak to. */
export const layer = Layer.mergeAll(
  Layer.succeed(Mailboxes, mailboxes),
  http,
  Reach.layer,
  Layer.effect(Registries, Effect.map(registry, registriesOf)),
  Layer.succeed(Probe, probe),
  Layer.succeed(StandardRates, { on: () => Effect.succeed(rates) }),
  Layer.succeed(ExchangeRates, exchangeRates),
).pipe(Layer.provideMerge(Layer.merge(Elsewhere.layer, Channels.layer)));

/**
 * The plugins that come with wsctl, which the program is built on, as they
 * hear of what it does. They share what is remembered and the channels with
 * the systems above, and know where the world is by themselves.
 */
export const plugins = Layer.provide(bundledPlayed, http).pipe(
  Layer.provideMerge(Layer.merge(Elsewhere.layer, Channels.layer)),
  Layer.provide(Site.layer),
);
