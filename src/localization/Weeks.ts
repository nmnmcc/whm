/**
 * The day with which a week begins, by the region of a reader. Browsers know
 * it too, but not all of them, and a page has to be the same as the one that
 * the server has made. The regions are those of the Unicode CLDR.
 */
import { Array, String } from "effect";

const sunday = String.split(
  "AG AS BD BR BS BT BW BZ CA CO DM DO ET GT GU HK HN ID IL IN JM JP KE KH KR LA MH MM MO MT MX MZ NI NP PA PE PH PK PR PT PY SA SG SV TH TT TW UM US VE VI WS YE ZA ZW",
  " ",
);
const saturday = String.split("AE AF BH DJ DZ EG IQ IR JO KW LY OM QA SD SY", " ");

/** As `Date` counts them: Sunday is 0. */
export const firstWeekday = (locale: string): number => {
  const region = new Intl.Locale(locale).maximize().region ?? "";
  return Array.contains(sunday, region) ? 0 : Array.contains(saturday, region) ? 6 : region === "MV" ? 5 : 1;
};
