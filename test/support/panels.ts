/** Panels, played by what they answer, with a server and the account of a shop on it. */
import { Array, Effect, Layer, pipe, Predicate, Record, Redacted, String, Struct } from "effect";

import { ServiceId } from "#domain/Ids";
import { Email, HostName } from "#domain/Text";
import type { Http } from "#server/modules/Http";
import type { ModuleError } from "#server/modules/ModuleError";
import type { Account, Panel, PanelDriver, Server } from "#server/modules/Panel";

import { type Received, type Reply, simulate } from "./http.ts";

export const server: Server = {
  hostname: HostName.make("panel.example.net"),
  ip: "192.0.2.10",
  port: null,
  verified: true,
  fingerprint: null,
  username: "reseller",
  secret: Redacted.make("TOKEN123"),
  nameservers: [],
};

export const account: Account = {
  id: ServiceId.make("019b3a5e-0000-7000-8000-000000000001"),
  owner: {
    name: "Jo",
    company: "",
    email: Email.make("jo@example.org"),
    isProven: true,
    language: "en",
    country: null,
  },
  domain: HostName.make("example.com"),
  username: "joshop",
  password: Redacted.make("s3cret&=x"),
  quantity: 1,
  options: {},
  data: {},
  others: [],
  fields: {},
};

/** The last part of the address. */
const commandOf = ({ pathname }: URL): string => String.replace(/^.*\//, "")(pathname);

const parametersOf = ({ body, method, url }: Received) =>
  Record.fromEntries(method === "GET" ? url.searchParams : new URLSearchParams(body));

/** A driver whose panel has an answer for each command, or one that depends on the request, and the commands that it was given so far. */
export const play = Effect.fnUntraced(function* (
  driver: Effect.Effect<PanelDriver, never, Http>,
  answers: Readonly<Record<string, Reply | ((request: Received) => Reply)>>,
) {
  const { http, received } = yield* simulate((request) => {
    const answer = answers[commandOf(request.url)] ?? { status: 404, body: "" };
    return Predicate.isFunction(answer) ? answer(request) : answer;
  });
  return {
    driver: yield* Effect.provide(driver, yield* Layer.build(http)),
    received,
    calls: Effect.map(
      received,
      Array.map((request) => [commandOf(request.url), parametersOf(request)] as const),
    ),
  };
});

/** Someone who has signed up with an address that may be somebody else's. */
export const unproven = (one: Account, others: Account["others"] = []): Account => ({
  ...one,
  owner: { ...one.owner, isProven: false },
  others,
});

/** Why nothing is made for them where somebody has the address already. */
export const addressTaken = {
  reason: "Unreachable",
  detail:
    "Somebody has the address of the customer at the panel, and the customer has not confirmed that it is theirs.",
};

/** Why something was not done. */
export const failureOf = <A, R>(attempt: Effect.Effect<A, ModuleError, R>) =>
  pipe(attempt, Effect.flip, Effect.map(Struct.pick(["reason", "detail"])));

/** Gives an account the password that it carries, at a panel that takes one. */
export const givePassword = (panel: Panel, given: Account) =>
  Effect.flatMap(Effect.orDie(Effect.fromNullishOr(panel.setPassword)), (give) => give(given));
