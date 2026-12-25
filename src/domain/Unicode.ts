/** One text for all the ways in which Unicode can write the same. */
import { flow, String } from "effect";

/**
 * A letter with more marks than Unicode lets a text have that is worked through piece by piece (UAX #15, Stream-Safe
 * Text Format). No language comes near it. The last two are marks only in the forms for compatibility.
 */
const crowded = /([\p{M}\uFF9E\uFF9F]{30})[\p{M}\uFF9E\uFF9F]+/gu;

/**
 * Writes a text in one of the forms of Unicode. The marks of a letter are put in order for that, which takes the square
 * of their number, so marks without end would keep a server busy for minutes. Those that are too many are left out.
 */
export const normalized = (form: "NFC" | "NFD" | "NFKC" | "NFKD"): ((text: string) => string) =>
  // oxlint-disable-next-line eslint/no-restricted-properties -- Here it is bounded.
  flow(String.replaceAll(crowded, "$1"), String.normalize(form));
