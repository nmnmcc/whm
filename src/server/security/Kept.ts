/** Secrets of the operator that a form may leave out. */
import { Effect, type Redacted } from "effect";

import { refuse } from "../Ledger.ts";
import { type Purpose, Vault } from "./Vault.ts";

/**
 * The secret to store after a change, or nothing if the one that is there stays. It stays only as long as it goes to
 * the place that it was given for: whoever leads wsctl elsewhere would get to see it there otherwise.
 */
export const changedSecret = Effect.fnUntraced(function* (
  purpose: Purpose,
  secret: Redacted.Redacted | undefined,
  isSamePlace: boolean,
) {
  if (secret === undefined) return isSamePlace ? {} : yield* refuse("module_settings_incomplete");
  return { secret: yield* Vault.use((vault) => vault.seal(purpose, secret)) };
});
