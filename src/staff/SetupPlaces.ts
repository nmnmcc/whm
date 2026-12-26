/** The places where something is set up, as somebody looks for them: by a name, or by what is set there. */
import { Array, pipe, Struct } from "effect";

import { finding, placesIn } from "#components/Directory";
import { sectionOf } from "#domain/Settings";
import { RuleName } from "#domain/SettingsVersions";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { type Place, placeName, type SetupGroup } from "./Navigation.ts";

type Contents = (texts: StaffTexts, place: Place) => ReadonlyArray<string>;

/** What is set at a place that is no rule. The switch for all mails is there, too, but in no form. */
const othersAt: Contents = ({ setup }, { name }) => (name === "mails" ? [setup.sending.label] : []);

const rulesAt: Contents = ({ settings }, { rules }) =>
  pipe(
    Struct.keys(sectionOf),
    Array.filter((rule) => sectionOf[rule] === rules),
    Array.map((rule) => settings.setting[rule].label),
  );

const placesWith = (contentsOf: Contents) => (texts: StaffTexts, groups: ReadonlyArray<SetupGroup>, text: string) =>
  placesIn(
    Array.map(groups, ({ group, places }) => ({
      group,
      title: texts.setup.hub.groups[group],
      places: Array.map(places, (place) => ({
        ...place,
        title: placeName(texts, place),
        contents: contentsOf(texts, place),
      })),
    })),
    text,
  );

/** The groups with the places that have every word of a text, and what of their contents has it. */
export const placesFound = placesWith((texts, place) => [...othersAt(texts, place), ...rulesAt(texts, place)]);

/** The same where the rules stand beside them by themselves. */
export const placesBesideRules = placesWith(othersAt);

/** The rules whose name has every word of a text. */
export const rulesNamed = (texts: StaffTexts, text: string): ReadonlyArray<RuleName> =>
  Array.filter(RuleName.literals, (rule) => finding(text)(texts.settings.setting[rule].label));
