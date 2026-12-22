/**
 * What someone has written in an answer by mail, without what their program
 * quotes below it. Mails about tickets begin with a line for that, above
 * which the answer is to stand.
 */
import { Array, Option, pipe, Predicate, Record, String } from "effect";

import { catalogs } from "#localization/Catalogs";

const inWords = (line: string): string => String.trim(String.replaceAll(/[\s>|*-]+/g, " ")(line));

/** Whoever answers may have got the mail in another language than the one they write in. */
const borders = Array.map(Record.values(catalogs), ({ mail }) => inWords(mail.border));

/** The line above which people answer. */
export const borderOf = (text: string): string => `----- ${text} -----`;

/**
 * Begins what only a list of mails shows, which programs repeat above that line
 * when they make a text of the mail. No keyboard writes this.
 */
export const previewMark = "\u200c\u034f";

const isBorder = (line: string): boolean =>
  Array.contains(borders, inWords(line)) || String.includes(previewMark)(line);
const isQuoted = (line: string): boolean => /^\s*>/.test(line);
/** Such as the rule of Outlook, or its "Original Message". A blank line is one, too. */
const isRule = (line: string): boolean => {
  const text = String.trim(line);
  return (
    text === "" ||
    /^[-_*=]{4,}$/.test(text) ||
    (text.length > 4 && String.startsWith("--")(text) && String.endsWith("--")(text))
  );
};
/** One line of what Outlook repeats of the headers. Their names are in the language of whoever answers. */
const isHeader = (line: string): boolean => /^\s*\*?[\p{L}\p{M}][\p{L}\p{M}\s-]{0,24}\*?\s?[:：]\*?\s*\S/u.test(line);

/** How many lines there are up to the last one of some kind. */
const upTo = (lines: ReadonlyArray<string>, isMeant: (line: string) => boolean): number =>
  Option.match(Array.findLastIndex(lines, isMeant), { onNone: () => 0, onSome: (last) => last + 1 });

const ended = (lines: ReadonlyArray<string>): ReadonlyArray<string> =>
  Array.take(
    lines,
    upTo(lines, (line) => !isRule(line) && !isQuoted(line)),
  );

/** In how many lines a program says at most who wrote what it quotes. */
const longestIntroduction = 3;

/**
 * Leaves out how a program introduces what it quotes, such as "On Monday, Acme
 * wrote:". Only a few lines that name the sender of the mail are taken for it,
 * so that nothing is lost that someone has written.
 */
const withoutIntroduction = (lines: ReadonlyArray<string>, senders: ReadonlyArray<string>): ReadonlyArray<string> => {
  const own = ended(lines);
  const isAboutUs = (text: string) => Array.some(senders, (sender) => String.includes(sender)(text));
  const [before, headers] = Array.splitAt(own, upTo(own, Predicate.not(isHeader)));
  if (headers.length > 1 && isAboutUs(Array.join(headers, "\n"))) return ended(before);
  if (!/[:：]\s*$/u.test(Array.join(Array.takeRight(own, 1), ""))) return own;
  return pipe(
    Array.range(1, longestIntroduction),
    Array.findFirst((count) => isAboutUs(Array.join(Array.takeRight(own, count), " "))),
    Option.match({ onNone: () => own, onSome: (count) => ended(Array.dropRight(own, count)) }),
  );
};

const inText = (lines: ReadonlyArray<string>): Option.Option<string> =>
  Option.liftPredicate(String.trim(Array.join(lines, "\n")), String.isNonEmpty);

/**
 * The part of a text that answers a mail of wsctl. There is none if somebody
 * has only sent the mail back. The senders are the names and addresses by
 * which programs may call whoever wrote the mail.
 */
export const answerIn = (text: string, senders: ReadonlyArray<string>): Option.Option<string> => {
  const lines = String.split(text, "\n");
  return Option.match(Array.findFirstIndex(lines, isBorder), {
    onNone: () => inText(lines),
    onSome: (border) =>
      Option.orElse(inText(withoutIntroduction(Array.take(lines, border), senders)), () =>
        // Some write below what they quote, or within it. It can be told apart if the lines of others have a sign.
        Option.exists(Array.get(lines, border), isQuoted)
          ? inText(Array.filter(Array.drop(lines, border), (line) => !isQuoted(line)))
          : Option.none(),
      ),
  });
};

const forwards = /^\s*(?:fwd?|wg|tr|enc|rv|vb|転送|转发|轉寄|轉發)\s?[:：]/iu;

/** Whether a mail passes another one on, so that what is quoted is what it is about. */
export const isForward = (subject: string): boolean => forwards.test(subject);
