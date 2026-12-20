/** The form for a template of the operator's own, whether it is new or there already. */
import { Array, Schema, Struct } from "effect";
import type { Html } from "effect/ui/html";

import type * as Fields from "#components/Fields";
import { Part } from "#components/Record";
import type { Wording } from "#components/Words";
import { Language } from "#domain/Language";
import { Topic } from "#domain/Message";
import type { OwnTemplateInput } from "#domain/Templates";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { type blankDraft, DraftFields, LanguageTabs } from "./Drafts.ts";

type Values = typeof OwnTemplateInput.Encoded;

/** The language whose text is open, if it is not the one of the house. */
export const Opened = Schema.Struct({ language: Schema.NullOr(Language) });

const isBlank = ({ body, subject }: typeof blankDraft) => body === "" && subject === "";

/** The name of the template and what it is about. That is chosen once, as the texts depend on it. */
export const NameFields = <M>(
  h: Html.H<M>,
  { setup }: StaffTexts,
  fields: Fields.Fields<M, Values>,
  isNew: boolean,
) => {
  const own = setup.ownTemplates;
  return h.div.class("form").children(
    isNew &&
      fields.radios(fields.cell("topic"), {
        label: own.topic,
        hint: own.topicHint,
        options: Array.map(Topic.literals, (value) => ({ value, label: own.topics[value] })),
      }),
    fields.text(fields.cell("name"), { label: setup.name, hint: own.nameHint }),
  );
};

/** Its text in each language that it has one for. */
export const TextFields = <M>(
  h: Html.H<M>,
  texts: StaffTexts,
  words: Wording,
  {
    fields,
    form,
    language,
    onSelect,
  }: {
    readonly form: Fields.Parts<Values>;
    readonly fields: Fields.Fields<M, Values>;
    readonly language: Language;
    readonly onSelect: (language: Language) => M;
  },
) => {
  const own = texts.setup.ownTemplates;
  const drafts = fields.cell("drafts");
  const others = Struct.omit(drafts.value, [language]);
  return Part(
    h,
    { title: own.text },
    h.p.class("faint small").children(own.blankHint),
    LanguageTabs(
      h,
      words,
      {
        language,
        written: Struct.keys(drafts.value),
        writtenLabel: own.hasText,
        // What is wrong would not be seen otherwise.
        wrong: Array.filter(
          Language.literals,
          (each) => each !== language && form.problem(`${drafts.path}.${each}`) !== undefined,
        ),
        wrongLabel: texts.catalog.options.incomplete,
        onSelect,
      },
      h.div.children(
        DraftFields(
          h,
          texts,
          fields,
          {
            path: `${drafts.path}.${language}`,
            value: drafts.value[language] ?? { subject: "", body: "" },
            // A language without a text is left out, but one of them has to have one.
            set: (draft) =>
              drafts.set(isBlank(draft) && Struct.keys(others).length > 0 ? others : { ...others, [language]: draft }),
          },
          { language, purpose: form.whole.value.topic },
        ),
      ),
    ),
  );
};
