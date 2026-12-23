/**
 * Access points to Peppol, through which the operator sends e-invoices. One is
 * made with `make`: its settings, and how it is opened with them.
 *
 * @since 0.1.0
 */
import type { Effect } from "effect";

import type { AccessPoint } from "#server/modules/AccessPoint";
import type { ModuleError } from "#server/modules/ModuleError";

import { type AccessPointKind, opening, type Services, type Settings } from "./Kinds.ts";

export type { Endpoint } from "#domain/Electronic";
export type { AccessPoint, Progress, Route } from "#server/modules/AccessPoint";

/**
 * Makes an access point.
 *
 * @since 0.1.0
 */
export const make = <S extends Settings>({
  open,
  settings,
}: {
  readonly settings: S;
  readonly open: (settings: S["Type"]) => Effect.Effect<AccessPoint, ModuleError, Services>;
}): AccessPointKind<S> => ({ settings, open: opening(settings, open) });
