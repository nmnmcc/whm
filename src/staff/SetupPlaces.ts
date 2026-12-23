/** The places where something is set up, as somebody looks for them: by a name, or by what is set there. */
import { Array, pipe, Struct } from "effect";

import { placesIn } from "#components/Directory";
import { sectionOf } from "#domain/Settings";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { type Place, placeName, type SetupGroup } from "./Navigation.ts";

/** What is set at a place, by its name. */
const contentsOf = ({ settings, setup }: StaffTexts, { name }: Place) => [
  // The switch for all mails is there, too, but in no form.
  ...(name === "mails" ? [setup.sending.label] : []),
  ...pipe(
    Struct.keys(sectionOf),
    Array.filter((rule) => sectionOf[rule] === name),
    Array.map((rule) => settings.setting[rule].label),
  ),
];

/** The groups with the places that have every word of a text, and what of their contents has it. */
export const placesFound = (texts: StaffTexts, groups: ReadonlyArray<SetupGroup>, text: string) =>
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
