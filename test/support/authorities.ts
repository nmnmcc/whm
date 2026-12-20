/** Tax authorities, played by what they answer. */
import { Array, Effect, Layer, Option, Result, Schema } from "effect";

import { read, type VatNumber } from "#domain/TaxId";
import type { AuthorityDriver } from "#server/modules/Authority";
import type { Http } from "#server/modules/Http";

import { type Received, type Reply, simulate } from "./http.ts";

export const number = (text: string): VatNumber => Option.getOrThrow(read(text));

const Body = Schema.fromJsonString(Schema.Json);

export const reply = (status: number, body: Schema.Json): Reply => ({
  status,
  body: Result.getOrThrow(Schema.encodeResult(Body)(body)),
});

export const ok = (body: Schema.Json): Reply => reply(200, body);

/** What requests have said. */
export const bodiesOf = (received: ReadonlyArray<Received>) =>
  Effect.orDie(Effect.forEach(received, ({ body }) => Schema.decodeEffect(Body)(body)));

/** An authority that is opened with `settings` and answers with `answer`. */
export const play = Effect.fnUntraced(function* (
  driver: Effect.Effect<AuthorityDriver, never, Http>,
  settings: Schema.Json,
  answer: (received: Received) => Reply,
) {
  const { http, received } = yield* simulate(answer);
  const { open } = yield* Effect.provide(driver, yield* Layer.build(http));
  const authority = yield* open(settings);
  return {
    authority,
    received,
    calls: Effect.map(
      received,
      Array.map(({ method, url }) => `${method} ${url.pathname}`),
    ),
  };
});
