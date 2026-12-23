/**
 * Colours by how light, how strong and of which hue they look, in the space
 * OKLCH (https://www.w3.org/TR/css-color-4/#ok-lab), where a step of the same
 * size looks the same in every colour.
 */
import { Array, Number, Option, pipe, String } from "effect";

import type { Color } from "#domain/Look";

export interface Shade {
  /** From 0, which is black, to 1, which is white. */
  readonly lightness: number;
  readonly chroma: number;
  /** In radians. */
  readonly hue: number;
}

type Three = readonly [number, number, number];

const channelsOf = (color: Color): Three => {
  const channel = (from: number) => {
    const value = globalThis.Number.parseInt(String.slice(from, from + 2)(color), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return [channel(1), channel(3), channel(5)];
};

export const shadeOf = (color: Color): Shade => {
  const [red, green, blue] = channelsOf(color);
  const long = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const medium = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const short = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  const a = 1.9779984951 * long - 2.428592205 * medium + 0.4505937099 * short;
  const b = 0.0259040371 * long + 0.7827717662 * medium - 0.808675766 * short;
  return {
    lightness: 0.2104542553 * long + 0.793617785 * medium - 0.0040720468 * short,
    chroma: Math.hypot(a, b),
    hue: Math.atan2(b, a),
  };
};

const lightOf = ({ chroma, hue, lightness }: Shade): Three => {
  const a = chroma * Math.cos(hue);
  const b = chroma * Math.sin(hue);
  const long = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const medium = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const short = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
    -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
    -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
  ];
};

/** What a screen cannot show is shown less strong, and as light as it is. */
const steps = Array.makeBy(51, (step) => 1 - step / 50);

export const colorOf = (shade: Shade): Color => {
  const shown = pipe(
    steps,
    Array.map((share) => lightOf({ ...shade, chroma: shade.chroma * share })),
    Array.findFirst(Array.every(Number.between({ minimum: -0.0005, maximum: 1.0005 }))),
    Option.getOrElse((): Three => (shade.lightness < 0.5 ? [0, 0, 0] : [1, 1, 1])),
  );
  const digits = Array.map(shown, (channel) => {
    const light = Number.clamp({ minimum: 0, maximum: 1 })(channel);
    const value = light <= 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055;
    return String.padStart(2, "0")(Math.round(value * 255).toString(16));
  });
  return `#${Array.join(digits, "")}`;
};

const luminanceOf = (color: Color): number => {
  const [red, green, blue] = channelsOf(color);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

/** How well one can be read on the other, from 1 to 21, as https://www.w3.org/TR/WCAG22/#dfn-contrast-ratio has it. */
export const contrastOf = (one: Color, other: Color): number => {
  const [first, second] = [luminanceOf(one), luminanceOf(other)];
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
};

/** The nearest shade that can be read on a ground as well as is asked for. */
export const readableOn = (shade: Shade, ground: Color, contrast: number): Color => {
  const away = shadeOf(ground).lightness < 0.5 ? 1 : -1;
  return pipe(
    Array.makeBy(101, (step) => colorOf({ ...shade, lightness: shade.lightness + (away * step) / 100 })),
    Array.findFirst((color) => contrastOf(color, ground) >= contrast),
    Option.getOrElse((): Color => (away > 0 ? "#ffffff" : "#000000")),
  );
};

/** A shade on its way to another ground, which it goes for a part of. */
export const toward = ({ chroma, hue, lightness }: Shade, ground: Color, share: number): Shade => ({
  lightness: lightness + (shadeOf(ground).lightness - lightness) * share,
  chroma: chroma * (1 - share),
  hue,
});
