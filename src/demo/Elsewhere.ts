/**
 * The other systems that wsctl speaks to, as the demo plays them: a panel, a
 * registrar, a payment processor, mailboxes, tax authorities, an access point
 * to Peppol, and programs that are told of events. They remember what they
 * were told in the same database, so that a world that was put away comes
 * back as a whole. Payment providers and tax authorities are those of the
 * plugins that come with wsctl, as an installation has them. Alipay and WeChat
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
  Record,
  Redacted,
  Schema,
  String,
  Struct,
} from "effect";
import type { SecureRandom } from "effect/crypto";
import { HttpClient, HttpClientError, HttpClientRequest, HttpClientResponse } from "effect/http";
import { KeyValueStore } from "effect/persistence";

import { Amount } from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { PayableId } from "#domain/Ids";
import { Money } from "#domain/Money";
import { Rate } from "#domain/Rate";
import { addressIn } from "#domain/Site";
import { CountryCode, CurrencyCode, Email, HostName } from "#domain/Text";
import type { Received } from "#plugin/Testing";
import { Mailboxes } from "#server/mail/Mailboxes";
import * as AccessPoint from "#server/modules/AccessPoint";
import * as Authority from "#server/modules/Authority";
import { ExchangeRates } from "#server/modules/ExchangeRates";
import type * as Gateway from "#server/modules/Gateway";
import { Http } from "#server/modules/Http";
import { type ModuleError, refused } from "#server/modules/ModuleError";
import * as Panel from "#server/modules/Panel";
import { Probe } from "#server/modules/Probe";
import * as Registrar from "#server/modules/Registrar";
import { Registries } from "#server/modules/Registries";
import { StandardRates } from "#server/modules/StandardRates";
import { bundled } from "#server/plugins/Bundled";
import * as Loader from "#server/plugins/Loader";
import { Reach } from "#server/security/Reach";
import { panelPassword } from "#server/security/Tokens";
import { Site } from "#server/Site";

import { play, RegisteredDomain, registrarsOf, registriesOf } from "./Registry.ts";

/** A hosting account at the panel. Those that were there before wsctl tell who has them, and since when. */
const PanelAccount = Schema.Struct({
  plan: Schema.String,
  isSuspended: Schema.Boolean,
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

const make = Effect.gen(function* () {
  const all = yield* KeyValueStore.KeyValueStore;
  const named = <S extends Schema.Constraint>(name: string, schema: S) =>
    KeyValueStore.toSchemaStore(KeyValueStore.prefix(all, `${name}:`), schema);
  return {
    accounts: named("account", PanelAccount),
    domains: named("domain", RegisteredDomain),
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

const panels = Effect.map(
  Effect.all([Elsewhere, Site, Effect.context<SecureRandom.SecureRandom>()]),
  ([{ accounts }, { url }, random]) => {
    const change = (username: string, values: Partial<typeof PanelAccount.Type>) =>
      Effect.flatMap(known(accounts.get(username)), (account) =>
        Effect.orDie(accounts.set(username, { ...account, ...values })),
      );
    // A machine here does nothing that one could see, so it only has to be there.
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
    // Where the panel chooses passwords, it has a new one each time.
    const choosing = (panel: Panel.Panel) => ({
      ...Struct.omit(panel, ["setPassword"]),
      newPassword: (account: Panel.Account) =>
        Effect.andThen(exists(account), Effect.provideContext(panelPassword(16, false), random)),
    });
    const definition = {
      usernameLength: 8,
      reservedPrefixes: ["test"],
      test: () => Effect.void,
    };
    const listing = {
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
    return Panel.Panels.of({
      cpanel: Panel.define("cpanel", {
        ...definition,
        ...listing,
        signIn: () => Effect.succeed(new URL(addressIn({ url: url.href }, path.panel("root")))),
        // Its mailboxes are not kept: each account has one, and the demo shows only that a new one is asked for.
        open: (_, settings) => ({
          ...panelOf(settings.package),
          addMailbox: () => Effect.void,
          mailboxes: ({ domain, username }) =>
            Effect.succeed([
              {
                address: `info@${domain ?? `${username}.example`}`,
                usedMegabytes: 40 + (Math.abs(Hash.string(username)) % 400),
                quotaMegabytes: 1024,
                suspended: false,
              },
            ]),
        }),
      }),
      directadmin: Panel.define("directadmin", {
        ...definition,
        ...listing,
        signIn: () => Effect.succeed(new URL(addressIn({ url: url.href }, path.panel("admin")))),
        open: (_, settings) => panelOf(settings.package),
      }),
      enhance: Panel.define("enhance", {
        ...definition,
        ...listing,
        open: (_, settings) => panelOf(settings.plan),
      }),
      hestiacp: Panel.define("hestiacp", {
        ...definition,
        ...listing,
        open: (_, settings) => panelOf(settings.package),
      }),
      interworx: Panel.define("interworx", {
        ...definition,
        ...listing,
        open: (_, settings) => panelOf(settings.package),
      }),
      plesk: Panel.define("plesk", {
        ...definition,
        ...listing,
        signIn: () => Effect.succeed(new URL(addressIn({ url: url.href }, path.panel("admin")))),
        open: (_, settings) => panelOf(settings.plan),
      }),
      virtualmin: Panel.define("virtualmin", {
        ...definition,
        ...listing,
        open: (_, settings) => panelOf(settings.plan),
      }),
      proxmox: Panel.define("proxmox", {
        ...definition,
        open: (_, settings) => ({
          ...panelOf(settings.guest),
          act: { start: exists, shutdown: exists, reboot: exists, reinstall: exists },
        }),
      }),
      virtualizor: Panel.define("virtualizor", {
        ...definition,
        open: (_, settings) => ({
          ...panelOf(`${settings.planId}`),
          act: { start: exists, shutdown: exists, reboot: exists, reinstall: exists },
        }),
      }),
      solusvm1: Panel.define("solusvm1", {
        ...definition,
        open: (_, settings) => ({
          ...panelOf(settings.planName),
          act: { start: exists, shutdown: exists, reboot: exists, reinstall: exists },
        }),
      }),
      solusvm2: Panel.define("solusvm2", {
        ...definition,
        open: (_, settings) => ({
          ...choosing(panelOf(`${settings.planId}`)),
          act: { start: exists, shutdown: exists, reboot: exists, reinstall: exists },
        }),
      }),
      hetzner: Panel.define("hetzner", {
        ...definition,
        open: (_, settings) => ({
          ...choosing(panelOf(settings.serverType)),
          act: { start: exists, shutdown: exists, reboot: exists, reinstall: exists },
        }),
      }),
      pterodactyl: Panel.define("pterodactyl", {
        ...definition,
        open: (_, settings) => ({
          ...panelOf(`${settings.eggId}`),
          act: { start: exists, shutdown: exists, reboot: exists, reinstall: exists },
        }),
      }),
    });
  },
);

/** For how many days a domain is on its way from another registrar. */
const journey = 5;
/** Names as short as this were all taken long ago. */
const longestTaken = 4;

const registry = Effect.map(Elsewhere, ({ domains }) => ({
  get: (name: HostName) => Effect.orDie(domains.get(name)),
  put: (name: HostName, domain: RegisteredDomain) => Effect.orDie(domains.set(name, domain)),
  heard: () => Effect.void,
  journey,
  isTaken: (name: HostName) => String.split(".")(name)[0].length <= longestTaken,
}));

/** What the processor keeps of a payment: one and a half percent. */
/** What the payment provider of the demo holds in a currency of the sample. */
const held = (amount: number, code: string): Money => ({
  amount: Amount.make(amount),
  currency: { code: CurrencyCode.make(code), decimals: 2 },
});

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
    returned: ({ customer, payableId }) =>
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
                  kept: {
                    token: Redacted.make(`card_${customer.id}`),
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
    balance: Effect.succeed([
      { available: held(184_250, "EUR"), total: held(203_975, "EUR") },
      { available: held(41_200, "USD"), total: held(41_200, "USD") },
    ]),
  };
  return gateway;
});

/** The servers of the demo always work, and have a little more to do at some hours than at others. */
const probe = Probe.of({
  isAnswering: () => Effect.succeed(true),
  vitals: ({ hostname }) =>
    Effect.map(DateTime.now, (now) => {
      const hour = Math.floor(DateTime.toEpochMillis(now) / 3_600_000);
      return {
        load: (Math.abs(Hash.string(`${hostname}${hour}`)) % 250) / 100,
        startedAt: DateTime.startOf(DateTime.subtract(now, { days: 1 }), "month"),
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

/** The plugins that come with wsctl, with the systems below some of them played. */
const bundledPlayed = Loader.playing(
  Effect.succeed(bundled),
  Effect.map(processor, (played) => ({
    gateways: Record.fromEntries(Array.map(processors, (name) => [name, played])),
    authorities: { vies: authority, hmrc: authority },
  })),
);

/** An access point through which every document arrives at once. */
const accessPoints = AccessPoint.AccessPoints.of({
  einvoicebe: AccessPoint.define("einvoicebe", () => ({
    trial: Effect.void,
    upload: (ubl) => Effect.succeed(`DEMO-${Hash.string(ubl)}`),
    send: () => Effect.void,
    progress: () => Effect.succeed({ state: "delivered" }),
  })),
});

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
  Layer.effect(Panel.Panels, panels),
  Layer.effect(
    Registrar.Registrars,
    Effect.map(registry, (played) => registrarsOf(play(played))),
  ),
  Layer.effect(Registries, Effect.map(registry, registriesOf)),
  Layer.succeed(Probe, probe),
  Layer.succeed(AccessPoint.AccessPoints, accessPoints),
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
