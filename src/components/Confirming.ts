/**
 * Has whoever is signed in show again that it is them, where the server wants
 * to know. It answers with status 403 and `Unconfirmed` then, and no page has
 * to know which calls that are.
 */
import { Context, Deferred, Effect, Layer, Option, Stream, SubscriptionRef } from "effect";

import { Unconfirmed } from "#domain/Errors";

import { retrying } from "./Retrying.ts";

/** Between what waits for the answer and the dialog that gets it. */
export class Confirmer extends Context.Service<
  Confirmer,
  {
    /** Has it asked, and answers whether they have shown it. Whoever asks meanwhile waits for the same answer. */
    readonly ask: Effect.Effect<boolean>;
    readonly isAsked: Stream.Stream<boolean>;
    readonly settle: (isConfirmed: boolean) => Effect.Effect<void>;
  }
>()("wsctl/components/Confirmer") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const question = yield* SubscriptionRef.make(Option.none<Deferred.Deferred<boolean>>());
      return {
        ask: Effect.gen(function* () {
          const own = yield* Deferred.make<boolean>();
          const asked = yield* SubscriptionRef.modify(question, (current) => {
            const one = Option.getOrElse(current, () => own);
            return [one, Option.some(one)];
          });
          return yield* Deferred.await(asked);
        }),
        isAsked: Stream.changes(Stream.map(SubscriptionRef.changes(question), Option.isSome)),
        settle: (isConfirmed) =>
          Effect.flatMap(
            SubscriptionRef.getAndSet(question, Option.none()),
            Option.match({
              onNone: () => Effect.void,
              onSome: (asked) => Effect.asVoid(Deferred.succeed(asked, isConfirmed)),
            }),
          ),
      };
    }),
  );
}

/** Has a client ask, and send the same request again. */
export const confirming = (ask: Effect.Effect<boolean>) =>
  retrying(403, Unconfirmed, (_, request) =>
    Effect.map(ask, (isConfirmed) => (isConfirmed ? Option.some(request) : Option.none())),
  );
