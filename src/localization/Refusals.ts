/** Why something was not done, in the words of a language. */
import { DateTime, Match } from "effect";

import type { Denial, Refused } from "#domain/Errors";

import type { Format } from "./Format.ts";
import type { Messages } from "./Messages.ts";

/** With what another system said, if it was the one that refused. */
export const refusalText = ({ detail, rule }: Refused, { rule: rules }: Pick<Messages, "rule">): string =>
  detail === undefined ? rules[rule] : `${rules[rule]} (${detail})`;

interface Wording {
  readonly messages: Pick<Messages, "denial" | "rule">;
  readonly format: Pick<Format, "time">;
}

/** The first full minute that is not before a moment, as clocks show no seconds. */
const minuteOf = (moment: DateTime.Utc) => DateTime.startOf(DateTime.add(moment, { milliseconds: 59_999 }), "minute");

export const denialText = (denial: Denial, { format, messages }: Wording): string => {
  const { denial: texts } = messages;
  return Match.valueTags(denial, {
    Refused: (refused) => refusalText(refused, messages),
    Reused: () => texts.reused,
    NotFound: () => texts.missing,
    Unauthorized: () => texts.unauthorized,
    // The browser has solved the puzzle by itself, unless that failed or somebody closed the one of a service.
    Unproven: () => texts.unproven,
    // Somebody closed the dialog that asked for it.
    Unconfirmed: () => texts.unconfirmed,
    Forbidden: ({ why }) => texts.forbidden[why],
    TooMany: ({ until }) => texts.tooMany(format.time(minuteOf(until))),
  });
};
