/**
 * The colours of the pages. All of them follow from one, the colour of the
 * operator, so that each can be read on the other, in the light and in the
 * dark, and with more contrast for whoever asks their system for that.
 */
import type { ColorScheme, Hex } from "@nmnmcc/material/Color";
import { cssVariable, ColorRole } from "@nmnmcc/material/Color";
import { ColorSource, scheme } from "@nmnmcc/material/Theme";
import { Array } from "effect";

type Declaration = readonly [name: string, light: string, dark: string];

const sourceOf = (source: Hex, contrast: number) =>
  ColorSource.Dynamic({ source, variant: "tonalSpot", contrast, specVersion: "2021" });

const both = (source: Hex, contrast: number): readonly [light: ColorScheme, dark: ColorScheme] => {
  const color = sourceOf(source, contrast);
  return [scheme(color, false), scheme(color, true)];
};

/** Material has a colour for what is wrong. These two say that something is right, or that it waits for someone. */
const moods: Readonly<Record<"good" | "warn", Hex>> = { good: "#2e7d32", warn: "#b26a00" };

const declarations = (brand: Hex, contrast: number): ReadonlyArray<Declaration> => {
  const [light, dark] = both(brand, contrast);
  const ofMood = (mood: keyof typeof moods): ReadonlyArray<Declaration> => {
    const [day, night] = both(moods[mood], contrast);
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

const rule = (brand: Hex, contrast: number): string =>
  `:root{${Array.join(
    Array.map(declarations(brand, contrast), ([name, light, dark]) => `${name}:light-dark(${light},${dark})`),
    ";",
  )}}`;

/** The style sheet for the colour of an operator. Without another wish, the pages are as light or dark as the system. */
export const sheetOf = (brand: Hex): string =>
  Array.join(
    [
      rule(brand, 0),
      `@media (prefers-contrast:more){${rule(brand, 1)}}`,
      ":root{color-scheme:light dark}",
      ':root[data-mode="light"]{color-scheme:light}',
      ':root[data-mode="dark"]{color-scheme:dark}',
    ],
    "",
  );

/** The colour of wsctl itself, for whoever has not chosen one. */
export const usual: Hex = "#0a6549";
