/** Registrars, played by what they answer, and what is asked of them. */
import { Array, Effect, Layer, Record, Redacted, type Schema } from "effect";
import { UrlParams } from "effect/http";

import { CalendarDate } from "#domain/CalendarDate";
import { Phone } from "#domain/Phone";
import type { Registrant } from "#domain/Registrant";
import { CountryCode, Email, HostName } from "#domain/Text";
import type { Http } from "#server/modules/Http";
import type { RegistrarDriver, Registration, Transfer } from "#server/modules/Registrar";

import { type Received, type Reply, simulate } from "./http.ts";

export const ada: Registrant = {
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
};

export const name = HostName.make("example.co.uk");
export const expiresOn = CalendarDate.make("2027-03-01");

export const registration: Registration = {
  name,
  years: 2,
  nameservers: [HostName.make("ns1.example.net"), HostName.make("ns2.example.net")],
  registrant: ada,
  idProtection: true,
};

export const transfer: Transfer = { ...registration, authCode: Redacted.make("a&b=c+d") };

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
