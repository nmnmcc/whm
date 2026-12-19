/** What a mail says in one language: the fields for it, and beside them how it arrives. */
import { Array, Option, Schema } from "effect";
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
import { Attempt, TemplateName, variablesOf } from "#domain/Templates";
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

const Tried = Schema.Struct({ message: TemplateName, attempt: Attempt });

const TestButton = Action.make("TestButton", Tried, {
  command: TestTemplate,
  args: ({ attempt, message }) => ({ params: { message }, payload: attempt }),
});

const Preview = Html.component({
  name: "Preview",
  props: Tried,
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    rendition: {
      query: PreviewTemplate,
      args: ({ props: { attempt, message } }) => ({ params: { message }, payload: attempt }),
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
        Loaded(h, words, rendition, ({ subject, text }) =>
          h.div
            .class("card stack")
            .attr("lang", language)
            .children(h.strong(subject), h.div.class("written").children(text)),
        ),
    });
  },
});

const read = Schema.decodeOption(Attempt);

export const DraftFields = <M, Whole extends object, C extends View.Content<M, any>>(
  h: Html.H<M>,
  { setup, templates }: StaffTexts,
  fields: Fields<M, Whole>,
  draft: Form.Cell<typeof Draft.Encoded, Whole>,
  { language, message }: { readonly language: Language; readonly message: TemplateName },
  /** The button that saves it. */
  finish: C,
) => {
  const { mails: own } = setup;
  const attempt = read({ language, draft: draft.value });
  const variables = variablesOf(message);
  return h.div
    .key(language)
    .class("columns columns-l")
    .children(
      h.div
        .class("stack")
        .children(
          fields.text(Form.at(draft, "subject"), { label: own.subject }),
          fields.area(Form.at(draft, "body"), { label: own.text, rows: 16 }),
          h.details(
            h.summary(own.variables),
            h.div
              .class("stack")
              .children(
                h.dl
                  .class("facts")
                  .children(
                    ...Array.flatMap(variables, (variable) => [
                      h.dt.key(`${variable} name`).children(h.code(`{{${variable}}}`)),
                      h.dd.key(variable).children(templates.variable[variable]),
                    ]),
                  ),
                Array.contains(variables, "domain") && h.p.class("field-hint").children(own.variablesHint),
              ),
          ),
          finish,
        ),
      h.section.class("stack").children(
        h.h2(own.preview),
        ...Option.match(attempt, {
          onNone: () => [h.p.class("faint small").key("waits").children(own.previewWaits)],
          onSome: (tried) => [
            h.p.class("faint small").key("hint").children(own.previewHint),
            Preview(h, { props: { message, attempt: tried } }),
            TestButton(h, {
              props: { subject: { message, attempt: tried }, label: own.test, success: own.tested },
            }),
          ],
        }),
      ),
    );
};
