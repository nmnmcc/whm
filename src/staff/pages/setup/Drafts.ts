/** What a mail says in one language: the fields for it, and beside them how it arrives. */
import { Array, Option, Record, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiHttpApi, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { explain } from "#components/Failure";
import type { Fields } from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import type { Language } from "#domain/Language";
import type { Draft } from "#domain/Message";
import { Attempt, lists, type Variable, variablesOf } from "#domain/Templates";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class PreviewTemplate extends UiHttpApi.QueryService<PreviewTemplate>()("staff/PreviewTemplate", {
  ...queries,
  group: "mailTemplates",
  endpoint: "preview",
}) {}
class TestTemplate extends UiHttpApi.CommandService<TestTemplate>()("staff/TestTemplate", {
  ...commands,
  group: "mailTemplates",
  endpoint: "sendTest",
}) {}

/** Pages with such fields provide this. */
export const draftLayers = [PreviewTemplate.layer, TestTemplate.layer] as const;

const TestButton = Action.make("TestButton", Attempt, {
  command: TestTemplate,
  args: (payload) => ({ payload }),
});

const Preview = Html.component({
  name: "Preview",
  props: Schema.Struct({ attempt: Attempt }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    rendition: {
      query: PreviewTemplate,
      args: ({ props: { attempt } }) => ({ payload: attempt }),
      debounce: "400 millis",
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { words } = h.reads;
    const { rendition } = h.queries;
    const { language } = h.props.attempt;
    return Option.match(AsyncResult.error(rendition), {
      // Why it cannot be read counts more than what it was before.
      onSome: (failure) => h.p.class("notice notice-bad").children(explain(failure, words)),
      onNone: () =>
        Loaded(h, words, rendition, ({ html, subject }) =>
          h.div
            .class("card stack")
            .attr("lang", language)
            .children(
              h.strong(subject),
              // As mail programs show it: nothing runs in there, and nobody gets away from here.
              h.iframe.class("mail-sample").attrs({ srcdoc: byDay(html), sandbox: "", title: subject }),
            ),
        ),
    });
  },
});

/** A mail without its style sheet, which no page lets in. It only says what is different at night. */
const byDay = String.replace(/<style>.*?<\/style>/s, "");

/** What a new mail begins with. */
export const blankDraft = { subject: "", body: "{{greeting}}\n\n\n\n{{signature}}" };

const read = Schema.decodeOption(Attempt);

const entriesOf: Readonly<Record<string, ReadonlyArray<Variable>>> = lists;

/** What a text can refer to. A list has a beginning and an end, and in between its entries say what they have. */
const Insertable = <M>(h: Html.H<M>, { setup, templates }: StaffTexts, purpose: Attempt["purpose"]) => {
  const { mails: own } = setup;
  const variables = variablesOf(purpose);
  return h.details(
    h.summary(own.variables),
    h.div.class("stack").children(
      h.dl.class("facts").children(
        ...Array.flatMap(variables, (variable) => {
          const entries = Record.get(entriesOf, variable);
          return [
            h.dt
              .key(`${variable} name`)
              .children(h.code(Option.isSome(entries) ? `{{#${variable}}} {{/${variable}}}` : `{{${variable}}}`)),
            h.dd.key(variable).children(
              templates.variable[variable],
              ...Option.match(entries, {
                onNone: () => [],
                onSome: (names) => [
                  h.p.class("field-hint").children(own.within),
                  h.ul(...Array.map(names, (name) => h.li(h.code(`{{${name}}}`), ` ${templates.variable[name]}`))),
                ],
              }),
            ),
          ];
        }),
      ),
      Array.contains(variables, "domain") && h.p.class("field-hint").children(own.variablesHint),
    ),
  );
};

export const DraftFields = <M, Whole extends object, C extends View.Content<M, any>>(
  h: Html.H<M>,
  texts: StaffTexts,
  fields: Fields<M, Whole>,
  draft: Form.Cell<typeof Draft.Encoded, Whole>,
  { language, purpose }: { readonly language: Language; readonly purpose: Attempt["purpose"] },
  /** The button that saves it. */
  finish: C,
) => {
  const { mails: own } = texts.setup;
  const attempt = read({ purpose, language, draft: draft.value });
  return h.div
    .key(language)
    .class("columns columns-l")
    .children(
      h.div
        .class("stack")
        .children(
          fields.text(Form.at(draft, "subject"), { label: own.subject }),
          fields.area(Form.at(draft, "body"), { label: own.text, rows: 16 }),
          Insertable(h, texts, purpose),
          finish,
        ),
      h.section.class("stack").children(
        h.h2(own.preview),
        ...Option.match(attempt, {
          onNone: () => [h.p.class("faint small").key("waits").children(own.previewWaits)],
          onSome: (tried) => [
            h.p.class("faint small").key("hint").children(own.previewHint),
            Preview(h, { props: { attempt: tried } }),
            TestButton(h, {
              props: { subject: tried, label: own.test, success: own.tested },
            }),
          ],
        }),
      ),
    );
};
