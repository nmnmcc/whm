/** A module of a plugin as wsctl uses it, whatever its kind. */
import type { Effect, Schema } from "effect";

import type { Field, ModuleName, SettingsSchema, Words } from "#domain/Modules";

import type { ModuleError } from "../modules/ModuleError.ts";

export interface Module<Nature, Opened> {
  readonly name: ModuleName;
  /** The plugin that brings it. */
  readonly plugin: ModuleName;
  readonly label: Words;
  /** One line for whoever does not know it. */
  readonly about: Words;
  readonly fields: ReadonlyArray<Field>;
  readonly settings: SettingsSchema;
  /** The settings that are stored sealed and never shown again. */
  readonly secrets: ReadonlyArray<string>;
  /** What it is, apart from the account of the operator. */
  readonly nature: Nature;
  /** Opens it with the settings as they are stored. What fails within the plugin fails as an outage would. */
  readonly open: (stored: Schema.Json) => Effect.Effect<Opened, ModuleError>;
}
