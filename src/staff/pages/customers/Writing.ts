/** The text of a mail to customers, in as many languages as wanted. Each customer gets the one in their language. */
import { Array, pipe, Struct } from "effect";
import type { Html } from "effect/ui/html";

import type * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { endonyms, Language } from "#domain/Language";
import type { TranslatedDraft } from "#domain/Message";
import type { Attempt } from "#domain/Templates";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { blankDraft, DraftFields } from "../setup/Drafts.ts";

type Typed = typeof TranslatedDraft.Encoded;
type Draft = NonNullable<Typed[Language]>;

/** The fields for each language that has a text, with what it becomes, and buttons for the others. */
export const Writing = <M, Whole extends object>(
  h: Html.H<M>,
  texts: StaffTexts,
  words: Wording,
  form: Fields.Parts<Whole>,
  fields: Fields.Fields<M, Whole>,
  draft: Form.Cell<Typed, Whole>,
  purpose: Attempt["purpose"],
) => {
  const { mailing: own } = texts.customers;
  /** In the order in which they stand in for one that is missing. */
  const languages = Array.dedupe([words.house, ...Language.literals]);

  const inLanguage = (language: Language) => {
    const typed = draft.value[language];
    if (typed === undefined) return undefined;
    const cell: Form.Cell<Draft, Whole> = {
      path: `${draft.path}.${language}`,
      value: typed,
      set: (next) => draft.set({ ...draft.value, [language]: next }),
    };
    return h.fieldset
      .key(language)
      .class("card stack")
      .children(
        h.legend.class("hidden").children(endonyms[language]),
        h.strong(endonyms[language]),
        DraftFields(
          h,
          texts,
          fields,
          cell,
          { language, purpose },
          h.div.children(
            Struct.keys(draft.value).length > 1 &&
              form
                .changes(h.button.class("button button-plain"), draft.set(Struct.omit(draft.value, [language])))
                .children(own.removeLanguage),
          ),
        ),
      );
  };

  return [
    ...pipe(
      Array.map(languages, inLanguage),
      Array.filter((each) => each !== undefined),
    ),
    h.div.class("row").children(
      h.span(own.addLanguage),
      ...Array.map(
        Array.filter(languages, (language) => draft.value[language] === undefined),
        (language) =>
          form
            .changes(
              h.button.class("button button-plain").key(language),
              draft.set({ ...draft.value, [language]: blankDraft }),
            )
            .attr("lang", language)
            .children(endonyms[language]),
      ),
    ),
  ] as const;
};
