/** A text of the operator. It is never markup, but its addresses are links. */
import { Array, pipe, String } from "effect";
import type { Html } from "effect/ui/html";

import type { Language } from "#domain/Language";
import * as Links from "#domain/Links";

import type { Wording } from "./Words.ts";

/** An empty line ends a paragraph. */
export const Prose = <M>(h: Html.H<M>, text: string) =>
  h.div.class("prose").children(
    ...Array.map(String.split(String.trim(text), /\n\s*\n/), (paragraph, index) =>
      h.p
        .key(`${index}`)
        .class("written")
        .children(
          ...Array.map(Links.split(paragraph), (part, position) =>
            position % 2 === 0 ? part : h.a.key(`${position}`).attr("href", part).children(part),
          ),
        ),
    ),
  );

/** As much as a search engine shows of a page. */
const briefly = 160;

/** The beginning of a text in one line, for whoever sees only a link to it. */
export const beginningOf = (text: string): string => {
  const line = pipe(String.trim(text), String.replaceAll(/\s+/g, " "));
  return line.length <= briefly ? line : `${String.trimEnd(String.slice(0, briefly - 1)(line))}…`;
};

/** The language of a text where it is not that of the page. Voices and fonts depend on it. */
export const foreign = ({ language }: Wording, text: { readonly language: Language }): Language | undefined =>
  text.language === language ? undefined : text.language;
