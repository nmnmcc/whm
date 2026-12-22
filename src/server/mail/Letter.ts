/** Makes a mail of a template: a plain text, and simple HTML that says the same. */
import { Array, Function, Option, Order, pipe, Predicate, Record, Redacted, String } from "effect";

import { addressesIn } from "#domain/Links";
import { type Draft, kinds, type Purpose } from "#domain/Message";
import type { Settings } from "#domain/Settings";
import { taggedNumber, ticketTag } from "#domain/Support";
import type { Keyed, List, lists, Rendition, Variable } from "#domain/Templates";

import { escaped } from "../Markup.ts";
import { companyLines } from "../Places.ts";
import type { Wording } from "../Wording.ts";
import { framed, lookOf } from "./Frame.ts";
import { Passage } from "./Passage.ts";
import { borderOf } from "./Quoted.ts";
import { fill, type Texts } from "./Template.ts";

/** What is said for a variable. The log does not repeat what is `Redacted`. */
export type Fact = string | Redacted.Redacted | Passage;
/** What is said for some variables, for lists what each of their entries says, and for custom fields what each says. */
type Told<A> = Readonly<Record<string, A | ReadonlyArray<Readonly<Record<string, A>>> | Readonly<Record<string, A>>>>;
export type Facts = Told<Fact>;

/** What is said for some variables: a fact for each, for a list those of every entry, for fields those by their keys. */
export type FactsFor<Name extends Variable> = {
  readonly [Each in Name]: Each extends List
    ? ReadonlyArray<{ readonly [Part in (typeof lists)[Each][number]]: Fact }>
    : Each extends Keyed
      ? Readonly<Record<string, Fact>>
      : Fact;
};

const isFact = (told: Facts[string]): told is Fact =>
  Predicate.isString(told) || Redacted.isRedacted(told) || told instanceof Passage;
const textOf = (fact: Fact): string => {
  if (Redacted.isRedacted(fact)) return Redacted.value(fact);
  return Predicate.isString(fact) ? fact : fact.text;
};

/** What others read in place of a secret. */
export const hidden = (fact: Fact): Fact => (Redacted.isRedacted(fact) ? "••••••••" : fact);

/** A list has an entry after another, and fields have a text by each key. */
const isList = <A>(told: ReadonlyArray<A> | Readonly<Record<string, unknown>>): told is ReadonlyArray<A> =>
  Array.isArray(told);

const each = <A>(facts: Facts, say: (fact: Fact) => A): Told<A> =>
  Record.map(facts, (told) => {
    if (isFact(told)) return say(told);
    return isList(told) ? Array.map(told, Record.map(say)) : Record.map(told, say);
  });

/** The same facts for somebody else, without what only the reader may know. */
export const concealed = (facts: Facts): Facts => each(facts, hidden);

/** What stands for a passage until its HTML is put there. No text has this character, as PostgreSQL does not take it. */
const placeOf = (name: string): string => `\u0000${name}\u0000`;

/** The addresses to which the facts lead. */
const linksIn = ({ link, ...texts }: Texts): ReadonlyArray<string> => [
  ...(Predicate.isString(link) && String.startsWith("http")(link) ? [link] : []),
  // What customers filled in never becomes a link.
  ...Array.flatMap(Record.values(texts), (told) =>
    !Predicate.isString(told) && isList(told) ? Array.flatMap(told, (entry) => linksIn(entry)) : [],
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
 * the name of an account. A passage that is a paragraph of its own is shown as
 * it is drawn, and within another one as it was written.
 */
const toHtml = (
  text: string,
  addresses: ReadonlyArray<string>,
  passages: Readonly<Record<string, Passage>> = {},
): string => {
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
  const all = Record.toEntries(passages);
  const inWords = (paragraph: string): string =>
    Array.reduce(all, paragraph, (rest, [name, passage]) =>
      Array.join(String.split(rest, placeOf(name)), passage.text),
    );
  return pipe(
    String.split(text, "\n\n"),
    Array.map((paragraph) =>
      Option.match(
        Array.findFirst(all, ([name]) => paragraph === placeOf(name)),
        {
          onNone: () => `<p>${String.replaceAll("\n", "<br>")(linked(escaped(inWords(paragraph))))}</p>`,
          onSome: ([, { html }]) => html,
        },
      ),
    ),
    Array.join("\n"),
  );
};

/** What is below every mail to customers: who sends it, and what else the operator wants there. */
const footerOf = (
  { companyAddress, companyName, footerLinks, mailFooter }: Settings,
  { messages, translate }: Wording,
  unsubscribe: string | null,
): string =>
  pipe(
    [
      Array.join([companyName, ...companyLines({ companyAddress })], "\n"),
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
  const texts = each(all, textOf);
  const passages = Record.filter(all, (told) => told instanceof Passage);
  const places = Record.map(passages, (_, name) => placeOf(name));
  const written = write(draft, texts);
  const logged = write(
    draft,
    each(all, (fact) => textOf(hidden(fact))),
  );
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
          content: toHtml(write(draft, { ...texts, ...places }).body, links, passages),
          footer: toHtml(footer, addressesIn(footer)),
        },
        language,
        lookOf(settings, url),
      ),
    },
  };
};
