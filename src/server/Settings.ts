/** The rules of the operator, which are read and saved as a whole. */
import { eq } from "drizzle-orm";
import { Array, Effect, Equal, Schema, Struct } from "effect";

import { Settings } from "#domain/Settings";

import { Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { audit, decodeSettings, Office, officeWording, settingsKey } from "./Operation.ts";
import * as PanelLinks from "./PanelLinks.ts";

const encode = Schema.encodeEffect(Settings);

/** The rules as they are now. */
export const view = Effect.map(Office, ({ settings }) => settings);

/** Changes the rules as they are at this moment, which the operation may have begun before. */
export const change = Effect.fn("Settings.change")(function* (modify: (settings: Settings) => Settings) {
  const writer = yield* Writer;
  const { settings } = tables;
  const stored = yield* writer
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, settingsKey))
    .for("update");
  const before = yield* decodeSettings(stored);
  const value = yield* Effect.orDie(encode(modify(before)));
  yield* writer
    .insert(settings)
    .values({ key: settingsKey, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } });
  return { before: yield* Effect.orDie(encode(before)), after: value };
});

/** Saves the rules. The log names those that are others than before. */
export const save = Effect.fn("Settings.save")(function* (settings: Settings) {
  const { format, messages } = yield* officeWording;
  const { after, before } = yield* change(() => settings);
  const changed = Array.filter(Struct.keys(Settings.fields), (key) => !Equal.equals(before[key], after[key]));
  if (changed.length === 0) return;
  const names = Array.map(changed, (key) => messages.settings.setting[key].label);
  yield* audit({ _tag: "RecordSaved", record: "settings", name: format.list(names) });
  if (Array.contains(changed, "panelLinks")) yield* PanelLinks.renewAll;
});
