/**
 * The words for one reader: the messages of wsctl, the texts of the operator, and how numbers and dates are written.
 */
import { DateTime, Option } from "effect";

import type { Language } from "#domain/Language";
import type { CountryCode } from "#domain/Text";
import { find, type Found, type InEach, resolve, type Translated } from "#domain/Translated";

import * as Format from "./Format.ts";

export interface Reads {
  readonly language: Language;
  readonly region: CountryCode | null;
  /** The name of a time zone; without one the operator's is used. */
  readonly timeZone: string | null;
}

/** What the operator prefers, for whatever a reader does not say or the operator has not translated. */
export interface House {
  readonly language: Language;
  readonly timeZone: DateTime.TimeZone;
}

export const make = <Messages>({ language, region, timeZone }: Reads, house: House, messages: Messages) => {
  const preferred = [language, house.language];
  return {
    language,
    /** The language that the operator prefers. */
    house: house.language,
    messages,
    format: Format.make({
      language,
      region,
      timeZone: Option.getOrElse(
        Option.flatMap(Option.fromNullOr(timeZone), DateTime.zoneFromString),
        () => house.timeZone,
      ),
    }),
    /** A text of the operator in the reader's language, or else in the one that the operator prefers. */
    translate: (text: Translated): string => resolve(text, preferred),
    /** The same together with its language, for a page that says where it is another than its own. */
    find: <A>(text: InEach<A>): Found<A> | undefined => find(text, preferred),
  };
};

export type Words<Messages> = ReturnType<typeof make<Messages>>;
