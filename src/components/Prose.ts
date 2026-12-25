/** Texts with the marks of Markdown, drawn as what they mean. HTML in them stays the text that it is. */
import { Array, Option, String } from "effect";
import type { View } from "effect/ui";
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

/** A mark that means something in an article alone. Elsewhere it is the text that somebody has typed. */
const onlyTyped = <M, R = never>(): Markdown.Islands<M, R> => ({
  MailSettings: (h, _, content) => h.div(h.p.class("written").children(Text.mailSettings), ...content),
});

/** The name of a chapter on a page, which has names of its own. */
export const anchorOf = ({ id }: Text.Chapter): string => `on-${id}`;

type Part<M, R> = View.Children<M, R>[number];

interface Look<M, R> {
  readonly isOwn: boolean;
  readonly islands: Markdown.Islands<M, R>;
  /** The headings that links lead to. The highest of them come right below the title of the page. */
  readonly chapters?: ReturnType<typeof Text.chaptersOf>;
  /** The box of an item, for whoever can tick it here, and what else can be done with the item, which stands behind it. */
  readonly box?: (h: Html.H<M>, box: Text.Box, place: number) => readonly [Part<M, R>, Part<M, R>];
}

/** Where the cells of a column stand that says so. */
const sides = { None: undefined, Left: "start", Center: "center", Right: "end" } as const;

/** A box that only says whether something is done. */
const still = <M>(h: Html.H<M>, { isTicked, title }: Text.Box) =>
  h.span
    .class("check check-bare")
    .children(h.input.attrs({ type: "checkbox", "aria-label": title }).disabled(true).checked(isTicked));

const drawn = <M, R = never>(
  h: Html.H<M>,
  document: Markdown.Document,
  { box, chapters = new Map(), islands, isOwn }: Look<M, R>,
) => {
  const boxed = Text.boxedIn(document.blocks);
  const cells = new Map(Array.map(Text.cellsIn(document.blocks), (placed) => [placed.cell, placed]));
  const highest = Math.min(levels.length, ...Array.map(Array.fromIterable(chapters.values()), ({ level }) => level));
  const linked = (url: string, content: Markdown.InlineContent<M, R>) =>
    isOwn && isWhole(url)
      ? h.a.attr("href", url).children(...content)
      : // Where it would lead stands beside it, unless it says so itself.
        h.span.children(...content, Array.contains(content, url) ? null : ` (${url})`);
  return h.div.class("prose").children(
    ...Markdown.viewBlocks<M, R>(h, document, {
      islands,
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
        Heading: (_, heading, content) => {
          const chapter = chapters.get(heading);
          return chapter === undefined
            ? h[levels[heading.level - 1] ?? "h6"].children(...content)
            : h[levels[heading.level - highest] ?? "h6"].id(anchorOf(chapter)).children(...content);
        },
        Paragraph: (_, _paragraph, content) => h.p.class("written").children(...content),
        // As in our own lists, the first cell names its row, and in a narrow window each stands beside the name of its column.
        Table: (_, _table, head, rows) =>
          h.div
            .class("scroll")
            .children(h.table.class("list").children(h.thead.children(head), h.tbody.children(...rows))),
        TableCell: (_, cell, content, alignment, isHeader) => {
          const placed = cells.get(cell);
          return (isHeader ? h.th.attr("scope", "col") : placed?.isName === true ? h.th.attr("scope", "row") : h.td)
            .class(placed?.isResult === true && "cell-beside")
            .attr("data-name", placed?.column)
            .style({ textAlign: sides[alignment] })
            .children(...content);
        },
        ListItem: (inner, item, blocks) => {
          const place = boxed.indexOf(item);
          if (place === -1) return inner.li.children(...blocks);
          const one = Text.boxOf(item);
          const [tick, beside] = box === undefined ? [still(inner, one), null] : box(inner, one, place);
          return inner.li.class("with-box").children(tick, inner.div.children(...blocks), beside);
        },
      },
    }),
  );
};

/** A text of the operator. Its links can be followed. */
export const Prose = <M>(h: Html.H<M>, text: string) =>
  drawn(h, Text.read(text), { isOwn: true, islands: onlyTyped() });

/** A text of staff, whose boxes are ticked where it is read. */
export const Checklist = <M, R>(h: Html.H<M>, text: string, box: NonNullable<Look<M, R>["box"]>) =>
  drawn<M, R>(h, Text.read(text), { isOwn: true, islands: onlyTyped(), box });

/** An article of the operator, to whose headings links can lead, and with the settings for mail where it wants them. */
export const Article = <M, R>(
  h: Html.H<M>,
  document: Markdown.Document,
  settings: (h: Html.H<M>, key: string) => View.Content<M, R>,
) =>
  drawn<M, R>(h, document, {
    isOwn: true,
    islands: {
      MailSettings: (inner, _, content, index) => inner.div(settings(inner, `${index}`), ...content),
    },
    chapters: Text.chaptersOf(document),
  });

/** A text of anybody else. No link in it can be followed, as it would look as if it came from the operator. */
export const Unlinked = <M>(h: Html.H<M>, text: string) =>
  drawn(h, Text.read(text), { isOwn: false, islands: onlyTyped() });

/** The beginning of a text, for whoever sees only a link to it. It is as much as a search engine shows of a page. */
export const beginningOf = (text: string): string => Text.beginningOf(text, 160);

/** The language of a text where it is not that of the page. Voices and fonts depend on it. */
export const foreign = ({ language }: Wording, text: { readonly language: Language }): Language | undefined =>
  text.language === language ? undefined : text.language;
