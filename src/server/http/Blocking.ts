/** Answers nothing to visitors who are kept out, not even what is kept for others. */
import { Effect, Option, String } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import { Refused } from "#domain/Errors";

import * as Blocks from "../Blocks.ts";
import { Changes } from "../database/Changes.ts";
import type { Database } from "../database/Database.ts";
import { office } from "../Operation.ts";
import { wordingFor } from "../Wording.ts";
import { readingOf } from "./Reader.ts";

const rule = "network_blocked";

const forPrograms = HttpServerResponse.schemaJson(Refused);

/** A page in plain text, as everything else that a page needs is kept from them as well. */
const forPeople = (request: HttpServerRequest.HttpServerRequest) =>
  Effect.map(office, ({ settings }) => {
    const reading = readingOf(request, settings, null);
    return HttpServerResponse.text(wordingFor(reading, settings).messages.rule[rule], {
      status: 403,
      headers: { "content-language": reading.language, "cache-control": "no-store" },
    });
  });

export const layer = HttpRouter.middleware(
  Effect.gen(function* () {
    const changes = yield* Changes;
    const services = yield* Effect.context<Database>();
    return (httpEffect) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const ip = Option.getOrElse(request.remoteAddress, () => "");
        // Seen as part of an answer, the list is read only after it has changed.
        const [isKeptOut] = yield* changes.witnessed(
          yield* changes.now,
          Effect.provideContext(Blocks.isKeptOut(ip, "everything"), services),
        );
        if (!isKeptOut) return yield* httpEffect;
        return yield* String.startsWith("/api/")(request.url)
          ? Effect.orDie(forPrograms(new Refused({ rule }), { status: 409 }))
          : Effect.provideContext(forPeople(request), services);
      });
  }),
).layer;
