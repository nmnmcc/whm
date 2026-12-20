/** The pages of the manual: the text, what is beside it, and the way to all others. */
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
const search = (h: Markup, to: To) =>
  h.div.children(
    PagefindConfig(h).attrs({ "bundle-path": to("pagefind/"), "base-url": new URL(site).pathname }),
    PagefindTrigger(h).attrs({ placeholder: "Search", shortcut: "/" }),
    PagefindModal(h)(),
  );

/** The pages of a part, with those together that have something in common. */
const listed = (h: Markup, to: To, page: Page, pages: ReadonlyArray<Page>) => {
  const links = (members: ReadonlyArray<Page>) =>
    h.ul.children(
      Array.map(members, ({ group, path, title }) =>
        h.li.children(
          h.a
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
        : h.details.attr("open", group === page.group ? "" : undefined).children(h.summary(group), links(members));
    }),
  );
};

const menu = (h: Markup, to: To, page: Page, pages: ReadonlyArray<Page>) =>
  h.details.class("menu").children(
    h.summary("All pages"),
    h.nav.attr("aria-label", "Manual").children(
      h.ul
        .class("parts")
        .children(
          Array.map(parts, ([part, name]) =>
            h.li.children(
              h.a
                .attrs({ href: to(entries[part]), "aria-current": part === page.part ? "true" : undefined })
                .children(name),
            ),
          ),
        ),
      listed(
        h,
        to,
        page,
        Array.filter(pages, ({ part, path }) => part === page.part && (part === "guides" || path !== entries[part])),
      ),
    ),
  );

/** Guides are read one after the other. */
const neighbours = (h: Markup, to: To, page: Page, pages: ReadonlyArray<Page>) => {
  const guides = Array.filter(pages, ({ part }) => part === "guides");
  const index = guides.indexOf(page);
  const step = (there: Page | undefined, rel: "next" | "prev") =>
    there !== undefined &&
    h.a
      .class(rel)
      .attrs({ href: to(there.path), rel })
      .children(there.title);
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
  manual: "Manual",
  demo: "Demo",
  source: "Source",
  languages: "Language",
  license: "Free software under the AGPL 3.0",
};

export const manual = (
  pages: ReadonlyArray<Page>,
  paint: Paint,
  islands: Markdown.Islands<never>,
): ReadonlyArray<Sheet> => {
  const files = HashMap.fromIterable(Array.map(pages, (page) => [page.file, page]));
  return Array.map(pages, (page) => {
    const sections = sectionsOf(page.document);
    const shown = Array.filter(Array.fromIterable(sections.values()), ({ level }) => level <= 3);
    const contents = (h: Markup) =>
      h.nav
        .attr("aria-label", "On this page")
        .children(
          h.h2("On this page"),
          h.ul.children(
            Array.map(shown, ({ id, level, text }) =>
              h.li.class(`level-${level}`).children(h.a.attr("href", `#${id}`).children(text)),
            ),
          ),
        );
    return {
      path: page.path,
      script: "pagefind/pagefind-component-ui.js",
      styles: ["pagefind/pagefind-component-ui.css"],
      language: "en",
      title: `${page.title} · wsctl`,
      description: page.description,
      view: (h, to) =>
        framed(
          h,
          to,
          { isManual: true, labels, language: "en", last: search(h, to) },
          h.div.class("manual").children(
            h.div
              .class("menus")
              .attr("tabindex", "0")
              .children(menu(h, to, page, pages)),
            h.main
              .id("content")
              .attrs({ tabindex: "-1", "data-pagefind-body": "", "data-pagefind-weight": weights[page.part] })
              .children(
                h.h1(page.title),
                page.part === "guides" && h.p.class("lead").children(page.description),
                Prose(h, to, page, sections, files, paint, islands),
                h.div.attr("data-pagefind-ignore", "").children(
                  neighbours(h, to, page, pages),
                  Option.match(Option.liftPredicate(page.file, String.startsWith("docs/")), {
                    onNone: () => undefined,
                    onSome: (file) =>
                      page.part === "guides" &&
                      h.p.class("small").children(h.a.attr("href", fileAt(file)).children("This page as a file")),
                  }),
                ),
              ),
            h.aside.class("contents").children(shown.length > 1 && contents(h)),
          ),
        ),
    };
  });
};
