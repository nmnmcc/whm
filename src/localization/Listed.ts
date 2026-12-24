/** Names in a sentence. Of many it only says how many there are. */
import type { Format } from "./Format.ts";

const most = 3;

export const listed = (format: Pick<Format, "list" | "number">, names: ReadonlyArray<string>): string =>
  names.length > most ? format.number(names.length) : format.list(names);
