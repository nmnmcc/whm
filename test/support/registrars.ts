/** Registrars, played by what they answer, and what is asked of them. */
import { assert } from "@effect/vitest";
import { Array, BigDecimal, Effect, Layer, Record, Redacted, type Schema, Struct } from "effect";
import { UrlParams } from "effect/http";

import { CalendarDate } from "#domain/CalendarDate";
import type { Cost } from "#domain/Costs";
import { FieldKey } from "#domain/CustomFields";
import { Phone } from "#domain/Phone";
import { inRoles, onlyRegistrant } from "#domain/Registrant";
import type { RegistryValues } from "#domain/RegistryFields";
import { CountryCode, CurrencyCode, Email, HostName } from "#domain/Text";
import type { Http } from "#server/modules/Http";
import type { RegistrarDriver, Registration, Transfer } from "#server/modules/Registrar";
import type { PlacedRegistrant } from "#server/Places";

import { type Received, type Reply, simulate } from "./http.ts";
import { placedRegistrant } from "./places.ts";

/** The same person in every role. */
export const everyRole = (registrant: PlacedRegistrant) => inRoles(onlyRegistrant(registrant), null);

export const ada = placedRegistrant({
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

/** Looks after the domain for its registrant. */
export const grace: PlacedRegistrant = {
  ...ada,
  givenName: "Grace",
  familyName: "Hopper",
  organization: "",
  email: Email.make("grace@example.net"),
};

export const name = HostName.make("example.co.uk");
export const expiresOn = CalendarDate.make("2027-03-01");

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

/** Values of the fields of a registrar, by their keys. */
export const valuesOf = (values: Readonly<Record<string, string | boolean>>): RegistryValues =>
  Record.mapKeys(values, (key) => FieldKey.make(key));

export const transfer: Transfer = {
  ...Struct.omit(registration, ["language", "premium"]),
  authCode: Redacted.make("a&b=c+d"),
};

/** The parameters of a request. Those that come more than once are lists. */
export const parametersOf = ({ body, method, url }: Received) =>
  UrlParams.toRecord(UrlParams.fromInput(method === "GET" ? url.searchParams : new URLSearchParams(body)));

export interface Play {
  readonly driver: Effect.Effect<RegistrarDriver, never, Http>;
  readonly settings: Schema.Json;
  /** The name of what a request asks for. */
  readonly commandOf: (request: Received) => string;
  /** The parameters that every request has. */
  readonly usual: ReadonlyArray<string>;
}

/** A registrar that has an answer for each command, and the commands that it was given so far. */
export const play = Effect.fnUntraced(function* (
  { commandOf, driver, settings, usual }: Play,
  answers: Readonly<Record<string, Reply>>,
) {
  const { http, received } = yield* simulate((request) => answers[commandOf(request)] ?? { status: 404, body: "" });
  const { open } = yield* Effect.provide(driver, yield* Layer.build(http));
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
    registrar: yield* open(settings),
    received,
    calls,
    lastCall: Effect.flatMap(calls, (all) => Effect.fromOption(Array.last(all))),
  };
});

/** What a driver offers beyond what all of them do. */
export const extra = <A>(offered: A | undefined): A => {
  assert.isDefined(offered);
  return offered;
};

export const dollars = (amount: string): Cost => ({
  amount: BigDecimal.fromStringUnsafe(amount),
  currency: CurrencyCode.make("USD"),
});
