/** The plugins of an installation, as staff see them. */
import { Schema } from "effect";

import { ModuleKind, ModuleName, Words } from "./Modules.ts";

/** Where a plugin comes from: with wsctl, from npm, or from a directory of the machine. */
export const PluginSource = Schema.Literals(["bundled", "npm", "directory"]);
export type PluginSource = typeof PluginSource.Type;

/**
 * A plugin that is named in the configuration, whether or not it was loaded.
 * One that was not has the problems that kept it out, and nothing else.
 */
export const PluginView = Schema.Struct({
  /** Its name, or for one that was not loaded what named it. */
  name: Schema.String,
  source: PluginSource,
  /** Its package, or its directory. */
  origin: Schema.String,
  version: Schema.String,
  about: Schema.NullOr(Words),
  modules: Schema.Array(
    Schema.Struct({
      name: ModuleName,
      kind: ModuleKind,
      label: Words,
      /** When a call of it failed last, which the log of calls tells about. */
      failedAt: Schema.NullOr(Schema.DateTimeUtc),
    }),
  ),
  /** Why it was not loaded. */
  problems: Schema.Array(Schema.String),
  /** Whether it is asked for anything. One that is off keeps its settings and records. */
  enabled: Schema.Boolean,
});
export type PluginView = typeof PluginView.Type;

/** What a plugin that is no longer installed left: its settings and records, or the settings of one of its modules. */
export const Remains = Schema.Struct({
  kind: Schema.Literals(["plugin", "gateway", "authority"]),
  name: ModuleName,
});
export type Remains = typeof Remains.Type;

/** The plugins, and what those left that are gone. */
export const PluginsView = Schema.Struct({ plugins: Schema.Array(PluginView), remains: Schema.Array(Remains) });
export type PluginsView = typeof PluginsView.Type;
