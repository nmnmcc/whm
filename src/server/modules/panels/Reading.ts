/** What panels write in texts that may also hold nothing, or something that people typed there by hand. */
import { Option, Schema } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import { Email, HostName } from "#domain/Text";

/** Reads a text as something, and gives nothing if it is none. */
const reading = <A>(schema: Schema.Codec<A, string>) => {
  const read = Schema.decodeOption(schema);
  return (text: string): A | null => Option.getOrNull(read(text));
};

export const hostIn = reading(HostName);
export const emailIn = reading(Email);
export const dayIn = reading(CalendarDate);
