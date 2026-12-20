/**
 * The look of the operator. All colours of the pages follow from one, so that
 * each can be read on the other, in the light and in the dark, and with more
 * contrast for whoever asks their system for that.
 */
import type { ColorScheme, Hex } from "@nmnmcc/material/Color";
import { cssVariable, ColorRole } from "@nmnmcc/material/Color";
import { ColorSource, scheme } from "@nmnmcc/material/Theme";
import { Array } from "effect";

import { type Palette, usualColor } from "#domain/Look";

type Declaration = readonly [name: string, light: string, dark: string];

export const sourceOf = (source: Hex, palette: Palette = "tonalSpot", contrast = 0) =>
  ColorSource.Dynamic({ source, variant: palette, contrast, specVersion: "2021" });

const both = (color: ColorSource): readonly [light: ColorScheme, dark: ColorScheme] => [
  scheme(color, false),
  scheme(color, true),
];

/** Material has a colour for what is wrong. These two say that something is right, or that it waits for someone. */
const moods: Readonly<Record<"good" | "warn", Hex>> = { good: "#2e7d32", warn: "#b26a00" };

const declarations = (brand: Hex, palette: Palette, contrast: number): ReadonlyArray<Declaration> => {
  const [light, dark] = both(sourceOf(brand, palette, contrast));
  const ofMood = (mood: keyof typeof moods): ReadonlyArray<Declaration> => {
    const [day, night] = both(sourceOf(moods[mood], "tonalSpot", contrast));
    return [
      [`--color-${mood}`, day.primary, night.primary],
      [`--color-on-${mood}`, day.onPrimary, night.onPrimary],
      [`--color-${mood}-container`, day.primaryContainer, night.primaryContainer],
      [`--color-on-${mood}-container`, day.onPrimaryContainer, night.onPrimaryContainer],
    ];
  };
  return [
    ...Array.map(ColorRole.literals, (role): Declaration => [cssVariable(role), light[role], dark[role]]),
    ...ofMood("good"),
    ...ofMood("warn"),
  ];
};

const rule = (brand: Hex, palette: Palette, contrast: number): string =>
  `:root{${Array.join(
    Array.map(declarations(brand, palette, contrast), ([name, light, dark]) => `${name}:light-dark(${light},${dark})`),
    ";",
  )}}`;

/** The typeface of the operator comes first, and the others have what it lacks. */
const faceOf = (address: string): string =>
  `@font-face{font-family:"Own";src:url("${address}") format("woff2");font-weight:100 900;font-display:swap}` +
  `:root{--latin:"Own","Roboto Variable",Roboto,system-ui}`;

export interface Style {
  readonly palette?: Palette;
  /** The address of a file with letters. */
  readonly typeface?: string | null;
}

/** The style sheet for the colour of an operator. Without another wish, the pages are as light or dark as the system. */
export const sheetOf = (brand: Hex, { palette = "tonalSpot", typeface = null }: Style = {}): string =>
  Array.join(
    [
      rule(brand, palette, 0),
      `@media (prefers-contrast:more){${rule(brand, palette, 1)}}`,
      typeface === null ? "" : faceOf(typeface),
      ":root{color-scheme:light dark}",
      ':root[data-mode="light"]{color-scheme:light}',
      ':root[data-mode="dark"]{color-scheme:dark}',
    ],
    "",
  );

/** The colour of wsctl itself, for whoever has not chosen one. */
export const usual: Hex = usualColor;
