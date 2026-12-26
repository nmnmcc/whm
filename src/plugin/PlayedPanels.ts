/**
 * Panels, played by what they answer, with a server and the account of a shop
 * on it.
 *
 * @since 0.1.0
 */
import { Array, Effect, Layer, Predicate, Record, Redacted, String } from "effect";

import { ServiceId } from "#domain/Ids";
import { Email, HostName } from "#domain/Text";
import type { Account, Panel, Server } from "#server/modules/Panel";

import type { PanelKind } from "./Kinds.ts";
import { type Received, type Reply, services, simulate } from "./Systems.ts";

/**
 * A server with a valid certificate, which lets wsctl in with a token.
 *
 * @since 0.1.0
 */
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

/**
 * The account of a shop, whose owner has confirmed their address.
 *
 * @since 0.1.0
 */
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
  sshKey: null,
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

/**
 * What a panel answers to each command, which is the last part of the address,
 * or how the answer depends on the request. It knows no others.
 *
 * @since 0.1.0
 */
export type Answers = Readonly<Record<string, Reply | ((request: Received) => Reply)>>;

/**
 * A driver whose panel answers with `answers`, the requests that it was sent
 * so far, and the same as commands with their parameters.
 *
 * @since 0.1.0
 */
export const play = Effect.fnUntraced(function* (kind: PanelKind, answers: Answers | ((request: Received) => Reply)) {
  const { http, received } = yield* simulate((request) => {
    if (Predicate.isFunction(answers)) return answers(request);
    const answer = answers[commandOf(request.url)] ?? { status: 404, body: "" };
    return Predicate.isFunction(answer) ? answer(request) : answer;
  });
  return {
    driver: yield* Effect.provide(kind.driver, yield* Layer.build(services(http))),
    received,
    calls: Effect.map(
      received,
      Array.map((request) => [commandOf(request.url), parametersOf(request)] as const),
    ),
  };
});

/**
 * Someone who has signed up with an address that may be somebody else's.
 *
 * @since 0.1.0
 */
export const unproven = (one: Account, others: Account["others"] = []): Account => ({
  ...one,
  owner: { ...one.owner, isProven: false },
  others,
});

/**
 * Why nothing is made for them where somebody has the address already, as
 * `Panel.personFor` says it.
 *
 * @since 0.1.0
 */
export const addressTaken = {
  reason: "Unreachable",
  detail:
    "Somebody has the address of the customer at the panel, and the customer has not confirmed that it is theirs.",
} as const;

/**
 * Gives an account the password that it carries, at a panel that takes one.
 *
 * @since 0.1.0
 */
export const givePassword = (panel: Panel, given: Account) =>
  Effect.flatMap(Effect.orDie(Effect.fromNullishOr(panel.setPassword)), (give) => give(given));
