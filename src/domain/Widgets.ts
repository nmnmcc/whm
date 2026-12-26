/** What the own websites of the operator can show of the store, as code to copy into their pages. */
import { Array, Match, pipe, Schema, String } from "effect";
import { UrlParams } from "effect/http";

import { Recurring } from "./Cycle.ts";
import { Language } from "./Language.ts";
import { CurrencyCode, Slug } from "./Text.ts";

export const WidgetKind = Schema.Literals(["product", "extensions", "search", "links"]);
export type WidgetKind = typeof WidgetKind.Type;

/** What is said of a product. */
export const ProductPart = Schema.Literals(["price", "name", "description"]);
export type ProductPart = typeof ProductPart.Type;

export const Widget = Schema.Struct({
  widget: WidgetKind,
  /** The product that it is about, by the end of the address of its page. */
  product: Schema.optionalKey(Slug),
  part: Schema.optionalKey(ProductPart),
  /** The period whose price is told. Without one it is the shortest. */
  cycle: Schema.optionalKey(Recurring),
  /** Without one it is the usual currency of the installation. */
  currency: Schema.optionalKey(CurrencyCode),
});
export type Widget = typeof Widget.Type;

/** What a preview shows, in the language of the page that it stands in for. */
export const WidgetPreview = Schema.Struct({ ...Widget.fields, language: Language });

export const widgetPreviewPath = "/admin/preview/widget";

export const widgetPreviewOf = ({
  currency,
  cycle,
  language,
  part,
  product,
  widget,
}: typeof WidgetPreview.Type): `/${string}` =>
  `${widgetPreviewPath}?${UrlParams.toString({ widget, product, part, cycle, currency, language })}`;

/** What the widgets say by themselves, in the language of the page. */
export interface WidgetWords {
  readonly extension: string;
  readonly register: string;
  readonly transfer: string;
  readonly renew: string;
  readonly domain: string;
  readonly find: string;
  readonly signIn: string;
  readonly signUp: string;
}

/** Where the widgets lead. */
export interface WidgetPlaces {
  readonly script: string;
  readonly search: string;
  readonly signIn: string;
  readonly signUp: string;
}

/** Text in the code, which becomes part of a page. */
const escaped = (text: string): string =>
  pipe(
    text,
    String.replaceAll("&", "&amp;"),
    String.replaceAll('"', "&quot;"),
    String.replaceAll("<", "&lt;"),
    String.replaceAll(">", "&gt;"),
  );

const attributes = (all: ReadonlyArray<readonly [name: string, value: string | undefined]>): string =>
  Array.join(
    Array.flatMap(all, ([name, value]) => (value === undefined ? [] : [` ${name}="${escaped(value)}"`])),
    "",
  );

const heading = (text: string): string => `<th scope="col">${escaped(text)}</th>`;

/** The script without which prices, names and descriptions stay empty. The search and the links need none. */
export const needsScript = ({ widget }: Pick<Widget, "widget">): boolean =>
  widget === "product" || widget === "extensions";

export const scriptOf = ({ script }: Pick<WidgetPlaces, "script">): string =>
  `<script src="${escaped(script)}" defer></script>`;

/** The code of a widget. One about a product has none before a product is chosen. */
export const codeOf = (
  { currency, cycle, part = "price", product, widget }: Widget,
  words: WidgetWords,
  places: WidgetPlaces,
): string | null => {
  return Match.value(widget).pipe(
    Match.when("product", () =>
      product === undefined
        ? null
        : `<span${attributes([
            [`data-wsctl-${part}`, product],
            ["data-wsctl-cycle", part === "price" ? cycle : undefined],
            ["data-wsctl-currency", part === "price" ? currency : undefined],
          ])}></span>`,
    ),
    Match.when(
      "extensions",
      () =>
        `<table data-wsctl-extensions${attributes([["data-wsctl-currency", currency]])}><thead><tr>${heading(words.extension)}${heading(words.register)}${heading(words.transfer)}${heading(words.renew)}</tr></thead></table>`,
    ),
    Match.when(
      "search",
      () =>
        `<form action="${escaped(places.search)}" method="get"><input type="search" name="name" aria-label="${escaped(words.domain)}" required> <button>${escaped(words.find)}</button></form>`,
    ),
    Match.when(
      "links",
      () =>
        `<a href="${escaped(places.signIn)}">${escaped(words.signIn)}</a> <a href="${escaped(places.signUp)}">${escaped(words.signUp)}</a>`,
    ),
    Match.exhaustive,
  );
};
