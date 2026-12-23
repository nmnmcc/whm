/**
 * Registrars, played by what they answer, and what wsctl asks of them for a
 * domain with two people in its contacts.
 *
 * @since 0.1.0
 */
import { Array, BigDecimal, Effect, Layer, Option, Record, Redacted, type Schema, Struct } from "effect";
import { UrlParams } from "effect/http";

import { CalendarDate } from "#domain/CalendarDate";
import type { Cost } from "#domain/Costs";
import { FieldKey } from "#domain/CustomFields";
import { Phone } from "#domain/Phone";
import { inRoles, onlyRegistrant, type Registrant } from "#domain/Registrant";
import type { RegistryValues } from "#domain/RegistryFields";
import { CountryCode, CurrencyCode, Email, HostName } from "#domain/Text";
import type { Contacts, Registration, Transfer } from "#server/modules/Registrar";
import { type PlacedRegistrant, verifyRegistrant } from "#server/Places";

import type { RegistrarKind } from "./Kinds.ts";
import { type Received, type Reply, services, simulate } from "./Systems.ts";

/**
 * Someone whose address is as wsctl keeps it. One whose area its country does
 * not have stops the test.
 *
 * @since 0.1.0
 */
export const placed = (registrant: Registrant): PlacedRegistrant =>
  Effect.runSync(Effect.orDie(verifyRegistrant(registrant)));

/**
 * The registrant of the domain, at a company in London.
 *
 * @since 0.1.0
 */
export const ada: PlacedRegistrant = placed({
  givenName: "Ada",
  familyName: "Lovelace",
  organization: "Analytical Engines Ltd",
  email: Email.make("ada@example.org"),
  phone: Phone.make("+442071234567"),
  address: {
    country: CountryCode.make("GB"),
    area: "",
    locality: "London",
    district: "",
    postcode: "SW1Y 4JH",
    sortingCode: "",
    lines: ["12 St James's Square"],
  },
});

/**
 * Looks after the domain for its registrant.
 *
 * @since 0.1.0
 */
export const grace: PlacedRegistrant = {
  ...ada,
  givenName: "Grace",
  familyName: "Hopper",
  organization: "",
  email: Email.make("grace@example.net"),
};

/**
 * The same person in every role.
 *
 * @since 0.1.0
 */
export const everyRole = (registrant: PlacedRegistrant): Contacts => inRoles(onlyRegistrant(registrant), null);

/**
 * The domain, and the day on which it expires.
 *
 * @since 0.1.0
 */
export const name: HostName = HostName.make("example.co.uk");
export const expiresOn: CalendarDate = CalendarDate.make("2027-03-01");

/**
 * What wsctl asks to have the domain registered.
 *
 * @since 0.1.0
 */
export const registration: Registration = {
  name,
  years: 2,
  nameservers: [HostName.make("ns1.example.net"), HostName.make("ns2.example.net")],
  contacts: { ...everyRole(ada), tech: grace },
  idProtection: true,
  premium: null,
  language: null,
  fields: {},
};

/**
 * What it asks to have it come from another registrar.
 *
 * @since 0.1.0
 */
export const transfer: Transfer = {
  ...Struct.omit(registration, ["language", "premium"]),
  authCode: Redacted.make("a&b=c+d"),
};

/**
 * What was filled into the fields of a registry, by their keys.
 *
 * @since 0.1.0
 */
export const valuesOf = (values: Readonly<Record<string, string | boolean>>): RegistryValues =>
  Record.mapKeys(values, (key) => FieldKey.make(key));

/**
 * An amount in dollars, such as `"10.98"`, as a registrar names its prices.
 *
 * @since 0.1.0
 */
export const dollars = (amount: string): Cost => ({
  amount: BigDecimal.fromStringUnsafe(amount),
  currency: CurrencyCode.make("USD"),
});

/**
 * The parameters of a request. Those that come more than once are lists.
 *
 * @since 0.1.0
 */
export const parametersOf = ({ body, method, url }: Received) =>
  UrlParams.toRecord(UrlParams.fromInput(method === "GET" ? url.searchParams : new URLSearchParams(body)));

/**
 * A registrar to be played.
 *
 * @since 0.1.0
 */
export interface Play {
  readonly kind: RegistrarKind;
  readonly settings: Schema.Json;
  /** The name of what a request asks for. */
  readonly commandOf: (request: Received) => string;
  /** The parameters that every request has, which `calls` leaves out. */
  readonly usual: ReadonlyArray<string>;
}

/**
 * A registrar that has an answer for each command, the requests that it was
 * sent so far, and the same as commands with their parameters.
 *
 * @since 0.1.0
 */
export const play = Effect.fnUntraced(function* (
  { commandOf, kind, settings, usual }: Play,
  answers: Readonly<Record<string, Reply>>,
) {
  const { http, received } = yield* simulate((request) => answers[commandOf(request)] ?? { status: 404, body: "" });
  const calls = Effect.map(
    received,
    Array.map(
      (request) =>
        [
          commandOf(request),
          Record.filter(parametersOf(request), (_, parameter) => !Array.contains(usual, parameter)),
        ] as const,
    ),
  );
  return {
    registrar: yield* Effect.provide(kind.open(settings), yield* Layer.build(services(http))),
    received,
    calls,
    lastCall: Effect.flatMap(calls, (all) => Effect.fromOption(Array.last(all))),
  };
});

/**
 * What a registrar offers beyond what all of them do. A test that asks for
 * something that it lacks is wrong.
 *
 * @since 0.1.0
 */
export const extra = <A>(offered: A | undefined): A => Option.getOrThrow(Option.fromUndefinedOr(offered));
