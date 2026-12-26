/** A command that sends an event by hand, for whoever builds the program that listens. It has no signature, as nobody sees the secret again. */
import { Array, String } from "effect";

import type { ActivityId } from "#domain/Ids";

/** Text as a shell leaves it alone, whatever is in it: events have what strangers wrote. */
const quoted = (text: string): string => `'${String.replaceAll("'", `'\\''`)(text)}'`;

/** The body is the event as JSON. */
export const commandOf = (address: string, id: ActivityId, body: string): string =>
  Array.join(
    [
      "curl",
      "--header",
      quoted("content-type: application/json"),
      "--header",
      quoted(`webhook-id: ${id}`),
      "--data-raw",
      quoted(body),
      quoted(address),
    ],
    " ",
  );
