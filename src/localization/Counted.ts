/** What a line is for, in the words of its reader. */
import type { Period } from "#domain/Cycle";
import type { HostName } from "#domain/Text";

import type { Messages } from "./Messages.ts";
import type { Words } from "./Words.ts";

type Wording<Part extends keyof Messages> = Pick<Words<Pick<Messages, Part>>, "format" | "messages">;

/** The name alone if there is one of it, and with the number before or after it if there are more. */
export const counted = ({ format, messages }: Wording<"document">, name: string, quantity: number): string =>
  quantity === 1 ? name : messages.document.times(format.number(quantity), name);

/** A product, how many of it, and the domain it is for. */
export const named = (
  wording: Wording<"document" | "invoice">,
  name: string,
  { domain, quantity }: { readonly domain: HostName | null; readonly quantity: number },
): string => {
  const all = counted(wording, name, quantity);
  return domain === null ? all : wording.messages.invoice.named(all, wording.format.host(domain));
};

/** The same with the period that it is for, if there is one. */
export const during = ({ format, messages }: Wording<"invoice">, what: string, period: Period | undefined): string =>
  period === undefined ? what : messages.invoice.during(what, format.period(period));
