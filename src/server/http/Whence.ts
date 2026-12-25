/** From where a request comes. */
import { Effect, Option } from "effect";
import { HttpServerRequest } from "effect/http";

import { visitorAt } from "#domain/Network";

/** The address of whoever sent it. Not everything that asks has one. */
export const address = Effect.map(HttpServerRequest.HttpServerRequest, ({ remoteAddress }) =>
  Option.getOrElse(Option.flatMap(remoteAddress, visitorAt), () => ""),
);
