/** The pages of the manual: the text, what is beside it, and the way to all others. */
import { Icon } from "@nmnmcc/material/Icon";
import { Array, HashMap, Option, pipe, String } from "effect";
import { Html, type Markdown } from "effect/ui/html";

import type { Paint } from "./Colours.ts";
import { framed, type Labels } from "./Frame.ts";
import { type Page, type Part, sectionsOf } from "./Page.ts";
import { fileAt, site } from "./Project.ts";
import { Prose } from "./Prose.ts";
import type { Markup, Sheet, To } from "./Sheet.ts";

/** Where each part begins. */
export const entries: Record<Part, string> = {
  guides: "docs/",
  api: "docs/api/reference/",
  modules: "docs/modules/",
};
const parts: ReadonlyArray<readonly [Part, string]> = [
  ["guides", "Guides"],
  ["api", "API"],
  ["modules", "Source"],
];

/** What was written by hand answers a question better than what was made. */
const weights: Record<Part, string> = { guides: "4", api: "1", modules: "0.5" };

const PagefindConfig = Html.customElement({ tag: "pagefind-config" });
const PagefindTrigger = Html.customElement({ tag: "pagefind-modal-trigger" });
const PagefindModal = Html.customElement({ tag: "pagefind-modal" });

/** The search runs in the browser, as nothing else can behind a site of files. Without scripts there is the list of pages. */
const search = (h: Markup) =>
  h.div.class("search-place").children(
    // Its files are beside its script, from where it looks for them.
    PagefindConfig(h).attrs({ "bundle-path": "./", "base-url": new URL(site).pathname }),
    PagefindTrigger(h).attrs({ placeholder: "Search", shortcut: "/" }),
    PagefindModal(h)(),
  );

/** The pages of a part, with those together that have something in common. */
const listed = (h: Markup, to: To, page: Page, pages: ReadonlyArray<Page>) => {
  const links = (members: ReadonlyArray<Page>) =>
    h.ul.children(
      ...Array.map(members, ({ group, path, title }) =>
        h.li.children(
          h.a
            .class("drawer-link")
            .attrs({ href: to(path), "aria-current": path === page.path ? "page" : undefined })
            .children(
              group !== null && String.startsWith(`${group}/`)(title) ? String.slice(group.length + 1)(title) : title,
            ),
        ),
      ),
    );
  if (!Array.isReadonlyArrayNonEmpty(pages)) return [];
  return pipe(
    Array.groupWith(pages, (one, other) => one.group === other.group),
    Array.map((members) => {
      const [{ group }] = members;
      return group === null
        ? links(members)
        : h.details
            .attr("open", group === page.group ? "" : undefined)
            .children(h.summary(group, Icon(h, "expand_more")), links(members));
    }),
  );
};

const menu = (h: Markup, to: To, page: Page, pages: ReadonlyArray<Page>) =>
  h.nav
    .class("pages")
    .attr("aria-label", "Manual")
    .children(
      h.ul
        .class("pages-parts")
        .children(
          ...Array.map(parts, ([part, name]) =>
            h.li.children(
              h.a
                .attrs({ href: to(entries[part]), "aria-current": part === page.part ? "true" : undefined })
                .children(name),
            ),
          ),
        ),
      ...listed(
        h,
        to,
        page,
        Array.filter(pages, ({ part, path }) => part === page.part && (part === "guides" || path !== entries[part])),
      ),
    );

/** The headings of a page. Wide windows have them at the side of the text, and others in front of it, folded. */
const contents = (h: Markup, page: Page) => {
  const shown = Array.filter(Array.fromIterable(sectionsOf(page.document).values()), ({ level }) => level <= 3);
  const list = h.ul.children(
    ...Array.map(shown, ({ id, level, text }) =>
      h.li.class(`level-${level}`).children(h.a.attr("href", `#${id}`).children(text)),
    ),
  );
  const title = "On this page";
  return shown.length < 2
    ? undefined
    : {
        before: h.details
          .class("contents contents-before")
          .attr("data-pagefind-ignore", "")
          .children(h.summary(Icon(h, "toc"), title, Icon(h, "expand_more")), list),
        beside: h.nav.class("contents contents-beside").attr("aria-label", title).children(h.h2(title), list),
      };
};

/** Guides are read one after the other. */
const neighbours = (h: Markup, to: To, page: Page, pages: ReadonlyArray<Page>) => {
  const guides = Array.filter(pages, ({ part }) => part === "guides");
  const index = guides.indexOf(page);
  const step = (there: Page | undefined, rel: "next" | "prev") =>
    there !== undefined &&
    h.a
      .class(rel)
      .attrs({ href: to(there.path), rel })
      .children(Icon(h, rel === "next" ? "arrow_forward" : "arrow_back"), h.span(there.title));
  return (
    page.part === "guides" &&
    h.nav
      .class("neighbours")
      .attr("aria-label", "Next guides")
      .children(step(guides[index - 1], "prev"), step(guides[index + 1], "next"))
  );
};

export const labels: Labels = {
  skip: "Skip to the content",
  menu: "Menu",
  manual: "Manual",
  demo: "Demo",
  source: "Source",
  languages: "Language",
  license: "Free software under the AGPL 3.0",
};

/** Said where someone chooses a language. */
const hint = "The manual is in English. The first page and wsctl itself speak all of these:";

export const manual = (
  pages: ReadonlyArray<Page>,
  paint: Paint,
  islands: Markdown.Islands<never>,
): ReadonlyArray<Sheet> => {
  const files = HashMap.fromIterable(Array.map(pages, (page) => [page.file, page]));
  return Array.map(pages, (page) => {
    const sections = sectionsOf(page.document);
    return {
      path: page.path,
      scripts: ["pagefind/pagefind-component-ui.js", "copy.js"],
      styles: ["pagefind/pagefind-component-ui.css"],
      language: "en",
      title: `${page.title} · wsctl`,
      description: page.description,
      view: (h, to) => {
        const inside = contents(h, page);
        return framed(
          h,
          to,
          { labels, language: "en", drawer: menu(h, to, page, pages), search: search(h), hint },
          h.div.class("manual").children(
            h.main
              .id("content")
              .attrs({ tabindex: "-1", "data-pagefind-body": "", "data-pagefind-weight": weights[page.part] })
              .children(
                h.h1(page.title),
                page.part !== "modules" && h.p.class("manual-lead").children(page.description),
                inside?.before,
                Prose(h, to, page, sections, files, paint, islands),
                h.div.attr("data-pagefind-ignore", "").children(
                  neighbours(h, to, page, pages),
                  Option.match(Option.liftPredicate(page.file, String.startsWith("docs/")), {
                    onNone: () => undefined,
                    onSome: (file) =>
                      page.part === "guides" &&
                      h.p.class("manual-file").children(h.a.attr("href", fileAt(file)).children("This page as a file")),
                  }),
                ),
              ),
            inside?.beside,
          ),
        );
      },
    };
  });
};
