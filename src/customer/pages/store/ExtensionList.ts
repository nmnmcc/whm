/** What each extension costs, and on which terms: the list of prices below the search for a domain. */
import { Array, Option, pipe, Struct } from "effect";
import type { Html } from "effect/ui/html";

import { Rows } from "#components/Table";
import type { Wording } from "#components/Words";
import * as Amount from "#domain/Amount";
import type { StoreExtension, StoreExtensions } from "#domain/Store";
import type { DomainKind } from "#domain/Vocabulary";

import { firstTerm, LabelBadge, termPrice } from "./Domains.ts";
import type { StoreTexts } from "./Shelf.ts";

export const ExtensionList = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StoreTexts,
  {
    currency,
    extensions,
  }: Pick<StoreExtensions, "currency"> & {
    readonly extensions: Array.NonEmptyReadonlyArray<StoreExtension>;
  },
) => {
  const { domain } = texts;
  const { format } = words;
  const column = (name: string, kind: DomainKind | "renew", more = Amount.zero) => ({
    name,
    cell: ({ prices }: StoreExtension) =>
      Option.match(firstTerm(prices, kind), {
        onNone: () => "–",
        onSome: ({ price, years }) => termPrice(words, texts, currency, { price: Amount.sum(price, more), years }),
      }),
    isNumber: true,
  });
  /** What is paid for a domain that its registry has shut already: the fee and the renewal. */
  const redeemed = (row: StoreExtension) =>
    pipe(
      Array.findFirst(row.late, ({ fee, stage }) => stage === "redemption" && fee > 0),
      Option.match({
        onNone: () => "–",
        onSome: ({ fee }) => column(domain.redemption, "renew", fee).cell(row),
      }),
    );
  /** For so long after its expiry a domain is renewed as before it. */
  const grace = ({ late }: StoreExtension) =>
    pipe(
      Array.findFirst(late, ({ days, fee, stage }) => stage === "grace" && days > 0 && fee === 0),
      Option.match({ onNone: () => "–", onSome: ({ days }) => format.days(days) }),
    );
  const terms = ({ prices }: StoreExtension) => {
    const years = Array.map(
      Array.filter(prices, ({ register }) => register !== null),
      Struct.get("years"),
    );
    return Array.match(years, {
      onEmpty: () => "–",
      onNonEmpty: (some) =>
        domain.fromYears(format.number(Array.headNonEmpty(some)), format.number(Array.lastNonEmpty(some))),
    });
  };
  return h.div.class("extension-list").children(
    Rows(h, words, {
      rows: extensions,
      key: ({ extension }) => extension,
      isFixed: true,
      columns: [
        {
          name: domain.extension,
          cell: ({ extension, label }) =>
            h.span.class("row").children(h.b(format.host(extension)), LabelBadge(h, words, label)),
        },
        column(domain.register, "register"),
        column(domain.transfer, "transfer"),
        column(domain.renew, "renew"),
        { name: domain.redemption, cell: redeemed, isNumber: true },
        { name: domain.grace, cell: grace, isNumber: true },
        {
          name: domain.letters,
          cell: ({ international }) => (international ? domain.allLetters : domain.plainLetters),
        },
        { name: domain.yearsOffered, cell: terms, isNumber: true },
      ],
    }),
  );
};
