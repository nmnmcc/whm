/** Calls the API as browsers and programs do. */
import { Effect, Redacted, Schema } from "effect";
import { HttpEffect } from "effect/http";
import { TestClock } from "effect/testing";

import type { Realm } from "#domain/Access";
import { customerCookie, staffCookie } from "#domain/api/Access";
import { Backend } from "#server/http/Backend";

export const origin = "https://my.example.com";
const cookieNames = { customer: customerCookie.key, staff: staffCookie.key };
export const cookieOf = (realm: Realm, token: Redacted.Redacted) => `${cookieNames[realm]}=${Redacted.value(token)}`;

export interface Sent {
  readonly method?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: Schema.Json;
  /** Browsers say from which site a request comes, and programs do not. */
  readonly isProgram?: boolean;
  /** Ends when whoever has asked goes away. */
  readonly signal?: AbortSignal;
}

/** Sends a request, like a page of this site does unless a program is to be the sender. */
export const send = Effect.fnUntraced(function* (
  path: string,
  { body, headers = {}, isProgram = false, method = "GET", signal }: Sent = {},
) {
  const { answer } = yield* Backend;
  const handle = HttpEffect.toWebHandler(answer);
  const context = yield* Effect.context();
  const content =
    body === undefined ? {} : { body: yield* Schema.encodeEffect(Schema.fromJsonString(Schema.Json))(body) };
  return yield* Effect.promise(() =>
    handle(
      new Request(new URL(path, origin), {
        method,
        ...(signal === undefined ? {} : { signal }),
        ...content,
        headers: {
          ...(isProgram ? {} : { "sec-fetch-site": "same-origin" }),
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...headers,
        },
      }),
      context,
    ),
  );
});

export const jsonOf = (answer: Response) =>
  Effect.flatMap(
    Effect.promise(() => answer.json()),
    Schema.decodeUnknownEffect(Schema.Record(Schema.String, Schema.Unknown)),
  );

/** Has time pass for whoever waits for something that takes time in truth, such as an answer of the database. */
export const patiently = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.raceFirst(
    effect,
    Effect.forever(Effect.andThen(TestClock.withLive(Effect.sleep("5 millis")), TestClock.adjust("200 millis"))),
  );
