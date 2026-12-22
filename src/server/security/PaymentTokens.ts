/** The token of a payment method: sealed for charging, and digested for finding it again. */
import { Effect, type Redacted } from "effect";

import * as Tokens from "./Tokens.ts";
import { Vault } from "./Vault.ts";

export const digestOf = Tokens.digestOf;

/** What goes into the database, and nothing that can be charged with directly. */
export const stored = (token: Redacted.Redacted) =>
  Effect.all({
    token: Vault.use((vault) => vault.seal("payment", token)),
    digest: digestOf(token),
  });

/** Opens a token only at the boundary that speaks to its processor. */
export const open = (sealed: Uint8Array) => Vault.use((vault) => vault.open("payment", sealed));
