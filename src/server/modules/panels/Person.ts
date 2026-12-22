/** Whose a new account is at a panel that knows people by their address. */
import { Effect, Option, Result } from "effect";

import { isRefusal, type ModuleError, unreachable } from "../ModuleError.ts";
import type { Account } from "../Panel.ts";

type Finding<A> = Effect.Effect<Option.Option<A>, ModuleError>;

/** How a panel finds people. */
interface People<A> {
  /** Who has the address of the customer. */
  readonly named: Finding<A>;
  /** Who has an account of the customer already, by what was kept of that. They may be gone. */
  readonly known: (data: Account["data"]) => Finding<A>;
  /** Makes somebody new with the address. */
  readonly add: Effect.Effect<A, ModuleError>;
}

/** It may change: another service of the same order is made right now, or the customer confirms the address. */
export const notTheirs = unreachable(
  "Somebody has the address of the customer at the panel, and the customer has not confirmed that it is theirs.",
);

/**
 * Finds whoever gets an account, or makes them. All that a panel lets them do
 * with their other accounts, the customer can do with this one here, such as
 * choose a new password. So whoever has the address there is taken only if it
 * is known to be the customer's.
 */
export const personFor = Effect.fnUntraced(function* <A>({ others, owner }: Account, { add, known, named }: People<A>) {
  const found = yield* named;
  if (owner.isProven && Option.isSome(found)) return found.value;
  const before = yield* Effect.findFirstFilter(others, (data) =>
    Effect.map(
      known(data),
      Result.fromOption(() => data),
    ),
  );
  if (Option.isSome(before)) return before.value;
  if (Option.isSome(found)) return yield* notTheirs;
  return yield* add.pipe(
    // Another service of the same order may have come first.
    Effect.catchIf(isRefusal, (refusal) =>
      Effect.flatMap(
        named,
        Option.match({
          onNone: () => Effect.fail(refusal),
          onSome: (one) => (owner.isProven ? Effect.succeed(one) : notTheirs),
        }),
      ),
    ),
  );
});
