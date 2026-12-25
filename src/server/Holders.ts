/** What keeps something of customers besides wsctl, such as a plugin, and takes part when accounts are erased or joined. */
import { Context, Effect } from "effect";

import { Refused } from "#domain/Errors";
import type { CustomerId } from "#domain/Ids";

import type { Failure, Writer } from "./database/Database.ts";
import type { ModuleError } from "./modules/ModuleError.ts";

/**
 * Something besides wsctl that keeps what belongs to customers. What lies in a
 * table that refers to `customers` goes and moves by itself. A holder is for the
 * rest: what it keeps elsewhere, and what an account can have only once when two
 * become one.
 */
export interface Holder {
  /** Who it is, for staff who read what it refuses. */
  readonly name: string;
  /** Forgets what it keeps of an account, which is still all there. */
  readonly erase: (customerId: CustomerId) => Taken;
  /**
   * Makes what it keeps of one account that of another, which has taken in the first. That happens once nobody can split
   * them any more, and for that long both are there.
   */
  readonly merge: (merged: CustomerId, remaining: CustomerId) => Taken;
}

/** What a holder has done, or the words in which it refuses. */
type Taken = Effect.Effect<unknown, ModuleError | Refused | Failure, Writer>;

/** Those who take part in erasing and merging, in the same transaction. Each can refuse, which undoes all of it. */
export const Holders = Context.Reference<ReadonlyArray<Holder>>("wsctl/server/Holders", {
  defaultValue: () => [],
});

/** Has each of them take part, one after the other. */
export const together = Effect.fnUntraced(function* (part: (holder: Holder) => Taken) {
  for (const holder of yield* Holders) {
    yield* Effect.catchTag(part(holder), "ModuleError", ({ detail }) =>
      Effect.fail(new Refused({ rule: "plugin_refused", detail: `${holder.name}: ${detail}` })),
    );
  }
});
