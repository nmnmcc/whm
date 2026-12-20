/** The addresses of pages in a text of the operator, which are links in a mail. */
import { Array, String } from "effect";

/** An address does not reach to the full stop of its sentence, or to the bracket around it. */
const address = /https?:\/\/[\w\-.~:/?#@!$&()*+,;=%]*[\w/=&#-]/g;

export const addressesIn = (text: string): ReadonlyArray<string> =>
  Array.map(Array.fromIterable(String.matchAll(address)(text)), ([url]) => url);
