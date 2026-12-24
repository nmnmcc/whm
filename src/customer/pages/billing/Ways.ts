/** The ways to pay that a customer has: what is kept for them, and the providers. */
import { Array, Option, pipe } from "effect";

import type { IconName } from "#components/Icon";
import type { Wording } from "#components/Words";
import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { PayMethodId } from "#domain/Ids";
import type { GatewayName } from "#domain/Modules";
import { convert, type Money } from "#domain/Money";
import { hasEnded, type OfferedWay, type WaysToPay } from "#domain/Payments";
import { ownWayName } from "#localization/Cells";

import { methodName } from "./Charged.ts";

/** One way to pay among the others, each with the ID of what is kept or the name of its provider. */
export interface Choice {
  readonly value: string;
  readonly label: string;
  readonly about: string;
  readonly icon: IconName;
  readonly by: { readonly payMethodId: PayMethodId } | { readonly gateway: GatewayName };
  readonly converts: OfferedWay["converts"];
  /** Whether it can be chosen for someone who chose nothing. */
  readonly isFit: boolean;
}

/** What is kept comes first, as it takes the least work. */
export const waysIn = (words: Wording, { gateways, payMethods }: WaysToPay): ReadonlyArray<Choice> => {
  const { payMethods: common } = words.messages.common;
  const conversionOf = (name: GatewayName) =>
    Array.findFirst(gateways, ({ gateway }) => gateway === name).pipe(
      Option.match({ onNone: () => null, onSome: ({ converts }) => converts }),
    );
  return [
    ...pipe(
      payMethods,
      // Those of a provider that is no longer used are not charged.
      Array.filter(({ isUsable }) => isUsable),
      Array.map((method) => {
        const { expires, gateway, id } = method;
        const isOver = hasEnded(method, words.today);
        return {
          value: id,
          label: methodName(method),
          about: isOver
            ? common.expired
            : expires === null
              ? ""
              : words.format.month(CalendarDate.CalendarDate.make(`${expires}-01`)),
          icon: "payment" as const,
          by: { payMethodId: id },
          converts: conversionOf(gateway),
          isFit: !isOver,
        };
      }),
    ),
    ...Array.map(gateways, (way) => ({
      value: way.gateway,
      label: ownWayName(way, words) ?? words.translate(way.pay),
      about: "",
      icon: "external" as const,
      by: { gateway: way.gateway },
      converts: way.converts,
      isFit: true,
    })),
  ];
};

/** The one that was chosen, or else the first that is fit. */
export const wayAmong = (offered: ReadonlyArray<Choice>, chosen: string | null): Option.Option<Choice> =>
  pipe(
    Array.findFirst(offered, ({ value }) => value === chosen),
    Option.orElse(() => Array.findFirst(offered, ({ isFit }) => isFit)),
    Option.orElse(() => Array.head(offered)),
  );

/** What a way takes for an amount, which may be in another currency. */
export const takenBy = (way: Choice | null, amount: Money): Money => {
  const converts = way?.converts ?? null;
  return converts === null
    ? amount
    : {
        amount: convert(amount.amount, { ...amount.currency, rate: 1 }, { ...converts.currency, rate: converts.rate }),
        currency: converts.currency,
      };
};

/** Among what comes of a payment: what is taken, and from where. */
export const taking = (way: Choice, amount: Money, { format }: Pick<Wording, "format">) => {
  const taken = takenBy(way, amount);
  return { icon: way.icon, name: way.label, end: format.money({ ...taken, amount: Amount.negate(taken.amount) }) };
};
