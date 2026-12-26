/** Makes a mail of a template: a plain text, and simple HTML that says the same. */
import { Array, Function, Option, Order, pipe, Predicate, Record, Schema, String } from "effect";

import { addressesIn } from "#domain/Links";
import { titled } from "#domain/MailText";
import { type Draft, kinds, type Purpose } from "#domain/Message";
import type { Settings } from "#domain/Settings";
import { taggedNumber, ticketTag } from "#domain/Support";
import { actionOf, type FootPage, pages, type Rendition, TemplateName } from "#domain/Templates";

import { escaped } from "../Markup.ts";
import { companyLines } from "../Places.ts";
import type { Wording } from "../Wording.ts";
import { concealed, each, type Facts, isAddress, isList, textOf } from "./Facts.ts";
import { button, codeOf, costsOf, framed, lookOf, saidOf, valuesOf } from "./Frame.ts";
import { Block, layoutOf, previewOf, type Written } from "./Layout.ts";
import { borderOf } from "./Quoted.ts";
import { fillBoth, fillLine, type Texts } from "./Template.ts";

/** The addresses to which the facts lead. What customers filled in never becomes a link. */
const linksIn = (texts: Texts): ReadonlyArray<string> => [
  ...Array.filter(
    Array.filter(
      Array.map(pages, (name) => texts[name]),
      Predicate.isString,
    ),
    isAddress,
  ),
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

/** What is below every mail to customers: who sends it, what else the operator wants there, and where to go. */
const footerOf = (
  { companyAddress, companyName, footerLinks, mailFooter }: Settings,
  { messages, translate }: Wording,
  foot: Words["foot"],
) => {
  const company = Array.join([companyName, ...companyLines({ companyAddress })], " · ");
  const own = translate(mailFooter);
  const links = [
    ...Array.map(footerLinks, ({ label, url }) => ({ label: translate(label), address: url.href })),
    ...Array.map(foot, ({ page, what }) => ({ label: messages.mail.foot[what], address: page.href })),
  ];
  return {
    text: pipe(
      [
        company,
        own,
        Array.join(
          Array.map(links, ({ address, label }) => messages.mail.item(label, address)),
          "\n",
        ),
      ],
      Array.filter(String.isNonEmpty),
      Array.join("\n\n"),
    ),
    html: pipe(
      [
        toHtml(company, []),
        toHtml(own, addressesIn(own)),
        Array.isReadonlyArrayEmpty(links)
          ? ""
          : `<p>${Array.join(
              Array.map(links, ({ address, label }) => `<a href="${escaped(address)}">${escaped(label)}</a>`),
              " &nbsp; ",
            )}</p>`,
      ],
      Array.filter(String.isNonEmpty),
      Array.join("\n"),
    ),
  };
};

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
  /** The pages below it. */
  readonly foot: ReadonlyArray<{ readonly what: FootPage; readonly page: URL }>;
}

const isMessage = Schema.is(TemplateName);

const signing = "{{signature}}";

/** What the operator wants at the end of the mails of wsctl, wherever they do not say it themselves. */
const signed = (body: string, signature: string): string =>
  signature === "" || String.includes(signing)(body) ? body : `${body}\n\n${signing}`;

/** Writes a mail: as its reader gets it, and as the log keeps it. */
export const compose = (
  { purpose, draft, facts, foot, isAnswerable, reader, ticket }: Words,
  wording: Wording,
  settings: Settings,
  /** Where the installation is, from which mails get the logo. */
  url: URL,
): {
  readonly rendition: Rendition;
  readonly record: Pick<Rendition, "subject" | "text">;
  /** All that it could say. */
  readonly facts: Facts;
} => {
  const { language, messages, translate } = wording;
  const signature = translate(settings.mailSignature);
  const all: Facts = {
    ...facts,
    name: reader ?? "",
    greeting: messages.mail.greeting(reader),
    company: settings.companyName,
    signature: signature === "" ? messages.mail.signature(settings.companyName) : signature,
  };
  const isForStaff = kinds[purpose] === "staff";
  const own = titled(draft.body);
  // What wsctl says is a record with its subject above it. Who writes a letter decides on its beginning and its end.
  const template = isMessage(purpose)
    ? { subject: own.title ?? draft.subject, body: isForStaff ? own.body : signed(own.body, signature) }
    : { subject: own.title ?? "", body: own.body };
  const texts = each(all, textOf);
  const { body, subject: title } = fillBoth(template, texts);
  const open = concealed(all);
  const openTexts = each(open, textOf);
  const logged = fillBoth(template, openTexts);
  const subject = withTag(fillLine(draft.subject, texts), ticket);
  const header = isForStaff ? "" : translate(settings.mailHeader);
  const footer = isForStaff ? { text: "", html: "" } : footerOf(settings, wording, foot);
  const links = [...addressesIn(template.body), ...addressesIn(signature), ...linksIn(texts)];
  const border = isAnswerable ? borderOf(messages.mail.border) : "";
  const text = Array.join(Array.filter([border, header, title, body], String.isNonEmpty), "\n\n");
  // On the screen of a locked telephone, everyone reads the preview.
  const preview = previewOf(template, open, logged.subject);
  const look = lookOf(settings, url);
  const label = Option.map(actionOf(purpose), (action) => messages.mail.action[action]);
  const written = ({ html, text: words }: Written) => html ?? toHtml(words, links);
  const drawn = Block.$match({
    Words: ({ text: words }) => toHtml(words, links),
    Passage: written,
    Said: ({ by, message }) => saidOf(by, written(message), look),
    Code: ({ text: code }) => codeOf(code, look),
    Costs: ({ rows, total }) => costsOf(rows, total, look),
    Values: ({ rows }) =>
      valuesOf(
        // A copy says nothing in place of a way that is only for the reader.
        Array.map(rows, (row) => (row.look === "page" && !isAddress(row.value) ? { ...row, look: "plain" } : row)),
        messages.mail.action.open,
        look,
      ),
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
    facts: all,
    record: {
      subject: withTag(fillLine(draft.subject, openTexts), ticket),
      // The log has the subject beside the text.
      text: own.title === null ? logged.body : `${logged.subject}\n\n${logged.body}`,
    },
    rendition: {
      subject,
      preview,
      // Programs know by this line where the mail itself ends.
      text: footer.text === "" ? `${text}\n` : `${text}\n\n-- \n${footer.text}\n`,
      html: framed(
        {
          subject,
          preview,
          title,
          kind: messages.vocabulary.mailKind[kinds[purpose]],
          border: toHtml(border, []),
          header: toHtml(header, addressesIn(header)),
          content: Array.join(Array.map(layoutOf(template, all), drawn), "\n"),
          footer: footer.html,
        },
        language,
        look,
      ),
    },
  };
};
