/** What wsctl asks of a tax authority. */
import { Context, Effect, Schema } from "effect";

import { authorities, type AuthorityName, type AuthoritySettings } from "#domain/Modules";
import type { TaxIdCheck, VatNumber } from "#domain/TaxId";

import { type ModuleError, refused } from "./ModuleError.ts";

export type Finding = Pick<TaxIdCheck, "address" | "isValid" | "name" | "reference">;

/** What is known of a number that the authority does not have. */
export const notFound: Finding = { isValid: false, name: "", address: "", reference: "" };

/** An authority, opened with the account of the operator. */
export interface Authority {
  /** Finds out whether the account works. Whoever answers everybody has nothing to try. */
  readonly trial?: Effect.Effect<void, ModuleError>;
  /**
   * Looks a number up. The operator's own number, if the authority knows it,
   * proves the question. An authority that cannot tell at the moment fails,
   * and never says that the number is not valid.
   */
  readonly check: (number: VatNumber, asker: VatNumber | null) => Effect.Effect<Finding, ModuleError>;
}

/** How the core reaches an authority of any kind. */
export interface AuthorityDriver {
  readonly open: (settings: Schema.Json) => Effect.Effect<Authority, ModuleError>;
}

/** Makes a driver whose settings are checked before it sees them. */
export const define = <Name extends AuthorityName>(
  name: Name,
  open: (settings: AuthoritySettings<Name>) => Authority,
): AuthorityDriver => ({
  open: (settings) =>
    Schema.decodeEffect(Schema.toCodecJson(authorities[name].settings))(settings).pipe(
      Effect.catchTag("SchemaError", (error) => refused(`The settings are incomplete: ${error.message}`)),
      Effect.map(open),
    ),
});

export class Authorities extends Context.Service<Authorities, Readonly<Record<AuthorityName, AuthorityDriver>>>()(
  "wsctl/server/modules/Authorities",
) {}
