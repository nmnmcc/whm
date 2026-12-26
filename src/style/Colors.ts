/**
 * The colours of the pages. wsctl itself is black on white with one red, and
 * so are the pages for staff. On the pages for customers, in mails and in
 * documents the colour of the operator takes the place of the black that marks
 * what is most important. Each colour can be read on the other, in the light
 * and in the dark, and with more contrast for whoever asks their system for that.
 */
import { Array, Number, pipe, Record, String, Struct } from "effect";

import type { Color, Palette } from "#domain/Look";

import { readableOn, type Shade, shadeOf, toward } from "./Shade.ts";

const grey = {
  10: "#f9f9f9",
  20: "#e3e3e3",
  30: "#cacaca",
  40: "#acacac",
  50: "#929292",
  60: "#737373",
  70: "#5c5c5c",
  80: "#444444",
  90: "#2e2e2e",
  100: "#1d1d1d",
} as const satisfies Readonly<Record<number, Color>>;

export const black: Color = "#0a0a0a";
export const white: Color = "#ffffff";

/** The red of wsctl. It is the same in the light and in the dark. */
export const red: Color = "#e3141a";

/** What every page is drawn with, whoever runs the installation. */
type Neutral = {
  /** The ground of the page. */
  readonly base: Color;
  /** What stands on the page: a section, a list, a form. */
  readonly surface: Color;
  /** What is set into a surface: a field, or one of several things to choose. */
  readonly field: Color;
  /** The names of columns, a total, and what cannot be pressed now. */
  readonly head: Color;
  /** A row that is chosen. */
  readonly chosen: Color;
  /** A button that is not the main one. */
  readonly key: Color;
  readonly keyHover: Color;
  readonly keyPress: Color;
  /** Between two rows. */
  readonly line: Color;
  /** Around what opens in front of the page, and above a total. */
  readonly edge: Color;
  /** Below a field, and around what is ticked. */
  readonly controlLine: Color;
  readonly ink: Color;
  /** Names of fields, notes and what is in the past. */
  readonly dim: Color;
  /** What cannot be done now. */
  readonly off: Color;
  /** What tells something above the page, and what stands at its side. */
  readonly inverse: Color;
  readonly onInverse: Color;
  readonly side: Color;
  readonly red: Color;
  readonly redHover: Color;
  readonly redPress: Color;
  readonly focus: Color;
};

/** What is most important on a page: its one button that stands out, and what is chosen. */
type Main = {
  readonly main: Color;
  readonly onMain: Color;
  readonly mainHover: Color;
  readonly mainPress: Color;
};

/** What a state says of something. The word beside it says the same. */
const moods = {
  good: { soft: ["#f4faf4", "#01230b"], plain: ["#00843b", "#73bc83"], strong: ["#026b2e", "#a6d4af"] },
  warn: { soft: ["#fcf8f2", "#271b00"], plain: ["#926c04", "#d0a752"], strong: ["#765701", "#e1c692"] },
  bad: { soft: ["#fef6f5", "#430002"], plain: ["#e3141a", "#fe8d7f"], strong: ["#bb030f", "#feb9af"] },
  info: { soft: ["#f6f9fe", "#001851"], plain: ["#286aee", "#80acff"], strong: ["#0d51d3", "#aecbfe"] },
} as const satisfies Readonly<Record<string, Readonly<Record<string, readonly [light: Color, dark: Color]>>>>;

export type Scheme = Neutral & Main;

/** The colour of what is bad, where no style sheet has it, such as in a mail. */
export const badOf = (isDark: boolean): Color => moods.bad.plain[isDark ? 1 : 0];

const light: Neutral = {
  base: "#f1f1f1",
  surface: white,
  field: "#f1f1f1",
  head: grey[20],
  chosen: "#d9d9d9",
  key: "#d3d3d3",
  keyHover: grey[30],
  keyPress: grey[40],
  line: "#ececec",
  edge: grey[30],
  controlLine: grey[60],
  ink: black,
  // A step darker than what is dim on white alone, as it has to be read on every ground.
  dim: grey[70],
  off: grey[50],
  inverse: black,
  onInverse: white,
  side: black,
  red,
  redHover: "#bb030f",
  redPress: "#8f0309",
  focus: "#286aee",
};

const dark: Neutral = {
  base: black,
  surface: grey[100],
  field: grey[90],
  head: "#363636",
  chosen: grey[80],
  key: grey[80],
  keyHover: grey[70],
  keyPress: grey[60],
  line: grey[90],
  edge: grey[70],
  controlLine: grey[50],
  ink: white,
  dim: "#b5b5b5",
  off: grey[50],
  inverse: white,
  onInverse: black,
  side: grey[100],
  red,
  redHover: "#bb030f",
  redPress: "#8f0309",
  focus: "#558fff",
};

