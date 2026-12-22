/** What wsctl asks of a tax authority, which a plugin brings. */
import { Context, type Effect } from "effect";

import type { ModuleName } from "#domain/Modules";
import type { TaxIdCheck, VatNumber } from "#domain/TaxId";

import type { Module } from "../plugins/Module.ts";
import type { ModuleError } from "./ModuleError.ts";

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

/** What an authority is, apart from its account. */
export interface Nature {
  /** The prefixes of the numbers that it knows, such as `GB`. */
  readonly prefixes: ReadonlyArray<string>;
}

/** A tax authority of a plugin. */
export type AuthorityModule = Module<Nature, Authority>;

/** The tax authorities of the plugins that are loaded, by their names. */
export class Authorities extends Context.Service<Authorities, ReadonlyMap<ModuleName, AuthorityModule>>()(
  "wsctl/server/modules/Authorities",
) {}
