/** Looking for the words of a question in long texts. */
import { type AnyColumn, type SQL, sql } from "drizzle-orm";
import { Array, Number, Option, Order, pipe, String } from "effect";

import { Language } from "#domain/Language";
import type { Translated } from "#domain/Translated";
import { normalized } from "#domain/Unicode";

/** A text in the form in which texts are compared: without case, accents of letters, and differences of width. */
export const folded = (text: string): string =>
  pipe(text, normalized("NFKD"), String.replace(/[\u0300-\u036F]/g, ""), normalized("NFKC"), String.toUpperCase);

const inEvery = (text: Translated) =>
  Array.flatMap(Language.literals, (language) => Array.fromNullishOr(text[language]));

/** A title, tags and a text as a search compares them, in every language. What counts most when it is found comes first. */
export const searchableOf = ({
  body,
  tags = [],
  title,
}: {
  readonly title: Translated;
  readonly tags?: ReadonlyArray<string>;
  readonly body: Translated;
}): string => folded(Array.join([...inEvery(title), ...tags, ...inEvery(body)], "\n"));

/** Finds words in every language, also in those that write without spaces. */
const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });

const mostWords = 20;

/** The words that someone looks for, the longest first. */
export const wordsOf = (wanted: string): ReadonlyArray<string> =>
  pipe(
    Array.fromIterable(segmenter.segment(pipe(wanted, folded, String.replace(/['’]/g, " ")))),
    Array.filter(({ isWordLike }) => isWordLike === true),
    Array.map(({ segment }) => segment),
    Array.dedupe,
    Array.sortWith(String.length, Order.flip(Order.Number)),
    Array.take(mostWords),
  );

interface Match {
  readonly where: SQL;
  readonly orderBy: ReadonlyArray<SQL>;
}

/**
 * How to find in a column of folded texts what someone looks for, if there
 * is a word in it. A text is found if it has at least half of it, measured
 * in letters, so that the small words of a question need not be in the
 * answer. Texts that have more of it come first, and then those that have it
 * nearer to their beginning.
 */
export const matching = (column: AnyColumn, wanted: string): Option.Option<Match> =>
  Option.map(Option.liftPredicate(wordsOf(wanted), Array.isReadonlyArrayNonEmpty), (words) => {
    const sumOf = (term: (word: string) => SQL) => sql.join(Array.map(words, term), sql` + `);
    const total = Number.sumAll(Array.map(words, String.length));
    const score = sumOf((word) => sql`case when strpos(${column}, ${word}) > 0 then ${word.length}::int else 0 end`);
    return {
      where: sql`(${score}) * 2 >= ${total}::int`,
      orderBy: [sql`(${score}) desc`, sumOf((word) => sql`strpos(${column}, ${word})`)],
    };
  });
