/**
 * A registrar that is played. It does everything that any of them can do and
 * remembers what it was told, for the demo and for tests alike. The registries
 * behind it know what it has registered.
 */
import { Array, BigDecimal, DateTime, Effect, Equal, Option, pipe, Redacted, Schema, String, Struct } from "effect";
import { Headers } from "effect/http";

import * as CalendarDate from "#domain/CalendarDate";
import type { Cost } from "#domain/Costs";
import { Information } from "#domain/Domains";
import { Contacts } from "#domain/Registrant";
import { RegistryValues } from "#domain/RegistryFields";
import { SigningKey } from "#domain/Signing";
import { CurrencyCode, Extension, HostName } from "#domain/Text";
import { isComingDomain } from "#domain/Vocabulary";
import { Forward, Host, ZoneRecord } from "#domain/Zone";
import { type ModuleError, refused } from "#server/modules/ModuleError";
import type * as Registrar from "#server/modules/Registrar";
import { Registries } from "#server/modules/Registries";

/** What the registrar knows of a domain. */
export const RegisteredDomain = Schema.Struct({
  status: Information.fields.status,
  reason: Schema.optionalKey(Schema.String),
  /** When a domain arrives that the registry has not given yet. Nothing if that is not foreseen. */
  arrivesOn: Schema.NullOr(CalendarDate.CalendarDate),
  expiresOn: CalendarDate.CalendarDate,
  nameservers: Schema.Array(HostName),
  isLocked: Schema.Boolean,
  contacts: Schema.toEncoded(Contacts),
  fields: RegistryValues,
  isVerified: Schema.Boolean,
  idProtection: Schema.Boolean,
  records: Schema.Array(ZoneRecord),
  forwards: Schema.Array(Forward),
  hosts: Schema.Array(Host),
  keys: Schema.Array(SigningKey),
});
export type RegisteredDomain = typeof RegisteredDomain.Type;

/** What the registrar is played with. */
interface Play {
  /** Where it keeps the domains. */
  readonly get: (name: HostName) => Effect.Effect<Option.Option<RegisteredDomain>>;
  /** The names of all of them. */
  readonly held: Effect.Effect<Iterable<HostName>>;
  readonly put: (name: HostName, domain: RegisteredDomain) => Effect.Effect<void>;
  /** Hears of each call that costs money or changes something, and can have it fail. */
  readonly heard: (call: string) => Effect.Effect<void, ModuleError>;
  /** For how many days a domain is on its way from another registrar. Nothing if it only arrives when the play says so. */
  readonly journey: number | null;
  /** Whether somebody elsewhere has a name. */
  readonly isTaken: (name: HostName) => boolean;
  /** What it asks of the operator for each extension. */
  readonly costs: Effect.Effect<ReadonlyArray<Registrar.ExtensionCosts>>;
}

/** The name servers that answer with the records that the registrar keeps. */
export const ownNameservers = [HostName.make("ns1.registrar.example"), HostName.make("ns2.registrar.example")];

const dollar = CurrencyCode.make("USD");
export const dollars = (amount: string): Cost => ({ amount: BigDecimal.fromStringUnsafe(amount), currency: dollar });

/** What each extension costs the operator. */
export const priceList = Array.map(
  [
    [".com", "10.44", "10.44", "10.44", "70.00"],
    [".net", "12.10", "12.10", "12.10", "70.00"],
    [".org", "8.50", "11.80", "11.80", "70.00"],
    [".io", "34.00", "48.00", "48.00", "90.00"],
    [".dev", "11.20", "11.20", "11.20", "80.00"],
    [".shop", "2.90", "31.00", "31.00", "80.00"],
  ] as const,
  ([extension, register, transfer, renew, restore]): Registrar.ExtensionCosts => ({
    extension: Extension.make(extension),
    register: dollars(register),
    transfer: dollars(transfer),
    renew: dollars(renew),
    restore: dollars(restore),
  }),
);

const isServedBy = (nameservers: ReadonlyArray<HostName>) =>
  Array.every(nameservers, (server) => Array.contains(ownNameservers, server));

/** Names that begin like this cost more than others. */
const premium: Registrar.Premium = { register: dollars("240.00"), renew: dollars("180.00") };
const premiumOf = (name: HostName) => (String.startsWith("premium")(name) ? premium : null);

/** The registry takes as long with names that begin like this as with a transfer. */
const isSlow = String.startsWith("slow");

/** Refuses a name for another price than it has, and tells the price of those that have one of their own. */
const charged = (name: HostName, kind: keyof Registrar.Premium, accepted: Cost | null) => {
  const asked = premiumOf(name)?.[kind] ?? null;
  return Equal.equals(asked, accepted)
    ? Effect.succeed(asked === null ? name : `${name} for ${BigDecimal.format(asked.amount)}`)
    : refused("The registry asks another price for this name.");
};

export const today = DateTime.withCurrentZoneOffset(CalendarDate.today, 0);

