/** What a promotion takes off, in few words. */
import { Array, Match, Option, Record } from "effect";

import type { Wording } from "#components/Words";
import type { Discount } from "#domain/Discount";
import type { Currency } from "#domain/Money";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

/** An amount is told in the first of the currencies for which there is one. */
export const taken = (
  { format }: Wording,
  { promotions }: StaffTexts["catalog"],
  currencies: ReadonlyArray<Currency>,
  discount: Discount,
): string => {
  const money = (amounts: Extract<Discount, { readonly _tag: "Fixed" }>["amounts"]): string =>
    Option.match(
      Array.findFirst(currencies, (currency) =>
        Option.map(Record.get(amounts, currency.code), (amount) => ({ amount, currency })),
      ),
      { onNone: () => "–", onSome: format.money },
    );
  return Match.valueTags(discount, {
    Percent: ({ rate }) => promotions.off(format.rate(rate)),
    Fixed: ({ amounts }) => promotions.off(money(amounts)),
    Override: ({ amounts }) => promotions.instead(money(amounts)),
    FreeSetup: () => promotions.kinds.FreeSetup,
  });
};
