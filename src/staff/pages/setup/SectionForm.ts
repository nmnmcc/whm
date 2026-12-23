/** The form for the rules of one section, and those of its fields that the first steps ask for as well. */
import { Array, Schema, Struct } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import { AddressFields } from "#components/Address";
import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { blankAddress } from "#components/Profile";
import type { Wording } from "#components/Words";
import { Section, sectionOf, SettingsForm } from "#domain/Settings";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";

/** Has rules wait in the draft, where they change nothing yet. */
export class DraftSettings extends UiHttpApi.CommandService<DraftSettings>()("staff/DraftSettings", {
  ...commands,
  group: "setup",
  endpoint: "draftSettings",
}) {}
export class DraftSafeguards extends UiHttpApi.CommandService<DraftSafeguards>()("staff/DraftSafeguards", {
  ...commands,
  group: "setup",
  endpoint: "draftSafeguards",
}) {}

export class SaveSettings extends UiHttpApi.CommandService<SaveSettings>()("staff/SaveSettings", {
  ...commands,
  group: "setup",
  endpoint: "saveSettings",
}) {}

export class SaveSafeguards extends UiHttpApi.CommandService<SaveSafeguards>()("staff/SaveSafeguards", {
  ...commands,
  group: "setup",
  endpoint: "saveSafeguards",
}) {}

const keysOf = (section: Section) => Array.filter(Struct.keys(sectionOf), (key) => sectionOf[key] === section);

const About = Schema.Struct({ section: Section });
const changed = (rules: SettingsForm, { section }: typeof About.Type) => ({
  payload: Struct.pick(rules, keysOf(section)),
});
export const SectionForm = Form.about("SectionForm", About, {
  input: SettingsForm,
  command: DraftSettings,
  args: changed,
});
export const SafeguardsForm = Form.about("SafeguardsForm", About, {
  input: SettingsForm,
  command: DraftSafeguards,
  args: changed,
});
/** What the first steps ask for holds at once. */
export const StepForm = Form.about("StepForm", About, { input: SettingsForm, command: SaveSettings, args: changed });
export const filled = Form.filled(SettingsForm);
export type Values = typeof SettingsForm.Encoded;

/** What a rule is called, and in what form it is told. */
export const saying =
  ({ settings }: Pick<StaffTexts, "settings">) =>
  (name: keyof Values) => ({ label: settings.setting[name].label, hint: settings.setting[name].help });

/** Whose name stands on every invoice and in every mail. */
export const identityFields = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: Pick<StaffTexts, "settings">,
  fields: Fields.Fields<M, Values>,
  /** Where most of those who read the pages are. */
  region: Parameters<typeof blankAddress>[0],
) => {
  const { cell } = fields;
  const said = saying(texts);
  return [
    fields.text(cell("companyName"), said("companyName")),
    fields.optionalText(cell("companyEmail"), { ...said("companyEmail"), type: "email" }),
    fields.switched(cell("companyAddress"), { ...said("companyAddress"), start: blankAddress(region) }, (address) =>
      AddressFields(h, words, fields, address),
    ),
    fields.text(cell("companyTaxId"), said("companyTaxId")),
  ] as const;
};
