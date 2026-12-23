/** A module of a plugin as wsctl uses it, whatever its kind. */
import type { Effect, Schema } from "effect";

import type { Field, ModuleName, SettingsSchema, Words } from "#domain/Modules";

import type { ModuleError } from "../modules/ModuleError.ts";

export interface Module<Nature = unknown> {
  readonly name: ModuleName;
  /** The plugin that brings it. */
  readonly plugin: ModuleName;
  readonly label: Words;
  /** One line for whoever does not know it. */
  readonly about: Words;
  readonly fields: ReadonlyArray<Field>;
  readonly settings: SettingsSchema;
  /** What it is, before anyone has told it anything. */
  readonly nature: Nature;
}

/** A module that the operator has an account at. */
export interface AccountModule<Nature, Opened> extends Module<Nature> {
  /** The settings that are stored sealed and never shown again. */
  readonly secrets: ReadonlyArray<string>;
  /** Opens it with the settings as they are stored. What fails within the plugin fails as an outage would. */
  readonly open: (stored: Schema.Json) => Effect.Effect<Opened, ModuleError>;
}
