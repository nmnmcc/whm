/** One page of the site as a file. All of it is there without a script. */
import { Array, Cause, Effect, Schema, type Scope, String } from "effect";
import { Head, type View } from "effect/ui";
import { Html, HtmlHead, HtmlServer } from "effect/ui/html";

import { Language } from "#domain/Language";
import { escaped } from "#server/Markup";

import { site } from "./Project.ts";

export type Markup = Html.H<never>;

/** Parts of a page. The controls run where a script does, for which they ask. */
export type Shown = View.Content<never, Scope.Scope>;

/** Writes the address of something of the site, named by its path such as `docs/billing/`. */
export type To = (path: string) => string;

export interface Sheet {
  readonly path: string;
  readonly language: Language;
  readonly title: string;
  readonly description: string;
  /** Where the same is in each language, if it is there. */
  readonly translations?: Record<Language, string>;
  /** What stands for it where someone shares its address. */
  readonly picture?: string;
  readonly styles: ReadonlyArray<string>;
  /** The fonts that it shows for certain, which a browser would else find only once it has read the styles. */
  readonly fonts: ReadonlyArray<string>;
  readonly scripts?: ReadonlyArray<string>;
  /** The script that makes a scene of the page. Browsers that can wait for it do so before they show anything. */
  readonly scene?: string;
  readonly view: (h: Markup, to: To) => Shown;
}

/** From page to page, so that the site may be below any path. */
export const from =
  (path: string): To =>
  (target) =>
    `${String.repeat(String.split("/")(path).length - 1)("../")}${target}` || "./";

/** A host shows this page at every address where there is nothing, so that it cannot say where things are from there. */
export const missing = "404.html";
const anywhere: To = (target) => `${site.pathname}${target}`;

export const fileOf = (path: string): string => (path === missing ? path : `${path}index.html`);

/** The part of a page that shows what it is about. The rest is the same on every page. */
export const render = Effect.fn("Sheet.render")(function* (sheet: Sheet) {
  const { description, fonts, language, path, picture, scene, scripts = [], styles, title, translations, view } = sheet;
  const to = path === missing ? anywhere : from(path);
  const Still = Html.component({ name: "Still", model: Schema.Struct({}), message: Schema.Never }).make({
    init: () => ({}),
    update: ($) => $.model,
    head: () => [
      Head.title(title),
      HtmlHead.lang(language),
      HtmlHead.meta({ name: "description", content: description }),
      HtmlHead.meta({ property: "og:title", content: title }),
      HtmlHead.meta({ property: "og:description", content: description }),
      HtmlHead.meta({ property: "og:type", content: "website" }),
      ...(picture === undefined
        ? []
        : [
            HtmlHead.meta({ property: "og:image", content: new URL(picture, site).href }),
            HtmlHead.meta({ name: "twitter:card", content: "summary_large_image" }),
          ]),
      HtmlHead.link({ rel: "icon", type: "image/svg+xml", href: to("icon.svg") }),
      ...Array.map(fonts, (file) =>
        HtmlHead.link({ rel: "preload", as: "font", type: "font/woff2", crossorigin: "", href: to(file) }),
      ),
      ...Array.map(styles, (file) => HtmlHead.link({ rel: "stylesheet", href: to(file) })),
      ...(path === missing ? [] : [HtmlHead.link({ rel: "canonical", href: new URL(path, site).href })]),
      ...(translations === undefined
        ? []
        : Array.map(Language.literals, (other) =>
            HtmlHead.link({ rel: "alternate", hreflang: other, href: new URL(translations[other], site).href }),
          )),
    ],
    view: (h) => view(h, to),
  });
  const { bodyAttributes, failures, head, html, htmlAttributes } = yield* HtmlServer.renderToHtml(
    Still,
    {},
    { static: true },
  );
  yield* Effect.forEach(failures, ({ cause }) => Effect.die(Cause.squash(cause)), { discard: true });
  return (
    `<!doctype html><html ${htmlAttributes}><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">${head}` +
    Array.join(
      Array.map(scripts, (file) => `<script type="module" src="${escaped(to(file))}"></script>`),
      "",
    ) +
    (scene === undefined ? "" : `<script type="module" blocking="render" src="${escaped(to(scene))}"></script>`) +
    `</head>` +
    `<body ${bodyAttributes}>${html}</body></html>`
  );
}, Effect.scoped);
