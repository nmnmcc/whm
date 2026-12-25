/**
 * What began something: a request, or a moment at which wsctl did something by itself. Each log keeps it with what it
 * takes down, and a job that was ordered on the way has it too. So whoever reads one entry finds what led to it, and what
 * came of it hours later.
 */
import { Context, Effect } from "effect";
import { SecureRandom } from "effect/crypto";

import { OccasionId } from "#domain/Ids";

/** Nothing, for what wsctl looks at now and then without doing anything. */
export const Occasion = Context.Reference<OccasionId | null>("wsctl/server/Occasion", { defaultValue: () => null });

/** It is no secret, and no test asks which one it is. */
const fresh = Effect.sync(() => OccasionId.make(SecureRandom.uuidV7Unsafe()));

/** Does something that nothing before it has led to. */
export const begun: <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R> = Effect.provideServiceEffect(
  Occasion,
  fresh,
);

/** Goes on with what an occasion has begun, or begins if there is none. */
export const following =
  (occasion: OccasionId | null) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    occasion === null ? begun(effect) : Effect.provideService(effect, Occasion, occasion);
