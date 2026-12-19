/** Requests that may come twice, because the answer to the first one got lost. */
import { Effect } from "effect";

import type { ModuleError } from "../ModuleError.ts";

const isRefusal = ({ reason }: ModuleError): boolean => reason === "Refused";

/**
 * Asks a panel for something that it does only once. If the panel refuses, it
 * may have done it already, so `isDone` looks. If that is not so, or the panel
 * does not let us look, the refusal stands.
 */
export const once = (
  request: Effect.Effect<unknown, ModuleError>,
  isDone: Effect.Effect<boolean, ModuleError>,
): Effect.Effect<void, ModuleError> =>
  request.pipe(
    Effect.asVoid,
    Effect.catchIf(isRefusal, (refusal) =>
      isDone.pipe(
        Effect.catchIf(isRefusal, () => Effect.succeed(false)),
        Effect.flatMap((done) => (done ? Effect.void : Effect.fail(refusal))),
      ),
    ),
  );
