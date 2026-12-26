/** Has rules of the operator hold from now on, out of the draft or out of an older version, which makes a new one. */
import { Array, Option, Schema, Struct } from "effect";
import { Command } from "effect/ui";

import * as Action from "#components/Action";
import type { Failure } from "#components/Failure";
import type { Need } from "#domain/Permission";
import { isGuarded, sectionOf } from "#domain/Settings";
import { type RuleName, RulesChange } from "#domain/SettingsVersions";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import * as Navigation from "../../Navigation.ts";
import { SaveSafeguards, SaveSettings } from "./SectionForm.ts";

const Saying = Schema.Struct({ rules: RulesChange, note: Schema.String });
type Saying = typeof Saying.Type;
const said = ({ note, rules }: Saying) => ({ payload: { ...rules, note } });

const Usual = Action.make("Publish", Saying, { command: SaveSettings, args: said, needs: "settings.change" });
/** Whoever publishes these is asked again who they are. */
const Guarded = Action.make("PublishSafeguards", Saying, { command: SaveSafeguards, args: said, needs: "all" });

export const isGuardedRule = (rule: RuleName): boolean => isGuarded(sectionOf[rule]);
/** Whether the style sheet that the page is drawn with is another after that. */
export const isLook = (rule: RuleName): boolean => sectionOf[rule] === "look";

const needsAll = (rules: RulesChange) => Array.some(Struct.keys(rules), isGuardedRule);

/** The button for some rules, whoever may press it. */
export const publishButton = (rules: RulesChange) => (needsAll(rules) ? Guarded : Usual);
/** The same without a button. */
export const publish = <M>(
  saying: Saying,
  then: { readonly onSuccess: (version: number) => M; readonly onFailure: (failure: Failure) => M },
) =>
  needsAll(saying.rules)
    ? SaveSafeguards.make(said(saying)).pipe(Command.match(then))
    : SaveSettings.make(said(saying)).pipe(Command.match(then));

/** What is told about a new version is taken back by a button in it. The button is about this version and no later one. */
export const publishedAs = (version: number): string => `published ${version}`;

export const needOf = (rule: RuleName): Need => (isGuardedRule(rule) ? "all" : "settings.change");

/** The page on which a rule is set, with the group that it is in. */
export const placeOf = (texts: StaffTexts, rule: RuleName): string =>
  Option.match(Navigation.placeOfRules(sectionOf[rule]), {
    onNone: () => texts.settings.section[sectionOf[rule]],
    onSome: ({ group, place }) => `${texts.setup.hub.groups[group]} / ${Navigation.placeName(texts, place)}`,
  });
