/** Why something was refused, in the words of a language, and with what another system said if it was the one. */
import type { Refused } from "#domain/Errors";

import type { Messages } from "./Messages.ts";

export const refusalText = ({ detail, rule }: Refused, { rule: rules }: Pick<Messages, "rule">): string =>
  detail === undefined ? rules[rule] : `${rules[rule]} (${detail})`;
