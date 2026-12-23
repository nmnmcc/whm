/** The versions of the rules of the operator, and what waits to be in the next one. */
import { Schema, Struct } from "effect";

import { SafeguardsChange, sectionOf, SettingsChange, SettingsForm } from "./Settings.ts";
import { OptionalLine } from "./Text.ts";

/** What a rule is called in the API. */
export const RuleName = Schema.Literals(Struct.keys(sectionOf));
export type RuleName = typeof RuleName.Type;

/** Some of all rules, those on which it depends who gets in among them. */
export const RulesChange = SettingsChange.mapFields(Struct.assign(SafeguardsChange.fields));
export type RulesChange = typeof RulesChange.Type;

const saying = {
  /** What the version is about, for whoever looks for it later. */
  note: Schema.optionalKey(OptionalLine),
};

/** Some of the rules as they are to be from now on. */
export const Publication = SettingsChange.mapFields(Struct.assign(saying));
/** The same for all rules. */
export const GuardedPublication = RulesChange.mapFields(Struct.assign(saying));
export type GuardedPublication = typeof GuardedPublication.Type;

/** What the administrators want to change and have not published. All of them share it. */
export const SettingsDraft = Schema.Struct({
  /** The rules that would change, as they would be. */
  rules: RulesChange,
  /** Who wanted each of them so, the latest first. */
  changes: Schema.Array(
    Schema.Struct({
      rule: RuleName,
      /** Without a name it was somebody who is no administrator any more. */
      admin: Schema.NullOr(Schema.String),
      changedAt: Schema.DateTimeUtc,
    }),
  ),
});
export type SettingsDraft = typeof SettingsDraft.Type;

export const VersionNumber = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 2_147_483_647 }));
/** The same in an address. */
export const VersionInAddress = Schema.FiniteFromString.pipe(Schema.decodeTo(VersionNumber));

export const SettingsVersion = Schema.Struct({
  number: VersionNumber,
  note: Schema.String,
  /** What is different from the version before. */
  rules: Schema.Array(RuleName),
  /** Who published it, unless that is no administrator any more or wsctl itself did. */
  admin: Schema.NullOr(Schema.String),
  publishedAt: Schema.DateTimeUtc,
});
export type SettingsVersion = typeof SettingsVersion.Type;

export const SettingsVersionFilter = Schema.Struct({
  /** Begins after this version, of which the list goes back to the first. */
  before: Schema.optionalKey(VersionInAddress),
});

export const SettingsVersionView = Schema.Struct({
  ...SettingsVersion.fields,
  /** When the next one took its place, or `null` if it holds now. */
  until: Schema.NullOr(Schema.DateTimeUtc),
  /** All rules as they were in it. */
  values: SettingsForm,
  /** What it changed, as it was before that. */
  before: RulesChange,
});
export type SettingsVersionView = typeof SettingsVersionView.Type;
