/** What services say that give no tokens, as OAuth 2 has it. */
import { Array, Option, Schema, String } from "effect";

import type { Answer } from "./Http.ts";
import { refused, unreachable } from "./ModuleError.ts";

const Denied = Schema.fromJsonString(
  Schema.Struct({ error: Schema.String, error_description: Schema.optionalKey(Schema.String) }),
);

/** The name of the reason and the words of the service, if an answer says no. With some it does so with a status that means yes. */
export const deniedBy = ({ text }: Answer) => Schema.decodeOption(Denied)(text);

/** What follows are numbers by which the service finds the request. */
const firstLine = (text: string): string =>
  String.takeLeft(Array.join(Array.take(String.split(text, /\r?\n/), 1), ""), 500);

/** An answer without tokens. What the service says about it is told to staff, and has none of them. */
export const denied = (answer: Answer) => {
  const { status } = answer;
  const detail = Option.match(deniedBy(answer), {
    onNone: () => `The service answered with status ${status}.`,
    onSome: ({ error, error_description }) => firstLine(error_description ?? error),
  });
  return status >= 500 || status === 429 ? unreachable(detail) : refused(detail);
};
