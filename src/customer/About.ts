/**
 * What pages tell programs about what is on them, in the words of https://schema.org. Nothing that is not on the page
 * as well.
 */
import { Array, DateTime, pipe } from "effect";

import { beginningOf } from "#components/Prose";
import * as Amount from "#domain/Amount";
import type { FrameView } from "#domain/Front";
import type { SiteView } from "#domain/Site";
import type { StoreProduct } from "#domain/Store";
import type { Found } from "#domain/Translated";

import { CustomerRoute } from "./routes.ts";

type Named = Pick<SiteView, "companyName" | "logo" | "url">;

const companyOf = ({ companyName, logo, url }: Named) => ({
  "@type": "Organization",
  name: companyName,
  url,
  ...(logo === null ? {} : { logo: logo.light.url }),
});

/** The company, with its accounts in networks. */
export const company = (site: Named, { accounts }: Pick<FrameView, "accounts">) => ({
  ...companyOf(site),
  ...(Array.isReadonlyArrayNonEmpty(accounts) ? { sameAs: Array.map(accounts, ({ url }) => url) } : {}),
});

export const product = (site: Named, { currency, description, group, isSoldOut, name, offers, slug }: StoreProduct) => {
  const path = CustomerRoute.Product.href({ params: { group: group.slug, product: slug } });
  const prices = Array.map(offers, ({ price }) => price);
  const shown = (price: Amount.Amount) => Amount.format(price, currency.decimals);
  return {
    "@type": "Product",
    name: name.text,
    ...(description.text === "" ? {} : { description: description.text }),
    brand: companyOf(site),
    offers: {
      "@type": "AggregateOffer",
      url: new URL(path, site.url).href,
      priceCurrency: currency.code,
      lowPrice: shown(pipe(prices, Array.reduce(prices[0], Amount.min))),
      highPrice: shown(pipe(prices, Array.reduce(prices[0], Amount.max))),
      offerCount: prices.length,
      availability: `https://schema.org/${isSoldOut ? "OutOfStock" : "InStock"}`,
    },
  };
};

/** Something to read. The date is when it was written, or when it was changed last. */
export const reading = (
  type: "Article" | "NewsArticle",
  site: Named,
  { at, body, title }: { readonly title: Found; readonly body: Found; readonly at: DateTime.Utc },
) => ({
  "@type": type,
  headline: title.text,
  description: beginningOf(body.text),
  inLanguage: title.language,
  [type === "Article" ? "dateModified" : "datePublished"]: DateTime.formatIso(at),
  author: companyOf(site),
  publisher: companyOf(site),
});
