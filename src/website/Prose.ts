/** Shows a document of the manual. */
import { HashMap, Option, pipe, String } from "effect";
import { Markdown } from "effect/ui/html";

import { Icon } from "#components/Icon";
import type { Chapter } from "#domain/Markdown";

import type { Paint } from "./Colours.ts";
import type { Page } from "./Page.ts";
import { site } from "./Project.ts";
import type { Markup, To } from "./Sheet.ts";

/** The pages by their files, by which those who write name them. */
export type Files = HashMap.HashMap<string, Page>;

/** What a link leads to: a page of this site wherever the site is, and everything else as it stands. */
const resolve = (page: Page, files: Files, to: To, url: string): string => {
  if (String.startsWith(site.href)(url)) return to(String.slice(site.href.length)(url));
  if (/^(?:[a-z]+:|#)/.test(url)) return url;
  const { hash, pathname } = new URL(url, `file:///${page.file}`);
  return Option.match(HashMap.get(files, String.slice(1)(pathname)), {
    // Nothing is there, which the check of all links says.
    onNone: () => url,
    onSome: ({ path }) => `${to(path)}${hash}`,
  });
};

export const Prose = (
  h: Markup,
  to: To,
  page: Page,
  chapters: ReadonlyMap<Markdown.Heading, Chapter>,
  files: Files,
  paint: Paint,
  islands: Markdown.Islands<never>,
) =>
  h.div.class("writing").children(
    Markdown.viewBlocks<never>(h, page.document, {
      islands,
      views: {
        Heading: (_, heading, content) =>
          pipe(
            Option.fromUndefinedOr(chapters.get(heading)),
            Option.match({
              onNone: () => h.h2(...content),
              onSome: ({ id, level }) =>
                (level === 2 ? h.h2 : level === 3 ? h.h3 : h.h4).id(id).children(
                  ...content,
                  " ",
                  h.a
                    .class("anchor")
                    .attrs({ href: `#${id}`, "aria-hidden": "true", tabindex: "-1" })
                    .children(),
                ),
            }),
          ),
        Link: (_, { url }, content) => h.a.attr("href", resolve(page, files, to, url)).children(...content),
        CodeBlock: (_, { language, value }) =>
          h.div.class("code").children(
            // It can be wider than the page, and the keyboard scrolls it too.
            h.pre.attrs({ tabindex: "0", translate: "no" }).children(paint(h, language, value)),
            // A script shows the button. What comes from the contract is to be read, and not to be typed.
            page.part === "guides" &&
              h.button
                .class("copy")
                .attrs({ type: "button", "aria-label": "Copy", hidden: "" })
                .children(Icon(h, "copy"), Icon(h, "check")),
          ),
        Table: (_, _table, header, rows) =>
          h.div
            .class("table")
            .attr("tabindex", "0")
            .children(h.table.children(h.thead(header), h.tbody(...rows))),
      },
    }),
  );
