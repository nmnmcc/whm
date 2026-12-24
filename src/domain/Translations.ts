/** How far the texts of something have come in each language, by when each of them was changed. */
import { Array, DateTime, Option, Order, pipe, Record, Schema, Struct } from "effect";

import { Language } from "./Language.ts";
import type { Translated } from "./Translated.ts";

/**
 * The original is what the others are translated from. One of them is outdated if the original of any text was changed
 * after it, and incomplete if only some of the texts are there.
 */
export const TranslationState = Schema.Literals(["original", "current", "outdated", "incomplete", "missing"]);
export type TranslationState = typeof TranslationState.Type;

export const TranslationView = Schema.Struct({
  language: Language,
  state: TranslationState,
  /** When its texts were last changed. Without a time there are none, or nobody has published them yet. */
  changedAt: Schema.NullOr(Schema.DateTimeUtc),
  /** Who did that, unless it is no administrator any more. */
  admin: Schema.NullOr(Schema.String),
});
export type TranslationView = typeof TranslationView.Type;

/** The texts of something as they were from a time on, by what they are for. */
export interface Edition {
  readonly changedAt: DateTime.Utc | null;
  readonly admin: string | null;
  readonly texts: Readonly<Record<string, Translated>>;
}

const timeOf = ({ changedAt }: Pick<Edition, "changedAt">) =>
  changedAt === null ? -Infinity : DateTime.toEpochMillis(changedAt);
const byTime = Order.mapInput(Order.Number, timeOf);

/** The state of every language, from all that the texts have been, the oldest first. */
export const translationsOf = (
  editions: Array.NonEmptyReadonlyArray<Edition>,
  original: Language,
): ReadonlyArray<TranslationView> => {
  const names = Struct.keys(Array.lastNonEmpty(editions).texts);
  const textIn = (edition: Edition | undefined, name: string, language: Language) => edition?.texts[name]?.[language];

  /** When each text got the words that it has now, as far as it is there. */
  const written = (language: Language) =>
    pipe(
      names,
      Array.filter((name) => textIn(Array.lastNonEmpty(editions), name, language) !== undefined),
      Array.map((name) => ({
        name,
        edition: pipe(
          editions,
          Array.filter(
            (edition, index) =>
              index === 0 || textIn(edition, name, language) !== textIn(editions[index - 1], name, language),
          ),
          Array.last,
          Option.getOrElse(() => Array.headNonEmpty(editions)),
        ),
      })),
    );
  const wanted = written(original);

  return Array.map(Language.literals, (language): TranslationView => {
    const own = Record.fromIterableWith(written(language), ({ edition, name }) => [name, edition]);
    const has = Array.filter(wanted, ({ name }) => Record.has(own, name));
    const isLate = Array.some(has, ({ edition, name }) =>
      Option.exists(Record.get(own, name), (one) => timeOf(edition) > timeOf(one)),
    );
    const latest = Option.getOrUndefined(Array.last(Array.sort(Record.values(own), byTime)));
    return {
      language,
      state:
        language === original
          ? "original"
          : Record.isEmptyRecord(own)
            ? "missing"
            : isLate
              ? "outdated"
              : has.length < wanted.length
                ? "incomplete"
                : "current",
      changedAt: latest?.changedAt ?? null,
      admin: latest?.admin ?? null,
    };
  });
};
