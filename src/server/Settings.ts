/** The rules of the operator, which are read as a whole and saved in parts. */
import { eq } from "drizzle-orm";
import { Array, Effect, Equal, Schema, Struct } from "effect";

import { type Settings, type SettingsChange, SettingsForm, warnsFirst } from "#domain/Settings";

import { Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { audit, decodeSettings, KeptSettings, Office, officeWording, settingsKey } from "./Operation.ts";
import * as PanelLinks from "./PanelLinks.ts";
import { verifyArea } from "./Places.ts";

const encode = Schema.encodeEffect(KeptSettings);

/** The rules as they are now. */
export const view = Effect.map(Office, ({ settings }) => settings);

/**
 * The rules as they are at this moment, which the operation may have begun before. Nobody else changes them meanwhile.
 */
const locked = Effect.gen(function* () {
  const writer = yield* Writer;
  const { settings } = tables;
  const stored = yield* writer
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, settingsKey))
    .for("update");
  return yield* decodeSettings(stored);
});

/** Keeps the rules as a whole, with the areas of their addresses known, so that a change of the country is seen too. */
const store = Effect.fnUntraced(function* (rules: Settings) {
  const writer = yield* Writer;
  const { settings } = tables;
  const { companyAddress, companyCountry, domainContact } = rules;
  const company = yield* verifyArea(companyAddress === null ? null : { ...companyAddress, country: companyCountry });
  const contact =
    domainContact === null ? null : { ...domainContact, address: yield* verifyArea(domainContact.address) };
  const value = yield* Effect.orDie(
    encode({
      ...rules,
      companyAddress: company === null ? null : Struct.omit(company, ["country"]),
      domainContact: contact,
    }),
  );
  yield* writer
    .insert(settings)
    .values({ key: settingsKey, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } });
  return value;
});

/** Changes the rules as they are at this moment, and answers how they were. */
export const change = Effect.fn("Settings.change")(function* (modify: (settings: Settings) => Settings) {
  const before = yield* locked;
  yield* store(modify(before));
  return before;
});

/** Saves some of the rules, or all. The log names those that are others than before. */
export const save = Effect.fn("Settings.save")(function* (given: SettingsChange) {
  const { format, messages } = yield* officeWording;
  const now = yield* locked;
  const before = yield* Effect.orDie(encode(now));
  const next = { ...now, ...given };
  if (!warnsFirst(next)) return yield* refuse("termination_before_suspension");
  const after = yield* store(next);
  const changed = Array.filter(Struct.keys(SettingsForm.fields), (key) => !Equal.equals(before[key], after[key]));
  if (changed.length === 0) return undefined;
  const names = Array.map(changed, (key) => messages.settings.setting[key].label);
  if (Array.contains(changed, "panelLinks")) yield* PanelLinks.renewAll;
  return yield* audit({ _tag: "RecordSaved", record: "settings", name: format.list(names) });
});