export const play = ({ costs, get, heard, isTaken, journey, held, put }: Play) => {
  const find = (name: HostName) =>
    Effect.flatMap(
      get(name),
      Option.match({ onNone: () => refused("There is no such domain."), onSome: Effect.succeed }),
    );
  const change = Effect.fnUntraced(function* (call: string, name: HostName, values: Partial<RegisteredDomain>) {
    yield* heard(`${call} ${name}`);
    yield* put(name, { ...(yield* find(name)), ...values });
  });
  const begin = Effect.fnUntraced(function* (
    call: string,
    { contacts, fields, idProtection, name, nameservers, years }: Registrar.Transfer | Registrar.Registration,
    status: RegisteredDomain["status"],
  ) {
    yield* heard(call);
    yield* put(name, {
      status,
      arrivesOn: status === "active" || journey === null ? null : CalendarDate.addDays(yield* today, journey),
      expiresOn: CalendarDate.addYears(yield* today, years),
      nameservers: Array.isReadonlyArrayNonEmpty(nameservers) ? nameservers : ownNameservers,
      isLocked: true,
      contacts: yield* Effect.orDie(Schema.encodeEffect(Contacts)(contacts)),
      fields,
      isVerified: false,
      idProtection,
      records: [],
      forwards: [],
      hosts: [],
      keys: [],
    });
  });

  return {
    check: Effect.fnUntraced(function* (names: ReadonlyArray<HostName>) {
      yield* heard("check");
      return yield* Effect.forEach(names, (name) =>
        Effect.map(get(name), (found): Registrar.Availability => ({
          name,
          isAvailable: Option.isNone(found) && !isTaken(name),
          premium: premiumOf(name),
        })),
      );
    }),
    register: Effect.fnUntraced(function* (registration: Registrar.Registration) {
      const { language, name } = registration;
      const what = yield* charged(name, "register", registration.premium);
      const status = isSlow(name) ? "pending_registration" : "active";
      yield* begin(`register ${what}${language === null ? "" : ` in ${language}`}`, registration, status);
      return status;
    }),
    transfer: (transfer: Registrar.Transfer) => begin(`transfer ${transfer.name}`, transfer, "pending_transfer"),
    renew: Effect.fnUntraced(function* ({ expiresOn, name, premium: accepted, years }: Registrar.Renewal) {
      const what = yield* charged(name, "renew", accepted);
      yield* heard(`renew ${years} ${what}`);
      yield* put(name, { ...(yield* find(name)), expiresOn: CalendarDate.addYears(expiresOn, years) });
    }),
    find: Effect.fnUntraced(function* (name: HostName) {
      const { arrivesOn, status, ...domain } = yield* find(name);
      const day = yield* today;
      const hasArrived = isComingDomain(status) && arrivesOn !== null && arrivesOn <= day;
      const now = hasArrived ? "active" : status;
      return {
        ...Struct.pick(domain, ["expiresOn", "isLocked", "nameservers"]),
        ...(domain.reason === undefined ? {} : { reason: domain.reason }),
        status: now === "active" && domain.expiresOn < day ? "expired" : now,
      } satisfies Information;
    }),
    setNameservers: (name: HostName, nameservers: ReadonlyArray<HostName>) =>
      change("nameservers", name, {
        nameservers: Array.isReadonlyArrayNonEmpty(nameservers) ? nameservers : ownNameservers,
      }),
    setLock: (name: HostName, isLocked: boolean) => change(isLocked ? "lock" : "unlock", name, { isLocked }),
    authCode: (name: HostName) => Effect.as(find(name), Redacted.make(`EPP-${String.toUpperCase(name)}`)),
    contacts: {
      get: (name: HostName) => Effect.map(find(name), Struct.get("contacts")),
      set: Effect.fnUntraced(function* (name: HostName, contacts: Contacts, fields: RegistryValues) {
        const encoded = yield* Effect.orDie(Schema.encodeEffect(Contacts)(contacts));
        const { fields: known } = yield* find(name);
        yield* change("contacts", name, { contacts: encoded, fields: { ...known, ...fields } });
      }),
    },
    verification: {
      get: (name: HostName) => Effect.map(find(name), ({ isVerified }) => ({ isVerified, isChanging: false })),
      resend: (name: HostName) => change("verification", name, {}),
    },
    records: {
      get: (name: HostName) =>
        Effect.map(find(name), ({ nameservers, records }) => ({
          isServed: isServedBy(nameservers),
          records,
          others: [],
        })),
      set: (name: HostName, records: ReadonlyArray<ZoneRecord>) => change("records", name, { records }),
    },
    forwards: {
      get: (name: HostName) =>
        Effect.map(find(name), ({ forwards, nameservers }) => ({ isServed: isServedBy(nameservers), forwards })),
      set: (name: HostName, forwards: ReadonlyArray<Forward>) => change("forwards", name, { forwards }),
    },
    idProtection: (name: HostName, idProtection: boolean) =>
      change(idProtection ? "protect" : "unprotect", name, { idProtection }),
    hosts: {
      list: (name: HostName) => Effect.map(find(name), Struct.get("hosts")),
      put: (name: HostName, host: Host) =>
        Effect.flatMap(find(name), ({ hosts }) =>
          change("host", name, { hosts: [...Array.filter(hosts, (one) => one.name !== host.name), host] }),
        ),
      remove: (name: HostName, host: HostName) =>
        Effect.flatMap(find(name), ({ hosts }) =>
          change("unhost", name, { hosts: Array.filter(hosts, (one) => one.name !== host) }),
        ),
    },
    signing: {
      list: (name: HostName) => Effect.map(find(name), Struct.get("keys")),
      add: (name: HostName, key: SigningKey) =>
        Effect.flatMap(find(name), ({ keys }) => change(`sign with ${key.keyTag}`, name, { keys: [...keys, key] })),
      remove: (name: HostName, key: SigningKey) =>
        Effect.flatMap(find(name), ({ keys }) =>
          change(`forget ${key.keyTag}`, name, { keys: Array.filter(keys, (one) => !Equal.equals(one, key)) }),
        ),
    },
    release: (name: HostName, tag: string) => change(`release ${tag}`, name, { status: "transferred_away" }),
    removal: (name: HostName) => change("delete", name, { status: "cancelled" }),
    restore: (name: HostName) => change("restore", name, { status: "active" }),
    inventory: Effect.flatMap(held, (all) =>
      Effect.forEach(all, (name) =>
        Effect.map(find(name), ({ expiresOn, isLocked }): Registrar.Holding => ({ name, expiresOn, isLocked })),
      ),
    ),
    prices: costs,
    suggestions: (words: string, extensions: ReadonlyArray<Extension>, most: number) =>
      Effect.succeed(
        pipe(
          Array.flatMap(["get", "my", "the"], (before) =>
            Array.map(extensions, (extension) => `${before}${String.replaceAll(" ", "")(words)}${extension}`),
          ),
          Array.map((name) => Schema.decodeOption(HostName)(name)),
          Array.getSomes,
          Array.take(most),
        ),
      ),
  };
};

