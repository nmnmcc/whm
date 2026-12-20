/** Asks servers on the network how they are. */
import { NodeSocket } from "@effect/platform-node";
import { DateTime, Effect, Schedule, Schema } from "effect";
import { HttpClientRequest } from "effect/http";

import { exchange, Http, isSuccess, json } from "./Http.ts";
import { unreachable } from "./ModuleError.ts";
import { Probe } from "./Probe.ts";

/** Who is busy for a moment is not down. Only who takes no connection again and again is. */
const patience = { schedule: Schedule.spaced("3 seconds"), times: 2 };

const Told = json(
  Schema.Struct({
    load: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
    /** In seconds. */
    uptime: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
  }),
);

export const dialing = Effect.gen(function* () {
  const { trusting, verifying } = yield* Http;
  return Probe.of({
    isAnswering: (host, port) =>
      NodeSocket.makeNet({ host, port }).pipe(
        Effect.flatMap(({ reader }) => reader),
        Effect.scoped,
        Effect.timeout("5 seconds"),
        Effect.retry(patience),
        Effect.isSuccess,
      ),
    vitals: (address, { isVerified }) =>
      Effect.gen(function* () {
        const answer = yield* exchange(isVerified ? verifying : trusting, HttpClientRequest.get(address));
        if (!isSuccess(answer)) return yield* unreachable(`The server answers with status ${answer.status}.`);
        const { load, uptime } = yield* Told(answer);
        return { load, startedAt: DateTime.subtract(yield* DateTime.now, { seconds: uptime }) };
      }),
  });
});
