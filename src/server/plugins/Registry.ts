/**
 * Every driver of every kind, by the names that their plugins give them. Those
 * that come with wsctl are here as all others are, so whoever needs a panel, a
 * registrar or a payment provider asks here and nowhere else.
 *
 * The database holds the names of drivers too. `Enrolment.ts` sees to it that
 * it holds none that is not here, so a name from there always leads to one.
 */
import { Context, Effect } from "effect";

import type { ModuleKind, ModuleName } from "#domain/Modules";

import type { AccessPointModule } from "../modules/AccessPoint.ts";
import type { AuthorityModule } from "../modules/Authority.ts";
import type { GatewayModule } from "../modules/Gateway.ts";
import type { PanelModule } from "../modules/Panel.ts";
import type { RegistrarModule } from "../modules/Registrar.ts";

/** What a module of each kind is. */
export interface ModuleOf {
  readonly gateway: GatewayModule;
  readonly authority: AuthorityModule;
  readonly panel: PanelModule;
  readonly registrar: RegistrarModule;
  readonly accessPoint: AccessPointModule;
}

export type Modules = { readonly [Kind in ModuleKind]: ReadonlyMap<ModuleName, ModuleOf[Kind]> };

export class Registry extends Context.Service<Registry, Modules>()("wsctl/server/plugins/Registry") {}

/** The panel that a record of the database names. */
export const panelOf = (name: ModuleName) =>
  Registry.use(({ panel }) => Effect.orDie(Effect.fromNullishOr(panel.get(name))));

/** The registrar that a record of the database names. */
export const registrarOf = (name: ModuleName) =>
  Registry.use(({ registrar }) => Effect.orDie(Effect.fromNullishOr(registrar.get(name))));

/** What the registrar of a domain or an extension can do. Without one, nothing. */
export const abilitiesOf = (name: ModuleName | null) =>
  name === null ? Effect.succeed(null) : Effect.map(registrarOf(name), ({ nature }) => nature.abilities);
