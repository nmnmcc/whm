/** Texts with the marks of Markdown, drawn as what they mean. HTML in them stays the text that it is. */
import { Array, Option, String } from "effect";
import { type Html, Markdown } from "effect/ui/html";

import type { PictureId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import * as Text from "#domain/Markdown";
import { pictureAt } from "#domain/Pictures";

import { PictureRoute } from "./Pictures.ts";
import type { Wording } from "./Words.ts";

const levels = ["h2", "h3", "h4", "h5", "h6", "h6"] as const;

/** Only a whole address leads to the same place from everywhere: from each page, and from a mail. */
const isWhole = (url: string): boolean => /^(?:https?|mailto|tel):/i.test(url);

/** Pictures that the operator has uploaded are shown. Any other would tell somebody else who reads the text. */
const Picture = <M>(h: Html.H<M>, id: PictureId, alt: string) =>
  h.img.attrs({ src: PictureRoute.Picture.href({ params: { id } }), alt, loading: "lazy" });

const drawn = <M>(h: Html.H<M>, text: string, { isOwn }: { readonly isOwn: boolean }) => {
  const linked = (url: string, content: Markdown.InlineContent<M>) =>
    isOwn && isWhole(url)
      ? h.a.attr("href", url).children(...content)
      : // Where it would lead stands beside it, unless it says so itself.
        h.span.children(...content, Array.contains(content, url) ? null : ` (${url})`);
  return h.div.class("prose").children(
    ...Markdown.viewBlocks(h, Text.read(text), {
      views: {
        // Who ends a line means it.
        Text: (_, { value }) =>
          String.includes("\n")(value) ? h.span(...Array.intersperse(String.split("\n")(value), h.br)) : value,
        Link: (_, { url }, content) => linked(url, content),
        Image: (_, { alt, url }) =>
          Option.match(isOwn ? pictureAt(url) : Option.none(), {
            onNone: () => linked(url, [alt === "" ? url : alt]),
            onSome: (id) => Picture(h, id, alt),
          }),
        // The page has its own title.
        Heading: (_, { level }, content) => h[levels[level - 1] ?? "h6"].children(...content),
        Paragraph: (_, _paragraph, content) => h.p.class("written").children(...content),
      },
    }),
  );
};

/** A text of the operator. Its links can be followed. */
export const Prose = <M>(h: Html.H<M>, text: string) => drawn(h, text, { isOwn: true });

/** A text of anybody else. No link in it can be followed, as it would look as if it came from the operator. */
export const Unlinked = <M>(h: Html.H<M>, text: string) => drawn(h, text, { isOwn: false });

/** The beginning of a text, for whoever sees only a link to it. It is as much as a search engine shows of a page. */
export const beginningOf = (text: string): string => Text.beginningOf(text, 160);

/** The language of a text where it is not that of the page. Voices and fonts depend on it. */
export const foreign = ({ language }: Wording, text: { readonly language: Language }): Language | undefined =>
  text.language === language ? undefined : text.language;
