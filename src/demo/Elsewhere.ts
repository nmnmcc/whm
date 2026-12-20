/**
 * The other systems that wsctl speaks to, as the demo plays them: a panel, a
 * registrar, a payment processor, mailboxes and tax authorities. They remember
 * what they were told in the same database, so that a world that was put away
 * comes back as a whole.
 */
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
import { HttpClient, HttpClientError } from "effect/http";
import { KeyValueStore } from "effect/persistence";

import { Amount } from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { PayableId } from "#domain/Ids";
import { Money } from "#domain/Money";
import { Rate } from "#domain/Rate";
import { addressIn } from "#domain/Site";
import { CountryCode, Email, HostName } from "#domain/Text";
import { Mailboxes } from "#server/mail/Mailboxes";
import * as Authority from "#server/modules/Authority";
import * as Gateway from "#server/modules/Gateway";
import { banktransfer } from "#server/modules/gateways/BankTransfer";
import { Http } from "#server/modules/Http";
import { type ModuleError, refused } from "#server/modules/ModuleError";
import * as Panel from "#server/modules/Panel";
import { Probe } from "#server/modules/Probe";
import * as Registrar from "#server/modules/Registrar";
import { StandardRates } from "#server/modules/StandardRates";
import { Site } from "#server/Site";

/** A hosting account at the panel. Those that were there before wsctl tell who has them, and since when. */
const PanelAccount = Schema.Struct({
  plan: Schema.String,
  isSuspended: Schema.Boolean,
  domain: Schema.NullOr(HostName),
  email: Schema.optionalKey(Email),
  since: Schema.optionalKey(CalendarDate.CalendarDate),
});

/** Accounts that the panel has had for years. */
const earlier: ReadonlyArray<readonly [username: string, account: typeof PanelAccount.Type]> = [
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

/** Puts the accounts on the panel that it had before wsctl came. */
export const putEarlier = Effect.gen(function* () {
  const { accounts } = yield* Elsewhere;
  yield* Effect.forEach(earlier, ([username, account]) => Effect.orDie(accounts.set(username, account)));
});

/** A domain at the registrar. One that comes from another registrar arrives some days later. */
const RegisteredDomain = Schema.Struct({
  arrivesOn: CalendarDate.CalendarDate,
  expiresOn: CalendarDate.CalendarDate,
  nameservers: Schema.Array(HostName),
  isLocked: Schema.Boolean,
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

const today = DateTime.withCurrentZoneOffset(CalendarDate.today, 0);

const inYears = (day: CalendarDate.CalendarDate, years: number) =>
  CalendarDate.addMonths(day, 12 * years, CalendarDate.dayOfMonth(day));

const panels = Effect.map(Effect.all([Elsewhere, Site]), ([{ accounts }, { url }]) => {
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
      open: (_, settings) => panelOf(settings.package),
    }),
    directadmin: Panel.define("directadmin", {
      ...definition,
      ...listing,
      open: (_, settings) => panelOf(settings.package),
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
    plesk: Panel.define("plesk", { ...definition, ...listing, open: (_, settings) => panelOf(settings.plan) }),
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
    solusvm2: Panel.define("solusvm2", {
      ...definition,
      open: (_, settings) => ({
        ...panelOf(`${settings.planId}`),
        act: { start: exists, shutdown: exists, reboot: exists, reinstall: exists },
      }),
    }),
    hetzner: Panel.define("hetzner", {
      ...definition,
      open: (_, settings) => ({
        ...panelOf(settings.serverType),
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
});

/** For how many days a domain is on its way from another registrar. */
const journey = 5;
/** Names as short as this were all taken long ago. */
const longestTaken = 4;

const registrars = Effect.map(Elsewhere, ({ domains }) => {
  const begin = ({ name, nameservers, years }: Registrar.Registration, days: number) =>
    Effect.flatMap(today, (day) =>
      domains.set(name, {
        arrivesOn: CalendarDate.addDays(day, days),
        expiresOn: inYears(day, years),
        nameservers,
        isLocked: true,
      }),
    ).pipe(Effect.orDie);
  const change = (name: HostName, values: Partial<typeof RegisteredDomain.Type>) =>
    Effect.flatMap(known(domains.get(name)), (domain) => Effect.orDie(domains.set(name, { ...domain, ...values })));
  const registrar: Registrar.Registrar = {
    check: Effect.forEach((name) =>
      Effect.map(Effect.orDie(domains.get(name)), (found) => ({
        name,
        isAvailable: Option.isNone(found) && String.split(".")(name)[0].length > longestTaken,
        isPremium: false,
      })),
    ),
    register: (registration) => begin(registration, 0),
    transfer: (transfer) => begin(transfer, journey),
    renew: (name, years, expiresOn) => change(name, { expiresOn: inYears(expiresOn, years) }),
    find: (name) =>
      Effect.map(
        Effect.all([known(domains.get(name)), today]),
        ([{ arrivesOn, expiresOn, isLocked, nameservers }, day]) => ({
          status: day < arrivesOn ? "pending_transfer" : expiresOn < day ? "expired" : "active",
          expiresOn,
          nameservers,
          isLocked,
        }),
      ),
    setNameservers: (name, nameservers) => change(name, { nameservers }),
    setLock: (name, isLocked) => change(name, { isLocked }),
    authCode: (name) => Effect.as(known(domains.get(name)), Redacted.make(`DEMO-${String.toUpperCase(name)}`)),
  };
  return Registrar.Registrars.of({
    namecheap: Registrar.define("namecheap", () => registrar),
    namesilo: Registrar.define("namesilo", () => registrar),
    resellerclub: Registrar.define("resellerclub", () => registrar),
  });
});

/** What the processor keeps of a payment: one and a half percent. */
const feeOf = ({ amount, currency }: Money): Money => ({ currency, amount: Amount.make(Math.round(amount * 0.015)) });

const gateways = Effect.map(Effect.all([Elsewhere, Site, banktransfer]), ([{ bills }, { url }, transfer]) => {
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
  };
  return Gateway.Gateways.of({
    banktransfer: transfer,
    paypal: Gateway.define("paypal", () => gateway),
    stripe: Gateway.define("stripe", () => gateway),
  });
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

const authorities = Authority.Authorities.of({
  hmrc: Authority.define("hmrc", () => authority),
  vies: Authority.define("vies", () => authority),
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

/** Nobody writes to the demo. */
const mailboxes = Mailboxes.of({
  open: () =>
    Effect.succeed({
      validity: 1n,
      waiting: [],
      isMore: false,
      read: () => refused("There is no such mail here."),
      remove: () => Effect.void,
    }),
});

/** Whatever is not played here is out of reach. */
const nowhere = HttpClient.make((request) =>
  Effect.fail(new HttpClientError.HttpClientError({ reason: new HttpClientError.TransportError({ request }) })),
);

/** Every system that wsctl knows how to speak to. */
export const layer = Layer.mergeAll(
  Layer.succeed(Mailboxes, mailboxes),
  Layer.succeed(Http, Http.of({ verifying: nowhere, trusting: nowhere })),
  Layer.effect(Panel.Panels, panels),
  Layer.effect(Registrar.Registrars, registrars),
  Layer.effect(Gateway.Gateways, gateways),
  Layer.succeed(Probe, probe),
  Layer.succeed(Authority.Authorities, authorities),
  Layer.succeed(StandardRates, { on: () => Effect.succeed(rates) }),
).pipe(Layer.provideMerge(Elsewhere.layer));
