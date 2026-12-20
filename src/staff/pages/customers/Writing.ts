/** The text of a mail to customers, in as many languages as wanted. Each customer gets the one in their language. */
import { Array, Option, pipe, Schema, Struct } from "effect";
import { UiHttpApi, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import type * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { endonyms, Language } from "#domain/Language";
import type { TranslatedDraft } from "#domain/Message";
import { Attempt } from "#domain/Templates";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";

class TestMailing extends UiHttpApi.CommandService<TestMailing>()("staff/TestMailing", {
  ...commands,
  group: "mailings",
  endpoint: "sendTest",
}) {}

/** Pages that write such mails provide this. */
export const writingLayers = [TestMailing.layer] as const;

const TestButton = Action.make("TestButton", Attempt, {
  command: TestMailing,
  args: (payload) => ({ payload }),
});

const greeting = "{{greeting}}";
const signature = "{{signature}}";
export const blankDraft = { subject: "", body: `${greeting}\n\n\n\n${signature}` };

const readAttempt = Schema.decodeOption(Attempt);

type Typed = typeof TranslatedDraft.Encoded;
type Draft = NonNullable<Typed[Language]>;

/**
 * The fields for each language that has a text, and buttons for the others.
 * `beside` is what stands below the text of a language besides the test.
 */
export const Writing = <M, Whole extends object, C extends View.Content<M, any> = never>(
  h: Html.H<M>,
  { customers }: StaffTexts,
  words: Wording,
  form: Fields.Parts<Whole>,
  fields: Fields.Fields<M, Whole>,
  draft: Form.Cell<Typed, Whole>,
  beside: (language: Language, attempt: Attempt) => C | null = () => null,
) => {
  const { mailing: own } = customers;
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
        h.div
          .class("row-apart")
          .children(
            h.strong(endonyms[language]),
            Struct.keys(draft.value).length > 1 &&
              form
                .changes(h.button.class("button button-plain"), draft.set(Struct.omit(draft.value, [language])))
                .children(own.removeLanguage),
          ),
        fields.text(
          { path: `${cell.path}.subject`, value: typed.subject, set: (subject) => cell.set({ ...typed, subject }) },
          { label: own.subject },
        ),
        fields.area(
          { path: `${cell.path}.body`, value: typed.body, set: (body) => cell.set({ ...typed, body }) },
          { label: own.body, rows: 10, hint: own.bodyHint(greeting, signature) },
        ),
        Option.match(readAttempt({ language, draft: typed }), {
          onNone: () => null,
          onSome: (attempt) =>
            h.div
              .class("stack")
              .children(
                TestButton(h, { key: language, props: { subject: attempt, label: own.test, success: own.tested } }),
                beside(language, attempt),
              ),
        }),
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
