/**
 * Tax authorities, which say whether a VAT number is valid. An authority is
 * made with `make`: the prefixes of the numbers that it knows, its settings,
 * and how it is opened with them.
 *
 * @since 0.1.0
 */
import type { Effect } from "effect";

import type { Authority } from "#server/modules/Authority";
import type { ModuleError } from "#server/modules/ModuleError";

import { type AuthorityKind, opening, type Services, type Settings } from "./Kinds.ts";

export { memberStates } from "#domain/EuropeanUnion";
export type { VatNumber } from "#domain/TaxId";
export { type Authority, type Finding, notFound } from "#server/modules/Authority";

/**
 * Makes a tax authority.
 *
 * @since 0.1.0
 */
export const make = <S extends Settings>({
  open,
  settings,
  ...nature
}: {
  readonly settings: S;
  /** The prefixes of the numbers that it knows, such as `GB`. */
  readonly prefixes: ReadonlyArray<string>;
  readonly open: (settings: S["Type"]) => Effect.Effect<Authority, ModuleError, Services>;
}): AuthorityKind<S> => ({ ...nature, settings, open: opening(settings, open) });
