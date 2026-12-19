/** Long lists of names in the language of the reader. They are the same each time, so each is made once. */
import { Array, Option, Order } from "effect";

import type { CountryCode } from "#domain/Text";

import type { Format } from "./Format.ts";

export interface Named<A> {
  readonly value: A;
  readonly label: string;
}

const once = <A>(make: (format: Format, list: ReadonlyArray<A>) => ReadonlyArray<Named<A>>) => {
  const made = new WeakMap<ReadonlyArray<A>, Map<string, ReadonlyArray<Named<A>>>>();
  return (format: Format, list: ReadonlyArray<A>): ReadonlyArray<Named<A>> => {
    const byLocale = made.get(list) ?? new Map<string, ReadonlyArray<Named<A>>>();
    const names = byLocale.get(format.locale) ?? make(format, list);
    made.set(list, byLocale.set(format.locale, names));
    return names;
  };
};

/** Countries and regions, in the order in which a dictionary of the language has them. */
export const countries = once<CountryCode>((format, codes) => {
  const { compare } = new Intl.Collator(format.locale);
  const byLabel = Order.make<Named<CountryCode>>((one, other) => {
    const order = compare(one.label, other.label);
    return order < 0 ? -1 : order > 0 ? 1 : 0;
  });
  const named = Array.map(codes, (value) => ({ value, label: format.country(value) }));
  return Array.sort(named, byLabel);
});

/** Time zones by their technical names, with what people call the time there. */
export const timeZones = once<string>(({ locale }, zones) =>
  Array.map(zones, (value) => {
    const parts = new Intl.DateTimeFormat(locale, { timeZone: value, timeZoneName: "longGeneric" }).formatToParts(0);
    const name = Array.findFirst(parts, ({ type }) => type === "timeZoneName");
    return {
      value,
      label: Option.match(name, { onNone: () => value, onSome: ({ value: called }) => `${value} (${called})` }),
    };
  }),
);
