/** Makes a mail of a template: a plain text, and simple HTML that says the same. */
import { Array, Function, Option, Order, pipe, Predicate, Record, String } from "effect";

import { addressesIn } from "#domain/Links";
import { type Draft, kinds, type Purpose } from "#domain/Message";
import type { Settings } from "#domain/Settings";
import { taggedNumber, ticketTag } from "#domain/Support";
import { actionOf, type Ending, type Rendition } from "#domain/Templates";

import { escaped } from "../Markup.ts";
import { companyLines } from "../Places.ts";
import type { Wording } from "../Wording.ts";
import { concealed, each, type Facts, isList, textOf } from "./Facts.ts";
import { button, framed, lookOf, tableOf } from "./Frame.ts";
import { Block, layoutOf, previewOf } from "./Layout.ts";
import { borderOf } from "./Quoted.ts";
import { fillBoth, type Texts } from "./Template.ts";

/** What an address looks like. A copy of a mail has none where only its reader may go. */
export const isAddress = String.startsWith("http");

/** The addresses to which the facts lead. */
const linksIn = ({ link, ...texts }: Texts): ReadonlyArray<string> => [
  ...(Predicate.isString(link) && isAddress(link) ? [link] : []),
  // What customers filled in never becomes a link.
  ...Array.flatMap(Record.values(texts), (told) =>
    !Predicate.isString(told) && isList(told) ? Array.flatMap(told, (entry) => linksIn(entry)) : [],
  ),
];

/**
 * Makes paragraphs of a text in which nothing is markup. Only the given
 * addresses become links, so that nobody gets one of their own into a mail by
 * the name of an account.
 */
const toHtml = (text: string, addresses: ReadonlyArray<string>): string => {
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
    String.replaceAll(/\r\n?/g, "\n")(text),
    String.split(/\n{2,}/),
    Array.filter(String.isNonEmpty),
    Array.map((paragraph) => `<p>${String.replaceAll("\n", "<br>")(linked(escaped(paragraph)))}</p>`),
    Array.join("\n"),
  );
};

/** What is below every mail to customers: who sends it, and what else the operator wants there. */
const footerOf = (
  { companyAddress, companyName, footerLinks, mailFooter }: Settings,
  { messages, translate }: Wording,
  ending: Words["ending"],
): string =>
  pipe(
    [
      Array.join([companyName, ...companyLines({ companyAddress })], "\n"),
      translate(mailFooter),
      Array.join(
        Array.map(footerLinks, ({ label, url }) => messages.mail.item(translate(label), url.href)),
        "\n",
      ),
      ending === null ? "" : `${messages.mail.ending[ending.why]}\n${ending.page.href}`,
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
  /** Where the reader says that they want no more of these, and why they get them. */
  readonly ending: { readonly why: Ending; readonly page: URL } | null;
}

/** Writes a mail: as its reader gets it, and as the log keeps it. */
export const compose = (
  { purpose, draft, facts, ending, isAnswerable, reader, ticket }: Words,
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
  const written = fillBoth(draft, texts);
  const open = concealed(all);
  const logged = fillBoth(draft, each(open, textOf));
  const subject = withTag(written.subject, ticket);
  const isForStaff = kinds[purpose] === "staff";
  const header = isForStaff ? "" : translate(settings.mailHeader);
  const footer = isForStaff ? "" : footerOf(settings, wording, ending);
  const links = [...addressesIn(draft.body), ...addressesIn(signature), ...linksIn(texts)];
  const border = isAnswerable ? borderOf(messages.mail.border) : "";
  const above = Array.filter([border, header], String.isNonEmpty);
  const text = Array.join([...above, written.body], "\n\n");
  // On the screen of a locked telephone, everyone reads the preview.
  const preview = previewOf(draft, open);
  const look = lookOf(settings, url);
  const label = Option.map(actionOf(purpose), (action) => messages.mail.action[action]);
  const drawn = Block.$match({
    Words: ({ text: words }) => toHtml(words, links),
    Passage: ({ html }) => html,
    Table: ({ kind, rows }) => tableOf(kind, rows, look),
    Action: ({ text: address }) =>
      Option.match(
        Option.filter(label, () => isAddress(address)),
        {
          onNone: () => toHtml(address, links),
          onSome: (says) => button(address, says, look),
        },
      ),
  });
  return {
    record: { subject: withTag(logged.subject, ticket), text: logged.body },
    rendition: {
      subject,
      preview,
      // Programs know by this line where the mail itself ends.
      text: footer === "" ? `${text}\n` : `${text}\n\n-- \n${footer}\n`,
      html: framed(
        {
          subject,
          preview,
          border: toHtml(border, []),
          header: toHtml(header, addressesIn(header)),
          content: Array.join(Array.map(layoutOf(draft, all), drawn), "\n"),
          footer: toHtml(footer, addressesIn(footer)),
        },
        language,
        look,
      ),
    },
  };
};
