/** The translation of an article, paragraph by paragraph beside what it is translated from. */
import { Array, Option, Schema, String, Struct } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Look } from "#components/Button";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Figures } from "#components/Record";
import { Moment, Status } from "#components/Show";
import type { Wording } from "#components/Words";
import { type ArticleText, Counterpart, counterpartsOf, isOutdated, translationOf } from "#domain/ArticleTexts";
import type { ArticleRecord, ArticleTranslation } from "#domain/Content";
import { ArticleId } from "#domain/Ids";
import { endonyms, Language } from "#domain/Language";
import { Line } from "#domain/Text";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { translationMoods } from "../../States.ts";

export class WriteArticle extends UiHttpApi.CommandService<WriteArticle>()("staff/WriteArticle", {
  ...commands,
  group: "staffContent",
  endpoint: "writeArticle",
}) {}

/** An article in one of its languages. */
export const InLanguage = Schema.Struct({ id: ArticleId, language: Language });

const Paragraphs = Schema.Array(Counterpart).check(
  Schema.makeFilter(
    Array.some(({ text }: Counterpart) => String.isNonEmpty(String.trim(text))),
    {
      problem: { _tag: "Missing" },
    },
  ),
);

const TranslationForm = Form.about("TranslationForm", InLanguage, {
  input: Schema.Struct({ title: Schema.Struct({ ...Counterpart.fields, text: Line }), paragraphs: Paragraphs }),
  command: WriteArticle,
  args: ({ paragraphs, title }, params) => {
    const { body, source } = translationOf(paragraphs);
    return {
      params,
      payload: { title: title.text, body, basis: { title: title.source ?? title.original ?? "", body: source } },
    };
  },
});

/** What an article says in a language once all that waits is published. */
export const textIn = (
  { body, title, translations }: ArticleRecord,
  language: Language,
): Pick<ArticleText, "source"> & {
  readonly title: string;
  readonly body: string;
} => {
  const own = Array.findFirst(translations, (one) => one.language === language);
  const draft = Option.getOrNull(Option.flatMapNullishOr(own, Struct.get("draft")));
  return {
    title: draft?.title ?? title[language] ?? "",
    body: draft?.body ?? body[language] ?? "",
    source: Option.getOrNull(Option.flatMapNullishOr(own, Struct.get("source"))),
  };
};

/** What is translated, beside the original as readers will see it next. */
const besideOriginal = (article: ArticleRecord, original: Language, language: Language) => {
  const now = textIn(article, original);
  const own = textIn(article, language);
  // Nobody knows what is outdated in a text that was made from another language than the original of today.
  const from = own.source?.language === original ? own.source : now;
  return {
    title: { original: now.title, source: own.title === "" ? null : from.title, text: own.title },
    paragraphs: counterpartsOf({ body: own.body, source: from.body }, now.body),
  };
};

interface Reads {
  readonly texts: StaffTexts;
  readonly words: Wording;
}

/** How far a translation has come, and what readers get as long as it lacks something. */
export const TranslationFigures = <M>(
  h: Html.H<M>,
  { texts, words }: Reads,
  { translations, whileOutdated }: ArticleRecord,
  { language, paragraphs: { all, current }, state, written }: ArticleTranslation,
  original: Language,
) => {
  const { articles: own } = texts.content;
  const { translations: names } = texts.catalog;
  const { format } = words;
  const changed = Option.getOrNull(
    Option.flatMapNullishOr(
      Array.findFirst(translations, (one) => one.language === original),
      Struct.get("written"),
    ),
  );
  const isBehind = state === "outdated" || state === "incomplete";
  return Figures(h, [
    [names.name, Status(h, translationMoods[state], names.state[state])],
    [names.originalChanged, changed === null ? null : Moment(h, words, changed.changedAt)],
    [names.lastChanged, written === null ? null : Moment(h, words, written.changedAt)],
    [names.changedBy, written === null ? null : written.admin],
    [own.paragraphs, own.ofParagraphs(format.number(current), format.number(all))],
    [
      texts.settings.setting.outdatedArticles.label,
      isBehind ? endonyms[whileOutdated === "translation" ? language : original] : null,
    ],
  ]);
};

/** The form of a translation: beside each paragraph of the original its own, and what the original has changed since. */
export const TranslationText = <M>(
  h: Html.H<M>,
  { texts, words }: Reads,
  {
    article,
    language,
    look,
    original,
    success,
  }: {
    readonly article: ArticleRecord;
    readonly original: Language;
    readonly language: Language;
    readonly success: string | undefined;
    readonly look: Look;
  },
) => {
  const { announcements, articles: own } = texts.content;
  const { common } = words.messages;
  const saved = besideOriginal(article, original, language);
  return TranslationForm(h, {
    key: language,
    props: {
      subject: { id: article.id, language },
      initial: saved,
      ...(success === undefined ? {} : { success }),
    },
    view: (form) => {
      const fields = Fields.of(h, words, form);
      const title = fields.cell("title");
      const paragraphs = fields.cell("paragraphs");

      const row = (
        cell: Form.Cell<Counterpart, typeof form.whole.value>,
        before: Counterpart,
        number: string,
        control: (text: Form.Cell<string, typeof form.whole.value>) => ReturnType<typeof fields.area>,
      ) => {
        const { value } = cell;
        const isChanged = value.text !== before.text || value.source !== before.source;
        return h.div
          .key(cell.path)
          .class("counterpart")
          .children(
            h.span.class("counterpart-number number").children(number),
            h.div
              .class("counterpart-original")
              .attr("lang", original)
              .children(
                isOutdated(before) &&
                  h.div
                    .class("was")
                    .attrs({ role: "group", "aria-label": texts.permissions.before })
                    .children(h.s(before.source)),
                before.original !== null && h.div.class(isOutdated(before) && "becomes").children(before.original),
                before.original === null && h.span.class("faint small").children(own.takenOut),
              ),
            h.div.class("counterpart-text").children(
              // Whoever writes has seen what the original says now.
              control({
                path: `${cell.path}.text`,
                value: value.text,
                set: (text) => cell.set({ ...value, text, source: value.original ?? value.source }),
              }),
              (isOutdated(value) || isChanged) &&
                h.div
                  .class("row")
                  .children(
                    isOutdated(value) &&
                      value.original !== null &&
                      fields.changes(own.keep, cell.set({ ...value, source: value.original })),
                    isChanged && fields.changes(common.undo, cell.set(before)),
                  ),
            ),
          );
      };

      return fields.sections(
        fields
          .group(
            paragraphs.path,
            { label: own.paragraphs },
            h.div
              .class("counterpart counterpart-heads")
              .attr("aria-hidden", "true")
              .children(h.span(), h.span(own.original(endonyms[original])), h.span(own.translated(endonyms[language]))),
            row(title, saved.title, "", (text) => fields.text(text, { label: announcements.title })),
            ...Array.map(Form.entriesOf(paragraphs), (cell, index) => {
              const number = words.format.number(index + 1);
              return row(cell, saved.paragraphs[index] ?? cell.value, number, (text) =>
                fields.area(text, { label: common.about(own.paragraph, number), rows: 2 }),
              );
            }),
            fields.save(look),
          )
          .class("counterparts unlabelled"),
      );
    },
  });
};
