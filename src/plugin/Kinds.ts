/**
 * What a plugin can bring, each kind with what wsctl knows of it before it is
 * set up, and how it is opened with the settings of the operator.
 *
 * @since 0.1.0
 */
import { Effect, Schema } from "effect";
import type { Aead, Digest, Mac, SecureRandom, Signature } from "effect/crypto";
import type { KeyValueStore } from "effect/persistence";

import type { SettingsSchema } from "#domain/Modules";
import type { Authority, Nature as AuthorityNature } from "#server/modules/Authority";
import type { Gateway, Nature as GatewayNature } from "#server/modules/Gateway";
import type { Http } from "#server/modules/Http";
import { type ModuleError, refused } from "#server/modules/ModuleError";

/**
 * What a module may use when it is opened: the clients of HTTP, the records of
 * its plugin, and cryptography. Anything else it brings itself.
 *
 * @since 0.1.0
 */
export type Services =
  | Http
  | KeyValueStore.KeyValueStore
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
 * A module of any kind. `open` takes the settings as they are stored, which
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
 * Everything that a plugin brings, by kind and by the names of its modules.
 *
 * @since 0.1.0
 */
export interface Provides {
  readonly gateways?: Readonly<Record<string, GatewayKind>>;
  readonly authorities?: Readonly<Record<string, AuthorityKind>>;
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
    Schema.decodeEffect(Schema.toCodecJson(settings))(stored).pipe(
      Effect.catchTag("SchemaError", (error) => refused(`The settings are incomplete: ${error.message}`)),
      Effect.flatMap(open),
    );
