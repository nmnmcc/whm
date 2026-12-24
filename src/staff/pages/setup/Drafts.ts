/** What a mail says: a tab for each language, and within it the mail to write and beside it how it arrives. */
import { Array, Option, Schema, String, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiHttpApi, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { explain } from "#components/Failure";
import type { Fields, Parts } from "#components/Fields";
import type * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Views } from "#components/Views";
import { type Wording, Words } from "#components/Words";
import { endonyms, Language } from "#domain/Language";
import type { Draft } from "#domain/Message";
import { Attempt, keyed, variablesOf } from "#domain/Templates";
import type { InEach } from "#domain/Translated";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { MailSheet } from "./MailSheet.ts";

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
        Loaded(h, words, rendition, ({ html, preview, subject }) =>
          h.div
            .class("arrived")
            .attr("lang", language)
            .children(
              // As a list of mails shows it.
              h.p(h.strong(subject), " ", h.span.class("faint").children(preview)),
              // As mail programs show it, light or dark as the reader likes. Nothing in it can do anything,
              // or ask for anything.
              h.iframe
                .class("mail-sample")
                .attrs({ srcdoc: byDay(html), sandbox: "", title: h.reads.texts.setup.mails.preview }),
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

/**
 * The languages of a mail. A dot marks those in which the operator has written
 * something. If something is wrong, only that is marked.
 */
export const LanguageTabs = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  words: Wording,
  {
    language,
    open,
    written,
    writtenLabel,
    wrong = [],
    wrongLabel = "",
  }: {
    readonly language: Language;
    readonly written: ReadonlyArray<Language>;
    readonly writtenLabel: string;
    readonly wrong?: ReadonlyArray<Language>;
    readonly wrongLabel?: string;
    /** An address opens a language for those as well who may not change anything, as a button in their form does nothing. */
    readonly open: (language: Language) => { readonly href: string } | { readonly onPress: M };
  },
  ...panel: C
) =>
  h.div.class("stack").children(
    Views(
      h,
      words.messages.common.language,
      Array.map(Language.literals, (value) => ({
        label: endonyms[value],
        mark: Array.contains(wrong, value)
          ? { icon: "warning" as const, label: wrongLabel }
          : Array.isReadonlyArrayEmpty(wrong) && Array.contains(written, value)
            ? { icon: "check" as const, label: writtenLabel }
            : undefined,
        isCurrent: value === language,
        ...open(value),
      })),
    ),
    h.div
      .key(language)
      .attrs({ role: "group", "aria-label": endonyms[language] })
      .children(...panel),
  );

/** The same above a table that has a text in every language in each of some cells. */
export const TextTabs = <M, Whole extends object, C extends View.Children<M>>(
  h: Html.H<M>,
  words: Wording,
  { setup: { ownTemplates: own } }: StaffTexts,
  form: Parts<Whole>,
  {
    cells,
    ...tabs
  }: {
    readonly language: Language;
    readonly open: (language: Language) => { readonly href: string };
    readonly cells: ReadonlyArray<Pick<Form.Cell<InEach<string>, Whole>, "path" | "value">>;
  },
  ...panel: C
) =>
  LanguageTabs(
    h,
    words,
    {
      ...tabs,
      written: Array.dedupe(Array.flatMap(cells, ({ value }) => Struct.keys(value))),
      writtenLabel: own.hasText,
      // What is wrong would not be seen otherwise.
      wrong: Array.filter(
        Language.literals,
        (each) =>
          each !== tabs.language && Array.some(cells, ({ path }) => form.problem(`${path}.${each}`) !== undefined),
      ),
      wrongLabel: own.incomplete,
    },
    ...panel,
  );

export const DraftFields = <M, Whole extends object>(
  h: Html.H<M>,
  texts: StaffTexts,
  fields: Fields<M, Whole>,
  draft: Form.Cell<typeof Draft.Encoded, Whole>,
  { language, purpose }: { readonly language: Language; readonly purpose: Attempt["purpose"] },
) => {
  const { mails: own } = texts.setup;
  const attempt = read({ purpose, language, draft: draft.value });
  const variables = variablesOf(purpose);
  // A custom field is named by its key, which the hints below tell.
  const insertable = Array.filter(variables, (variable) => !Array.contains(keyed, variable));
  return h.div
    .key(language)
    .class("columns columns-l")
    .children(
      h.div.class("stack").children(
        fields.drawn(draft, (within, tell, sayOf) =>
          MailSheet(within, {
            props: {
              draft: draft.value,
              // What is only there in this mail is what one looks for. Who may not change it inserts nothing.
              insertable: Array.map(fields.maySend ? Array.reverse(insertable) : [], (variable) => ({
                variable,
                label: own.short[variable],
                about: texts.templates.variable[variable],
              })),
              language,
              path: draft.path,
              says: { subject: sayOf("subject"), body: sayOf("body") },
              labels: Struct.pick(own, ["subject", "text", "insert", "insertHint"]),
            },
            onEmit: { Changed: ({ draft: next }) => tell(draft.set(next)) },
          }),
        ),
        Array.contains(variables, "domain") && h.p.class("faint small").children(own.variablesHint),
        Array.contains(variables, "fields") && h.p.class("faint small").children(own.fieldsHint),
        Array.contains(variables, "serviceFields") && h.p.class("faint small").children(own.serviceFieldsHint),
      ),
      h.section.class("stack").children(
        h.div.class("row-apart").children(
          h.div(h.h2(own.preview), h.p.class("faint small").children(own.previewHint)),
          Option.match(attempt, {
            onNone: () => null,
            onSome: (tried) =>
              TestButton(h, { props: { subject: tried, label: own.test, look: "text", success: own.tested } }),
          }),
        ),
        Option.match(attempt, {
          onNone: () => h.p.class("faint small").key("waits").children(own.previewWaits),
          onSome: (tried) => Preview(h, { props: { attempt: tried } }),
        }),
      ),
    );
};