/** For whoever wants more contrast, nothing is fainter than a text has to be. */
const plainer = {
  light: { dim: grey[80], line: grey[60], edge: grey[70], controlLine: black, off: grey[70] },
  dark: { dim: grey[20], line: grey[40], edge: grey[30], controlLine: white, off: grey[40] },
} as const satisfies Readonly<Record<"light" | "dark", Partial<Neutral>>>;

/** How strong the colour of the operator is drawn. */
const strengths: Readonly<Record<Palette, (chroma: number) => number>> = {
  close: (chroma) => chroma,
  calm: (chroma) => Math.min(chroma, 0.09),
  vivid: (chroma) => Number.clamp(chroma * 4, { minimum: chroma, maximum: Math.max(chroma, 0.24) }),
  neutral: (chroma) => Math.min(chroma, 0.03),
};

/** On a dark page a dark colour is as light as it was dark, so that it stands out as much. A light one stays as it is. */
const byNight = (shade: Shade): Shade => ({
  ...shade,
  lightness: Number.clamp(1.114 - 0.785 * shade.lightness, { minimum: shade.lightness, maximum: 1 }),
});

const mainOf = (color: Color, palette: Palette, isDark: boolean, contrast: number): Main => {
  const given = shadeOf(color);
  const shade = { ...given, chroma: strengths[palette](given.chroma) };
  const { surface } = isDark ? dark : light;
  const main = readableOn(isDark ? byNight(shade) : shade, surface, contrast);
  // What is under the pointer comes nearer to the page, as long as the words on it can still be read.
  const nearer = (share: number) => readableOn(toward(shadeOf(main), surface, share), surface, contrast);
  const [hover, press] = isDark ? [0.1, 0.18] : [0.28, 0.48];
  return { main, onMain: surface, mainHover: nearer(hover), mainPress: nearer(press) };
};

/** As much as a text needs, and as much as one needs for whoever asks for more. */
const contrasts = { usual: 4.5, more: 7 };

export interface Brand {
  readonly color: Color;
  readonly palette: Palette;
}

/** The colour of wsctl itself, for whoever has not chosen one. */
export const usual: Brand = { color: black, palette: "close" };

export const schemeOf = ({ color, palette }: Brand, isDark: boolean): Scheme => ({
  ...(isDark ? dark : light),
  ...mainOf(color, palette, isDark, contrasts.usual),
});

const nameOf = (role: string): string => `--${pipe(role, String.camelToSnake, String.replaceAll("_", "-"))}`;

/** The colour of an operator for a part of a page, whatever the page itself is drawn with. */
export const mainStyle = (brand: Brand, isDark: boolean): Readonly<Record<string, string>> =>
  Record.mapKeys(mainOf(brand.color, brand.palette, isDark, contrasts.usual), nameOf);

const both = (name: string, day: string, night: string): string =>
  `${name}:${day === night ? day : `light-dark(${day},${night})`}`;

type Colored = Readonly<Record<string, Color>>;

const rule = (day: Colored, night: Colored, more: ReadonlyArray<string> = []): string =>
  `:root{${Array.join(
    [...Array.map(Record.toEntries(day), ([role, color]) => both(nameOf(role), color, night[role] ?? color)), ...more],
    ";",
  )}}`;

const ofMoods = Array.flatMap(Struct.keys(moods), (mood) =>
  Array.map(Struct.keys(moods[mood]), (step) => {
    const [day, night] = moods[mood][step];
    return both(step === "plain" ? `--${mood}` : `--${mood}-${step}`, day, night);
  }),
);

/** The typeface of the operator comes first, and the others have what it lacks. */
const faceOf = (address: string): string =>
  `@font-face{font-family:"Own";src:url("${address}") format("woff2");font-weight:100 900;font-display:swap}` +
  `:root{--latin:"Own","Inter Variable",Inter}`;

/** The style sheet with the colours. Without another wish, the pages are as light or dark as the system. */
export const sheetOf = (brand: Brand, typeface: string | null = null): string =>
  Array.join(
    [
      rule(schemeOf(brand, false), schemeOf(brand, true), [
        ...ofMoods,
        "--scrim:light-dark(rgb(10 10 10/.55),rgb(0 0 0/.67))",
      ]),
      `@media (prefers-contrast:more){${rule(
        { ...plainer.light, ...mainOf(brand.color, brand.palette, false, contrasts.more) },
        { ...plainer.dark, ...mainOf(brand.color, brand.palette, true, contrasts.more) },
      )}}`,
      typeface === null ? "" : faceOf(typeface),
      ":root{color-scheme:light dark}",
      ':root[data-mode="light"]{color-scheme:light}',
      ':root[data-mode="dark"]{color-scheme:dark}',
    ],
    "",
  );
