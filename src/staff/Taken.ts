/** What a promotion takes off, in few words. */
import { Array, Match, Option } from "effect";

import type { Wording } from "#components/Words";
import type { Amount } from "#domain/Amount";
import type { Discount } from "#domain/Discount";
import type { Currency } from "#domain/Money";
import type { CurrencyCode } from "#domain/Text";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

/** Amounts are in one of the currencies that are named. */
export const taken = (
  { format }: Wording,
  { promotions }: StaffTexts["catalog"],
  currencies: ReadonlyArray<Currency>,
  discount: Discount,
): string => {
  const money = (amount: Amount, code: CurrencyCode): string =>
    Option.match(
      Array.findFirst(currencies, (currency) => currency.code === code),
      { onNone: () => code, onSome: (currency) => format.money({ amount, currency }) },
    );
  return Match.valueTags(discount, {
    Percent: ({ rate }) => promotions.off(format.rate(rate)),
    Fixed: ({ amount, currency }) => promotions.off(money(amount, currency)),
    Override: ({ amount, currency }) => promotions.instead(money(amount, currency)),
    FreeSetup: () => promotions.kinds.FreeSetup,
  });
};
