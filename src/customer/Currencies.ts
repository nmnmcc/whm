/** The same page with prices in the other currencies. Customers have chosen theirs with their account. */
import { Array, Option, pipe } from "effect";
import type { Html } from "effect/ui/html";

import { choosing } from "#components/Searching";
import type { Wording } from "#components/Words";
import type { CustomerVisit } from "#domain/Site";

import type { StoreTexts } from "./pages/store/Shelf.ts";

export const Currencies = <M>(
  h: Html.H<M>,
  { format }: Wording,
  { currency }: StoreTexts,
  { reading, site: { currencies } }: CustomerVisit,
  path: string,
) => {
  const current = pipe(
    Array.findFirst(currencies, ({ code }) => code === reading.currency),
    Option.orElse(() => Array.head(currencies)),
    Option.map(({ code }) => code),
  );
  return (
    currencies.length > 1 &&
    h.nav
      .class("languages")
      .attr("aria-label", currency)
      .children(
        h.ul.children(
          ...Array.map(currencies, ({ code }) =>
            h.li.key(code).children(
              h.a
                .attrs({
                  // The prices come from the server, which has them in this currency only.
                  rel: "external",
                  href: choosing(path, "currency", code),
                  title: format.currency(code),
                  "aria-current": Option.contains(current, code) ? "true" : undefined,
                })
                .children(code),
            ),
          ),
        ),
      )
  );
};
