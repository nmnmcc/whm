/** The keys with which guests read their tickets, as they do not sign in. Each ticket has its own, so it can be taken back. */
import { Array, Effect, Option, Predicate, type Redacted } from "effect";

import { isSame } from "./security/Sameness.ts";
import * as Tokens from "./security/Tokens.ts";
import { Vault } from "./security/Vault.ts";

/** Makes a key for a ticket. It is kept sealed, as each mail about the ticket has it in its link. */
export const make = Effect.gen(function* () {
  const { token } = yield* Tokens.make;
  return yield* Vault.use((vault) => vault.seal("ticket", token));
});

export const open = (key: Uint8Array) => Vault.use((vault) => vault.open("ticket", key));

/** Whether what somebody shows is one of these keys. One that no key of wsctl opens any more is nobody's. */
export const isAmong = Effect.fnUntraced(function* (keys: ReadonlyArray<Uint8Array | null>, shown: Redacted.Redacted) {
  const opened = yield* Effect.forEach(Array.filter(keys, Predicate.isNotNull), (key) =>
    Vault.use((vault) => vault.tryOpen("ticket", key)),
  );
  return Array.some(
    opened,
    Option.exists((key) => isSame(key, shown)),
  );
});
