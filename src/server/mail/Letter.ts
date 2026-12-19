/** Makes a mail of a template: a plain text, and simple HTML that says the same. */
import { Array, Option, Order, pipe, Record, Redacted, String } from "effect";

import { type Draft, kinds, type MessageName } from "#domain/Message";
import type { Settings } from "#domain/Settings";
import { taggedNumber, ticketTag } from "#domain/Support";
import type { Rendition } from "#domain/Templates";

import type { Wording } from "../Wording.ts";
import { fill, type Texts } from "./Template.ts";

/** What is said for a variable. The log does not repeat what is `Redacted`. */
export type Fact = string | Redacted.Redacted;
export type Facts = Readonly<Record<string, Fact>>;

const reveal = (fact: Fact): string => (Redacted.isRedacted(fact) ? Redacted.value(fact) : fact);
const conceal = (fact: Fact): string => (Redacted.isRedacted(fact) ? "••••••••" : fact);

const write = ({ subject, body }: Draft, texts: Texts) => ({
  subject: pipe(fill(subject, texts), String.replaceAll(/\s+/g, " "), String.trim),
  // Something that is not said leaves its empty lines behind.
  body: pipe(fill(body, texts), String.replaceAll(/\r\n?/g, "\n"), String.replaceAll(/\n{3,}/g, "\n\n"), String.trim),
});

const escape = (text: string): string =>
  pipe(
    text,
    String.replaceAll("&", "&amp;"),
    String.replaceAll("<", "&lt;"),
    String.replaceAll(">", "&gt;"),
    String.replaceAll('"', "&quot;"),
    String.replaceAll("'", "&#39;"),
  );

/** The addresses of pages in a text that the operator wrote. */
const addressesIn = (text: string): ReadonlyArray<string> =>
  Array.map(
    Array.fromIterable(String.matchAll(/https?:\/\/[\w\-.~:/?#@!$&()*+,;=%]*[\w/=&#-]/g)(text)),
    ([url]) => url,
  );

/**
 * Makes paragraphs of a text in which nothing is markup. Only the given
 * addresses become links, so that nobody gets one of their own into a mail by
 * the name of an account.
 */
const toHtml = (text: string, addresses: ReadonlyArray<string>): string => {
  const longestFirst = Array.sort(
    Array.map(addresses, escape),
    Order.mapInput(Order.flip(Order.Number), (address: string) => address.length),
  );
  const linked = Array.isArrayNonEmpty(longestFirst)
    ? String.replaceAll(
        new RegExp(
          Array.join(
            Array.map(longestFirst, (address) => RegExp.escape(address)),
            "|",
          ),
          "g",
        ),
        '<a href="$&">$&</a>',
      )
    : (escaped: string) => escaped;
  return pipe(
    String.split(escape(text), "\n\n"),
    Array.map((paragraph) => `<p>${String.replaceAll("\n", "<br>")(linked(paragraph))}</p>`),
    Array.join("\n"),
  );
};

/** What is below every mail to customers: who sends it, and the links that the operator wants there. */
const footerOf = (
  { companyName, companyAddress, footerLinks }: Settings,
  { messages, translate }: Wording,
  unsubscribe: string | null,
): string =>
  pipe(
    [
      Array.join([companyName, ...Array.filter([companyAddress], String.isNonEmpty)], "\n"),
      Array.join(
        Array.map(footerLinks, ({ label, url }) => messages.mail.item(translate(label), url.href)),
        "\n",
      ),
      unsubscribe === null ? "" : `${messages.mail.unsubscribe}\n${unsubscribe}`,
    ],
    Array.filter(String.isNonEmpty),
    Array.join("\n\n"),
  );

/** A mail about a ticket has its number in front, unless the template has put it there. */
const withTag = (subject: string, number: string | undefined): string =>
  number === undefined || Option.contains(taggedNumber(subject), number) ? subject : `${ticketTag(number)} ${subject}`;

export interface Words {
  readonly message: MessageName;
  readonly draft: Draft;
  readonly facts: Facts;
  /** The name of the reader, if it is known. */
  readonly reader: string | null;
  /** The number of the ticket that it is about. */
  readonly ticket: string | undefined;
  /** Where the reader says that they want no more of these. */
  readonly unsubscribe: string | null;
}

/** Writes a mail: as its reader gets it, and as the log keeps it. */
export const compose = (
  { message, draft, facts, reader, ticket, unsubscribe }: Words,
  wording: Wording,
  settings: Settings,
): { readonly rendition: Rendition; readonly record: Pick<Rendition, "subject" | "text"> } => {
  const { language, messages } = wording;
  const all: Facts = {
    ...facts,
    name: reader ?? "",
    greeting: messages.mail.greeting(reader),
    company: settings.companyName,
    signature: messages.mail.signature(settings.companyName),
  };
  const texts = Record.map(all, reveal);
  const written = write(draft, texts);
  const concealed = write(draft, Record.map(all, conceal));
  const subject = withTag(written.subject, ticket);
  const footer = kinds[message] === "staff" ? "" : footerOf(settings, wording, unsubscribe);
  const link = texts["link"] ?? "";
  const links = [...addressesIn(draft.body), ...(link === "" ? [] : [link])];
  const below =
    footer === ""
      ? ""
      : `<div style="color: #666; font-size: 0.85em">\n${toHtml(footer, addressesIn(footer))}\n</div>\n`;
  return {
    record: { subject: withTag(concealed.subject, ticket), text: concealed.body },
    rendition: {
      subject,
      // Programs know by this line where the mail itself ends.
      text: footer === "" ? `${written.body}\n` : `${written.body}\n\n-- \n${footer}\n`,
      html: `<!doctype html>
<html lang="${language}">
<head><meta charset="utf-8"><title>${escape(subject)}</title></head>
<body style="font-family: sans-serif; line-height: 1.5">
<div style="max-width: 40em">
${toHtml(written.body, links)}
${below}</div>
</body>
</html>
`,
    },
  };
};