/** The registrars that come with wsctl, each played with what it can do. */
export const registrarsOf = (all: ReturnType<typeof play>) =>
  ({
    namecheap: Struct.omit(all, ["authCode", "release", "removal", "suggestions", "verification"]),
    namesilo: Struct.omit(all, ["release", "removal", "suggestions"]),
    resellerclub: Struct.omit(all, ["forwards"]),
  }) satisfies Record<string, Registrar.Registrar>;

/** A domain as an RDAP server describes it (RFC 9083). */
const described = (
  name: HostName,
  registrar: string,
  { expiresOn, isLocked, nameservers }: Pick<RegisteredDomain, "expiresOn" | "isLocked" | "nameservers">,
) => ({
  objectClassName: "domain",
  ldhName: name,
  status: isLocked ? ["client transfer prohibited"] : ["active"],
  events: [{ eventAction: "expiration", eventDate: `${expiresOn}T00:00:00Z` }],
  entities: [
    {
      objectClassName: "entity",
      roles: ["registrar"],
      vcardArray: [
        "vcard",
        [
          ["version", {}, "text", "4.0"],
          ["fn", {}, "text", registrar],
        ],
      ],
    },
  ],
  nameservers: Array.map(nameservers, (ldhName) => ({ objectClassName: "nameserver", ldhName })),
  secureDNS: { delegationSigned: false },
});

/** The registries of all extensions. They know what the played registrar has registered, and what others have. */
export const registriesOf = ({ get, isTaken }: Pick<Play, "get" | "isTaken">) => {
  const describe = (name: HostName) =>
    Effect.flatMap(get(name), (found) =>
      Option.isSome(found)
        ? Effect.succeedSome(described(name, "Played Registrar", found.value))
        : Effect.map(today, (day) =>
            isTaken(name)
              ? Option.some(
                  described(name, "Another Registrar", {
                    expiresOn: CalendarDate.addYears(day, 1),
                    // So that it can be moved here.
                    isLocked: false,
                    nameservers: [HostName.make("ns1.elsewhere.example"), HostName.make("ns2.elsewhere.example")],
                  }),
                )
              : Option.none(),
          ),
    );
  return Registries.of({
    rdapServer: () => Effect.succeedSome(new URL("https://rdap.registry.example/")),
    rdap: (_, name) =>
      Effect.flatMap(
        describe(name),
        Option.match({
          onNone: () => Effect.succeed({ status: 404, headers: Headers.empty, text: "" }),
          onSome: (domain) =>
            Effect.map(Effect.orDie(Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown))(domain)), (text) => ({
              status: 200,
              headers: Headers.empty,
              text,
            })),
        }),
      ),
    whois: (_, name) =>
      Effect.map(
        describe(name),
        Option.match({
          onNone: () => `No match for "${String.toUpperCase(name)}".\r\n`,
          onSome: ({ status }) =>
            `Domain Name: ${String.toUpperCase(name)}\r\nDomain Status: ${Array.join(status, ", ")}\r\n`,
        }),
      ),
  });
};
