/** The same page with prices in the other currencies. Customers have chosen theirs with their account. */
import { Array, Option, pipe } from "effect";
import type { Html } from "effect/ui/html";

import { choosing } from "#components/Languages";
import type { Wording } from "#components/Words";
import type { CustomerVisit } from "#domain/Site";

import type { StoreTexts } from "./Shelf.ts";

export const Currencies = <M>(
  h: Html.H<M>,
  { format }: Wording,
  texts: StoreTexts,
  { reading, session, site: { currencies } }: CustomerVisit,
  path: string,
) => {
  const [usual] = currencies;
  if (session !== null || usual === undefined || currencies.length === 1) return null;
  const current = pipe(
    Array.findFirst(currencies, ({ code }) => code === reading.currency),
    Option.getOrElse(() => usual),
  );
  return h.nav
    .class("languages row")
    .attr("aria-labelledby", "currencies")
    .children(
      h.span.id("currencies").class("faint").children(texts.pricesIn),
      h.ul.children(
        ...Array.map(currencies, ({ code }) =>
          h.li.key(code).children(
            h.a
              .attrs({
                rel: "external",
                href: choosing(path, "currency", code),
                "aria-current": code === current.code ? "true" : undefined,
              })
              .children(format.currency(code)),
          ),
        ),
      ),
    );
};
