/** Makes a mail of a template: a plain text, and simple HTML that says the same. */
import { Array, Function, Option, Order, pipe, Predicate, Record, Redacted, String } from "effect";

import { addressesIn } from "#domain/Links";
import { type Draft, kinds, type Purpose } from "#domain/Message";
import type { Settings } from "#domain/Settings";
import { taggedNumber, ticketTag } from "#domain/Support";
import type { List, lists, Rendition, Variable } from "#domain/Templates";

import { escaped } from "../Markup.ts";
import type { Wording } from "../Wording.ts";
import { framed, lookOf } from "./Frame.ts";
import { borderOf } from "./Quoted.ts";
import { fill, type Texts } from "./Template.ts";

/** What is said for a variable. The log does not repeat what is `Redacted`. */
export type Fact = string | Redacted.Redacted;
export type Facts = Readonly<Record<string, Fact | ReadonlyArray<Readonly<Record<string, Fact>>>>>;

/** What is said for some variables: a fact for each, or for a list those of every entry. */
export type FactsFor<Name extends Variable> = {
  readonly [Each in Name]: Each extends List
    ? ReadonlyArray<{ readonly [Part in (typeof lists)[Each][number]]: Fact }>
    : Fact;
};

const reveal = (fact: Fact): string => (Redacted.isRedacted(fact) ? Redacted.value(fact) : fact);
const conceal = (fact: Fact): string => (Redacted.isRedacted(fact) ? "••••••••" : fact);

const textsOf = (facts: Facts, say: (fact: Fact) => string): Texts =>
  Record.map(facts, (told) =>
    Predicate.isString(told) || Redacted.isRedacted(told) ? say(told) : Array.map(told, Record.map(say)),
  );

/** The same facts for somebody else, without what only the reader may know. */
export const concealed = (facts: Facts): Facts => textsOf(facts, conceal);

/** The addresses to which the facts lead. */
const linksIn = ({ link, ...texts }: Texts): ReadonlyArray<string> => [
  ...(Predicate.isString(link) && String.startsWith("http")(link) ? [link] : []),
  ...Array.flatMap(Record.values(texts), (told) =>
    Predicate.isString(told) ? [] : Array.flatMap(told, (entry) => linksIn(entry)),
  ),
];

const write = ({ subject, body }: Draft, texts: Texts) => ({
  subject: pipe(fill(subject, texts), String.replaceAll(/\s+/g, " "), String.trim),
  // Something that is not said leaves its empty lines behind.
  body: pipe(fill(body, texts), String.replaceAll(/\r\n?/g, "\n"), String.replaceAll(/\n{3,}/g, "\n\n"), String.trim),
});

/**
 * Makes paragraphs of a text in which nothing is markup. Only the given
 * addresses become links, so that nobody gets one of their own into a mail by
 * the name of an account.
 */
const toHtml = (text: string, addresses: ReadonlyArray<string>): string => {
  if (text === "") return "";
  const longestFirst = Array.sort(
    Array.map(addresses, escaped),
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
    : Function.identity<string>;
  return pipe(
    String.split(escaped(text), "\n\n"),
    Array.map((paragraph) => `<p>${String.replaceAll("\n", "<br>")(linked(paragraph))}</p>`),
    Array.join("\n"),
  );
};

/** What is below every mail to customers: who sends it, and what else the operator wants there. */
const footerOf = (
  { companyName, companyAddress, footerLinks, mailFooter }: Settings,
  { messages, translate }: Wording,
  unsubscribe: string | null,
): string =>
  pipe(
    [
      Array.join([companyName, ...Array.filter([companyAddress], String.isNonEmpty)], "\n"),
      translate(mailFooter),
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
  readonly purpose: Purpose;
  readonly draft: Draft;
  readonly facts: Facts;
  /** The name of the reader, if it is known. */
  readonly reader: string | null;
  /** The number of the ticket that it is about. */
  readonly ticket: string | undefined;
  /** Whether an answer by mail gets into the ticket. */
  readonly isAnswerable: boolean;
  /** Where the reader says that they want no more of these. */
  readonly unsubscribe: string | null;
}

/** Writes a mail: as its reader gets it, and as the log keeps it. */
export const compose = (
  { purpose, draft, facts, isAnswerable, reader, ticket, unsubscribe }: Words,
  wording: Wording,
  settings: Settings,
  /** Where the installation is, from which mails get the logo. */
  url: URL,
): { readonly rendition: Rendition; readonly record: Pick<Rendition, "subject" | "text"> } => {
  const { language, messages, translate } = wording;
  const signature = translate(settings.mailSignature);
  const all: Facts = {
    ...facts,
    name: reader ?? "",
    greeting: messages.mail.greeting(reader),
    company: settings.companyName,
    signature: signature === "" ? messages.mail.signature(settings.companyName) : signature,
  };
  const texts = textsOf(all, reveal);
  const written = write(draft, texts);
  const logged = write(draft, textsOf(all, conceal));
  const subject = withTag(written.subject, ticket);
  const isForStaff = kinds[purpose] === "staff";
  const header = isForStaff ? "" : translate(settings.mailHeader);
  const footer = isForStaff ? "" : footerOf(settings, wording, unsubscribe);
  const links = [...addressesIn(draft.body), ...addressesIn(signature), ...linksIn(texts)];
  const border = isAnswerable ? borderOf(messages.mail.border) : "";
  const above = Array.filter([border, header], String.isNonEmpty);
  const text = Array.join([...above, written.body], "\n\n");
  return {
    record: { subject: withTag(logged.subject, ticket), text: logged.body },
    rendition: {
      subject,
      // Programs know by this line where the mail itself ends.
      text: footer === "" ? `${text}\n` : `${text}\n\n-- \n${footer}\n`,
      html: framed(
        {
          subject,
          border: toHtml(border, []),
          header: toHtml(header, addressesIn(header)),
          content: toHtml(written.body, links),
          footer: toHtml(footer, addressesIn(footer)),
        },
        language,
        lookOf(settings, url),
      ),
    },
  };
};
