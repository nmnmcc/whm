/** In which languages something is written, as a small box for each of them. */
import { Array, Option, pipe } from "effect";
import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";
import { endonyms, Language, monograms } from "#domain/Language";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

type Standing = "has" | "outdated" | "missing";

/** A language as a small box, which looks as its text stands. */
const LanguageBox = <M>(h: Html.H<M>, language: Language, standing: Standing) =>
  h.span.class("language-box", `language-box-${standing}`).children(monograms[language]);

const standingNames = ({ catalog: { translations } }: StaffTexts): Readonly<Record<Standing, string>> => ({
  has: translations.state.current,
  outdated: translations.state.outdated,
  missing: translations.state.missing,
});

/** In which languages something is, and where the original says something else by now. */
export const LanguageBoxes = <M>(
  h: Html.H<M>,
  texts: StaffTexts,
  languages: ReadonlyArray<{ readonly language: Language; readonly isOutdated: boolean }>,
) => {
  const names = standingNames(texts);
  return h.ul.class("language-boxes").children(
    ...Array.map(Language.literals, (language) => {
      const standing = pipe(
        Array.findFirst(languages, (one) => one.language === language),
        Option.match({
          onNone: () => "missing" as const,
          onSome: ({ isOutdated }) => (isOutdated ? "outdated" : "has"),
        }),
      );
      const said = `${endonyms[language]}: ${names[standing]}`;
      return h.li
        .key(language)
        .attr("title", said)
        .children(
          LanguageBox(h, language, standing).attr("aria-hidden", "true"),
          h.span.class("unseen").children(said),
        );
    }),
  );
};

/** What the boxes above it mean. */
export const LanguageKey = <M>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  standings: ReadonlyArray<Standing>,
) => {
  const names = standingNames(texts);
  return h.ul
    .class("language-key")
    .attr("aria-hidden", "true")
    .children(
      ...Array.map(standings, (standing) =>
        h.li.key(standing).children(LanguageBox(h, words.house, standing), names[standing]),
      ),
    );
};
