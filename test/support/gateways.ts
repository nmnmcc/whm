/** Payment processors, played by what they answer, and an invoice to be paid. */
import { NodeCrypto } from "@effect/platform-node";
import { Array, Effect, Layer, MutableHashMap, Option, pipe, Record, Schema, String, Struct } from "effect";

import { Amount } from "#domain/Amount";
import { CustomerId, InvoiceId } from "#domain/Ids";
import type { Money } from "#domain/Money";
import { CurrencyCode, Email } from "#domain/Text";
import type { Gateway, GatewayDriver, Payable } from "#server/modules/Gateway";
import type { ModuleError } from "#server/modules/ModuleError";

import { type Received, type Reply, simulate } from "./http.ts";

export const money = (amount: number, code: string, decimals: number): Money => ({
  amount: Amount.make(amount),
  currency: { code: CurrencyCode.make(code), decimals },
});

export const invoiceId = InvoiceId.make("019b3a5e-0000-7000-8000-00000000002a");
export const otherInvoiceId = InvoiceId.make("019b3a5e-0000-7000-8000-00000000002b");

export const payable: Payable = {
  payableId: invoiceId,
  number: "2026-0042",
  amount: money(123_45, "USD", 2),
  description: "Invoice 2026-0042",
  customer: {
    id: CustomerId.make("019b3a5e-0000-7000-8000-000000000007"),
    name: "Ada",
    email: Email.make("ada@example.com"),
    language: "en",
    country: null,
  },
  returnUrl: new URL("https://my.example.com/invoices/42/return"),
  cancelUrl: new URL("https://my.example.com/invoices/42"),
  notifyUrl: new URL("https://my.example.com/api/gateways/any/notifications"),
};

export const ok = (body: string): Reply => ({ body });

/**
 * Answers by method and path, and by the name of the request for an API that
 * has one address and names what it is asked in the body, as `{"…Request": …}`.
 * Of several for the same request each is given once, and the last one from then on.
 */
type Answers = Readonly<Record<string, Array.NonEmptyReadonlyArray<Reply> | Reply>>;

const commandOf = ({ body, method, url }: Pick<Received, "body" | "method" | "url">): string =>
  Option.match(String.match(/^\{"(\w+Request)":/)(body), {
    onNone: () => `${method} ${url.pathname}`,
    onSome: ([, name]) => `${method} ${url.pathname} ${name}`,
  });

/** What a request said, apart from its path: in the address, in a form or in JSON. */
const parametersOf = ({ body, headers, url }: Received): Effect.Effect<Readonly<Record<string, Schema.Json>>> =>
  headers["content-type"] === "application/json"
    ? Effect.orDie(Schema.decodeEffect(Schema.fromJsonString(Schema.Record(Schema.String, Schema.Json)))(body))
    : Effect.succeed(Record.fromEntries([...url.searchParams, ...new URLSearchParams(body)]));

const missing = () => Effect.die("The gateway has no such function.");

/** A gateway with every function. A test that calls one that the gateway lacks is wrong. */
const complete = (gateway: Gateway): Required<Gateway> => ({
  hosts: [],
  keepsFromHolder: false,
  chargesAbsentOnly: false,
  trial: missing(),
  notified: missing,
  returned: missing,
  charge: missing,
  refund: missing,
  forget: missing,
  keep: missing,
  kept: missing,
  change: missing,
  answer: missing,
  accept: missing,
  disputesPage: new URL("https://pay.example/disputes"),
  balance: missing(),
  ...gateway,
});

/** A driver whose processor has an answer for each request, and the requests that it was sent so far. */
export const play = Effect.fnUntraced(function* <R>(
  driver: Effect.Effect<GatewayDriver, never, R>,
  settings: Schema.Json,
  answers: Answers,
) {
  const given = MutableHashMap.empty<string, number>();
  const { http, received } = yield* simulate((request) => {
    const command = commandOf(request);
    const count = Option.getOrElse(MutableHashMap.get(given, command), () => 0);
    MutableHashMap.set(given, command, count + 1);
    const known = pipe(
      Record.get(answers, command),
      Option.map(Array.ensure),
      Option.flatMap((replies) => Array.get(replies, Math.min(count, replies.length - 1))),
    );
    return Option.getOrElse(known, () => ({ status: 404, body: `{"error":{"type":"nobody expected ${command}"}}` }));
  });
  const context = yield* Layer.build(Layer.merge(http, NodeCrypto.layer));
  const { open } = yield* Effect.provide(driver, context);
  const opened = yield* open(settings);
  return {
    gateway: complete(opened),
    /** What the gateway offers, which may be less than every function. */
    offered: opened,
    /** Opens the same driver once more, as wsctl does each time that it needs it. */
    open: (others: Schema.Json) => Effect.map(open(others), complete),
    received,
    calls: Effect.flatMap(
      received,
      Effect.forEach((request) =>
        Effect.map(parametersOf(request), (parameters) => [commandOf(request), parameters] as const),
      ),
    ),
  };
});

/** Why something was not done. */
export const failureOf = <A, R>(attempt: Effect.Effect<A, ModuleError, R>) =>
  Effect.map(Effect.flip(attempt), Struct.pick(["reason", "detail"]));
