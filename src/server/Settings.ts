/** The rules of the operator, which are read as a whole and saved in parts. */
import { eq } from "drizzle-orm";
import { Array, Effect, Equal, Schema, Struct } from "effect";

import { type SafeguardsChange, type SettingsChange, SettingsForm, warnsFirst } from "#domain/Settings";

import { Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import {
  audit,
  decodeSettings,
  KeptSettings,
  Office,
  officeWording,
  settingsKey,
  storedSettings,
} from "./Operation.ts";
import * as PanelLinks from "./PanelLinks.ts";
import { verifyArea, verifyRegistrant } from "./Places.ts";

const encode = Schema.encodeEffect(KeptSettings);

/** The rules as they are now. */
export const view = Effect.map(Office, ({ settings }) => settings);

/**
 * The rules as they are at this moment, which the operation may have begun before. Nobody else changes them meanwhile.
 */
const locked = Effect.gen(function* () {
  const writer = yield* Writer;
  const { settings } = tables;
  const stored = yield* writer.select(storedSettings).from(settings).where(eq(settings.key, settingsKey)).for("update");
  return yield* decodeSettings(stored);
});

const store = Effect.fnUntraced(function* (rules: KeptSettings) {
  const writer = yield* Writer;
  const { settings } = tables;
  const value = yield* Effect.orDie(encode(rules));
  yield* writer
    .insert(settings)
    .values({ key: settingsKey, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } });
  return value;
});

/** Changes the rules as they are at this moment, and answers how they were. */
export const change = Effect.fn("Settings.change")(function* (modify: (settings: KeptSettings) => KeptSettings) {
  const before = yield* locked;
  yield* store(modify(before));
  return before;
});

type Change = SafeguardsChange & SettingsChange;

/** A change of the rules, with areas of their countries in its addresses. */
const placed = Effect.fnUntraced(function* ({ companyAddress, domainContact, ...given }: Change) {
  return {
    ...given,
    ...(companyAddress === undefined ? {} : { companyAddress: yield* verifyArea(companyAddress) }),
    ...(domainContact === undefined
      ? {}
      : { domainContact: domainContact === null ? null : yield* verifyRegistrant(domainContact) }),
  };
});

/** Saves some of the rules, or all. The log names those that are others than before. */
export const save = Effect.fn("Settings.save")(function* (given: Change) {
  const { format, messages } = yield* officeWording;
  const now = yield* locked;
  const before = yield* Effect.orDie(encode(now));
  const next = { ...now, ...(yield* placed(given)) };
  if (!warnsFirst(next)) return yield* refuse("termination_before_suspension");
  const after = yield* store(next);
  const changed = Array.filter(Struct.keys(SettingsForm.to.fields), (key) => !Equal.equals(before[key], after[key]));
  if (changed.length === 0) return undefined;
  const names = Array.map(changed, (key) => messages.settings.setting[key].label);
  if (Array.contains(changed, "panelLinks")) yield* PanelLinks.renewAll;
  return yield* audit({ _tag: "RecordSaved", record: "settings", name: format.list(names) });
});
