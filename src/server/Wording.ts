/** Words, numbers and dates for someone in particular, and the operator's own texts in their language. */
import { DateTime, Option } from "effect";

import type { Settings } from "#domain/Settings";
import { resolve, type Translated } from "#domain/Translated";
import { catalogs } from "#localization/Catalogs";
import * as Format from "#localization/Format";

export interface Reads extends Pick<Format.Reader, "language" | "region"> {
  /** The name of a time zone; without one the operator's is used. */
  readonly timeZone: string | null;
}

export const wordingFor = ({ language, region, timeZone }: Reads, settings: Settings) => ({
  language,
  messages: catalogs[language],
  format: Format.make({
    language,
    region,
    timeZone: Option.getOrElse(
      Option.flatMap(Option.fromNullOr(timeZone), DateTime.zoneFromString),
      () => settings.timeZone,
    ),
  }),
  /** A text of the operator in the reader's language, or else in the one that the operator prefers. */
  translate: (text: Translated): string => resolve(text, [language, settings.language]),
});
export type Wording = ReturnType<typeof wordingFor>;
