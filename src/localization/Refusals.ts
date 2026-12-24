/** Why something was not done, in the words of a language. */
import { DateTime, Match } from "effect";

import { type Denial, passwordPolicy, type Refused } from "#domain/Errors";
import { Halt, Trouble } from "#domain/Trouble";

import type { Format } from "./Format.ts";
import type { Messages } from "./Messages.ts";

/** With what another system said, if it was the one that refused. */
export const refusalText = (
  { detail, rule }: Pick<Refused, "detail" | "rule">,
  { rule: rules }: Pick<Messages, "rule">,
): string => (detail === undefined ? rules[rule] : `${rules[rule]} (${detail})`);

/** Why something that wsctl does by itself has not worked, below each other what a rule and another system say. */
export const troubleText = (trouble: Trouble, { mail, rule: rules }: Pick<Messages, "mail" | "rule">): string =>
  Trouble.match(trouble, {
    Rule: ({ detail, rule }) => (detail === null ? rules[rule] : `${rules[rule]}\n${detail}`),
    Elsewhere: ({ detail }) => detail,
    Fault: () => mail.fault,
  });

/** Why a campaign rests or did not begin. */
export const haltText = (
  halt: Halt,
  { format, messages }: { readonly format: Format; readonly messages: Pick<Messages, "mail" | "rule"> },
): string =>
  Halt.match(halt, {
    Failures: ({ detail, failed, of }) =>
      `${messages.mail.undelivered(format.number(failed), format.number(of))}\n${detail}`,
    Trouble: ({ trouble }) => troubleText(trouble, messages),
  });

interface Wording {
  readonly messages: Pick<Messages, "denial" | "rule">;
  readonly format: Pick<Format, "count" | "time">;
}

/** The first full minute that is not before a moment, as clocks show no seconds. */
const minuteOf = (moment: DateTime.Utc) => DateTime.startOf(DateTime.add(moment, { milliseconds: 59_999 }), "minute");

export const denialText = (denial: Denial, { format, messages }: Wording): string => {
  const { denial: texts } = messages;
  return Match.valueTags(denial, {
    Refused: ({ triesLeft, ...refused }) => {
      const text = refusalText(refused, messages);
      return triesLeft === undefined ? text : texts.triesLeft(text, format.count(triesLeft));
    },
    Reused: () => texts.reused,
    NotFound: () => texts.missing,
    Unauthorized: ({ why }) => texts.unauthorized[why],
    // The browser has solved the puzzle by itself, unless that failed or somebody closed the one of a service.
    Unproven: () => texts.unproven,
    // Somebody closed the dialog that asked for it.
    Unconfirmed: () => texts.unconfirmed,
    Forbidden: ({ why }) => texts.forbidden[why],
    TooMany: ({ policy, until }) =>
      (policy === passwordPolicy ? texts.locked : texts.tooMany)(format.time(minuteOf(until))),
  });
};
