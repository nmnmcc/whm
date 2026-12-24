/** What something is set to, in words, for where two of its values stand beside each other. */
import { Array, Equal, String } from "effect";
import type { Html } from "effect/ui/html";

import { WrittenAddress } from "#components/Address";
import type { Address } from "#domain/Address";
import { endonyms, Language } from "#domain/Language";
import type { Color } from "#domain/Look";
import type { InEach } from "#domain/Translated";

/** One thing that a value says. One with many has a line for each. */
export type Line =
  | {
      readonly text: string;
      /** What the text is about, if the value has several of them. */
      readonly about?: string;
      readonly color?: Color;
    }
  | { readonly address: Address; readonly names: ReadonlyArray<string> };

/** Nothing is said of what has no value. */
export const line = (text: string): ReadonlyArray<Line> => (String.isEmpty(text) ? [] : [{ text }]);

export const perhaps =
  <A>(tell: (value: A) => string) =>
  (value: A | null): ReadonlyArray<Line> =>
    value === null ? [] : line(tell(value));

export const each =
  <A>(tell: (value: A) => string) =>
  (values: ReadonlyArray<A>): ReadonlyArray<Line> =>
    Array.map(values, (value) => ({ text: tell(value) }));

export const named =
  <Name extends string>(names: { readonly [Each in Name]: string }) =>
  (value: Name | null): ReadonlyArray<Line> =>
    value === null ? [] : line(names[value]);

/** A line for each language that has a text. */
export const translated = (value: InEach<string>): ReadonlyArray<Line> =>
  Array.flatMap(Language.literals, (language) => {
    const said = value[language] ?? "";
    return String.isEmpty(said) ? [] : [{ about: endonyms[language], text: said }];
  });

const lacking = (lines: ReadonlyArray<Line>, others: ReadonlyArray<Line>) =>
  Array.filter(lines, (one) => !Array.some(others, (other) => Equal.equals(other, one)));

/** Two values of the same thing. Where both have many lines, each has only those that the other lacks. */
export const compared = (first: ReadonlyArray<Line>, second: ReadonlyArray<Line>) => {
  const [left, right] = [lacking(first, second), lacking(second, first)];
  // Without a line of its own on either side only their order is another, or something that no line says.
  return Array.isReadonlyArrayEmpty(left) && Array.isReadonlyArrayEmpty(right)
    ? ([first, second] as const)
    : ([left, right] as const);
};

export const ValueLines = <M>(h: Html.H<M>, lines: ReadonlyArray<Line>) =>
  Array.isReadonlyArrayEmpty(lines)
    ? h.span.class("faint").children("–")
    : h.div.class("value-lines").children(
        ...Array.map(lines, (one, index) =>
          h.div.key(`${index}`).children(
            ...("address" in one
              ? [WrittenAddress(h, { props: one })]
              : [
                  one.color !== undefined &&
                    h.svg
                      .class("swatch")
                      .attrs({ viewBox: "0 0 1 1", "aria-hidden": "true" })
                      .children(h.path.attrs({ fill: one.color, d: "M0 0h1v1H0z" })),
                  one.about !== undefined && h.span.class("faint").children(one.about),
                  // All of it, as what is another may stand at its end.
                  h.span.class("written").children(one.text),
                ]),
          ),
        ),
      );
