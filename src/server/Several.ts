/** The same work on several records, each in a transaction of its own. */
import { Array, Effect, Schema, Struct } from "effect";

import { NotFound, Refused } from "#domain/Errors";

const isRefused = Schema.is(Refused);
const isNotFound = Schema.is(NotFound);

/** Does something to each of them and answers what was refused. What is not there any more is not missed. */
export const each = <Id, E, R>(ids: ReadonlyArray<Id>, does: (id: Id) => Effect.Effect<unknown, E, R>) =>
  Effect.map(
    Effect.forEach(
      ids,
      (id) =>
        Effect.matchEffect(does(id), {
          onSuccess: () => Effect.succeedNone,
          onFailure: (error) => {
            if (isRefused(error)) return Effect.succeedSome({ id, ...Struct.pick(error, ["detail", "rule"]) });
            return isNotFound(error) ? Effect.succeedNone : Effect.fail(error);
          },
        }),
      { concurrency: 4 },
    ),
    Array.getSomes,
  );
