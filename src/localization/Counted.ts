/** How many there are of something, in the words of the reader. */
import type { Messages } from "./Messages.ts";
import type { Words } from "./Words.ts";

type Wording = Pick<Words<Pick<Messages, "document">>, "format" | "messages">;

/** The name alone if there is one of it, and with the number before or after it if there are more. */
export const counted = ({ format, messages }: Wording, name: string, quantity: number): string =>
  quantity === 1 ? name : messages.document.times(format.number(quantity), name);
