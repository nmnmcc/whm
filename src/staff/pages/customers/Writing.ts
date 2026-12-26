/**
 * The text of a mail to customers, in as many languages as wanted. Each customer gets the one in their language, or the
 * one in the language of the house.
 */
import { Array, Schema, Struct } from "effect";
import type { Html } from "effect/ui/html";

import type * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { endonyms, Language } from "#domain/Language";
import type { TranslatedDraft } from "#domain/Message";
import type { Attempt } from "#domain/Templates";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { blankDraft, DraftFields, LanguageTabs } from "../setup/Drafts.ts";

type Typed = typeof TranslatedDraft.Encoded;

/** Which language is open, and how another one is opened. */
export interface Writes<M> {
  /** The language whose text is open, if it is not the one of the house. */
  readonly opened: Language | null;
  readonly onSelect: (language: Language) => M;
}

/** The model of a page with such a text. */
export const Opened = Schema.NullOr(Language);

const isBlank = ({ body, subject }: typeof blankDraft) => body === "" && subject === "";

/** The text in the language that is open. Emptied, it is no longer there, unless it is the only one. */
export const Writing = <M, Whole extends object>(
  h: Html.H<M>,
  texts: StaffTexts,
  words: Wording,
  form: Fields.Parts<Whole>,
  fields: Fields.Fields<M, Whole>,
  draft: Form.Cell<Typed, Whole>,
  { onSelect, opened, purpose }: Writes<M> & { readonly purpose: Attempt["purpose"] },
) => {
  const language = opened ?? words.house;
  const others = Struct.omit(draft.value, [language]);
  return LanguageTabs(
    h,
    words,
    {
      language,
      written: Struct.keys(draft.value),
      writtenLabel: texts.setup.ownTemplates.hasText,
      wrong: Array.filter(
        Language.literals,
        (each) => each !== language && form.problem(`${draft.path}.${each}`) !== undefined,
      ),
      wrongLabel: texts.setup.ownTemplates.incomplete,
      open: (chosen) => ({ onPress: onSelect(chosen) }),
    },
    h.div.children(
      DraftFields(
        h,
        texts,
        words,
        fields,
        {
          path: `${draft.path}.${language}`,
          value: draft.value[language] ?? blankDraft,
          set: (next) =>
            draft.set(isBlank(next) && Struct.keys(others).length > 0 ? others : { ...others, [language]: next }),
        },
        { language, purpose },
      ),
    ),
  );
};

/** The text in each language that it has, to be read. */
export const Written = <M>(h: Html.H<M>, draft: typeof TranslatedDraft.Type) =>
  Array.flatMap(Language.literals, (language) => {
    const text = draft[language];
    return text === undefined
      ? []
      : [
          h.article
            .key(language)
            .class("card stack")
            .attr("lang", language)
            .children(
              h.p.class("faint small").children(endonyms[language]),
              h.strong(text.subject),
              h.div.class("written").children(text.body),
            ),
        ];
  });
