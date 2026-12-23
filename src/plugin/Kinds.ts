/**
 * What a plugin can bring, each kind with what wsctl knows of it before it is
 * set up, and how it is opened with the settings of the operator.
 *
 * @since 0.1.0
 */
import { Effect, type Schema } from "effect";
import type { Aead, Digest, Mac, SecureRandom, Signature } from "effect/crypto";

import type { SettingsSchema } from "#domain/Modules";
import type { Database } from "#server/database/Database";
import type { AccessPoint } from "#server/modules/AccessPoint";
import type { Authority, Nature as AuthorityNature } from "#server/modules/Authority";
import { settingsIn } from "#server/modules/Discretion";
import type { Gateway, Nature as GatewayNature } from "#server/modules/Gateway";
import type { Http } from "#server/modules/Http";
import type { ModuleError } from "#server/modules/ModuleError";
import type { Nature as PanelNature, PanelDriver } from "#server/modules/Panel";
import type { Nature as RegistrarNature, Registrar } from "#server/modules/Registrar";

/**
 * What a module may use when it is opened: the clients of HTTP, the database
 * of wsctl with the tables of its plugin, and cryptography.
 *
 * @since 0.1.0
 */
export type Services =
  | Http
  | Database
  | Digest.Digest
  | Mac.Mac
  | Aead.Aead
  | Signature.Signature
  | SecureRandom.SecureRandom;

/**
 * The settings of a module: a struct of the shapes of `Setting`, which needs
 * no services to be read.
 *
 * @since 0.1.0
 */
export type Settings = SettingsSchema;

/**
 * A module that the operator has an account at. `open` takes the settings as they are stored, which
 * it reads with its schema.
 *
 * @since 0.1.0
 */
export interface Kind<S extends Settings, Opened> {
  readonly settings: S;
  readonly open: (settings: Schema.Json) => Effect.Effect<Opened, ModuleError, Services>;
}

/**
 * A payment provider.
 *
 * @since 0.1.0
 */
export interface GatewayKind<S extends Settings = Settings> extends Kind<S, Gateway>, Omit<GatewayNature, "pay"> {}

/**
 * A tax authority.
 *
 * @since 0.1.0
 */
export interface AuthorityKind<S extends Settings = Settings> extends Kind<S, Authority>, AuthorityNature {}

/**
 * A company that registers domains.
 *
 * @since 0.1.0
 */
export interface RegistrarKind<S extends Settings = Settings> extends Kind<S, Registrar>, RegistrarNature {}

/**
 * An access point to Peppol.
 *
 * @since 0.1.0
 */
export interface AccessPointKind<S extends Settings = Settings> extends Kind<S, AccessPoint> {}

/**
 * With what a panel lets wsctl in: the name and the secret of a user, or a key
 * that belongs to nobody.
 *
 * @since 0.1.0
 */
export type Way = "key" | "user";

/**
 * A panel or hypervisor. The operator has no account at it, but servers, and
 * its settings are what a product tells it.
 *
 * @since 0.1.0
 */
export interface PanelKind<S extends Settings = Settings, Access extends Way = Way> extends PanelNature {
  readonly settings: S;
  readonly access: ReadonlyArray<Access>;
  readonly driver: Effect.Effect<PanelDriver, never, Services>;
}

/**
 * Everything that a plugin brings, by kind and by the names of its modules.
 *
 * @since 0.1.0
 */
export interface Provides {
  readonly gateways?: Readonly<Record<string, GatewayKind>>;
  readonly authorities?: Readonly<Record<string, AuthorityKind>>;
  readonly panels?: Readonly<Record<string, PanelKind>>;
  readonly registrars?: Readonly<Record<string, RegistrarKind>>;
  readonly accessPoints?: Readonly<Record<string, AccessPointKind>>;
}

/**
 * Reads stored settings with the schema of a module before it is opened with
 * them. What does not fit is refused, as the operator has to fill it in anew.
 *
 * @since 0.1.0
 */
export const opening =
  <S extends Settings, Opened>(
    settings: S,
    open: (settings: S["Type"]) => Effect.Effect<Opened, ModuleError, Services>,
  ) =>
  (stored: Schema.Json): Effect.Effect<Opened, ModuleError, Services> =>
    Effect.flatMap(settingsIn(settings, stored), open);
