/** Answers nothing to visitors who are kept out, not even what is kept for others. */
import { Effect, Option, String } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import { Forbidden } from "#domain/Errors";

import * as Blocks from "../Blocks.ts";
import { Changes } from "../database/Changes.ts";
import type { Database } from "../database/Database.ts";
import { office } from "../Operation.ts";
import type { Tallies } from "../Tallies.ts";
import { wordingFor } from "../Wording.ts";
import { readingOf } from "./Reader.ts";

const forPrograms = HttpServerResponse.schemaJson(Forbidden);

/** What somebody gets who may not be here from where they are. */
export const refusal = Effect.fnUntraced(function* (request: HttpServerRequest.HttpServerRequest) {
  const { settings } = yield* office;
  const reading = readingOf(request, settings, null);
  const message = wordingFor(reading, settings).messages.denial.forbidden.blocked;
  const options = { status: 403, headers: { "content-language": reading.language, "cache-control": "no-store" } };
  // People get a page in plain text, as everything else that a page needs is kept from them as well.
  return String.startsWith("/api/")(request.url)
    ? yield* Effect.orDie(forPrograms(new Forbidden({ why: "blocked", message }), options))
    : HttpServerResponse.text(message, options);
});

export const layer = HttpRouter.middleware(
  Effect.gen(function* () {
    const changes = yield* Changes;
    const services = yield* Effect.context<Database | Tallies>();
    return (httpEffect) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const ip = Option.getOrElse(request.remoteAddress, () => "");
        // Seen as part of an answer, the list is read only after it has changed.
        const [block] = yield* changes.witnessed(
          yield* changes.now,
          Effect.provideContext(Blocks.isKeptOut(ip), services),
        );
        if (Option.isNone(block)) return yield* httpEffect;
        yield* Effect.provideContext(Blocks.turnAway(block.value), services);
        return yield* Effect.provideContext(refusal(request), services);
      });
  }),
).layer;
